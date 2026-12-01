"use server";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { randomUUID } from "crypto";
import { z } from "zod";
import { requireUser, requireAdmin } from "@/lib/auth";
import { rootSql } from "@/lib/db";
import { sha256Bytes, verifyCode } from "@/lib/crypto";
import { DOC_KINDS, customBlanks, fillTemplate, autoValues } from "@/lib/documents";
import { usesObjectStorage, makeKey, putObject } from "@/lib/storage";
import { fileBytes } from "@/lib/file-access";
import { sendEmail, emailLayout } from "@/lib/email";
import { appUrl } from "@/lib/env";
import { fmtDate } from "@/lib/format";
import { shortIp, deviceName } from "@/lib/privacy";
import { clientIp } from "@/lib/ratelimit";
import { documentPdf, signedPdf } from "@/lib/pdf/signed";


async function storePdf(propertyId: string, uploadedBy: string, name: string, bytes: Uint8Array) {
  const id = randomUUID();
  const key = usesObjectStorage() ? makeKey(propertyId, "documents", id, name) : null;
  if (key) await putObject(key, bytes, "application/pdf");
  await rootSql()`insert into files (id, property_id, form_id, uploaded_by, is_public, name, mime, size, data, storage_key, state, attached_at)
    values (${id}, ${propertyId}, null, ${uploadedBy}, false, ${name.slice(0, 200)}, 'application/pdf', ${bytes.length},
      ${key ? null : Buffer.from(bytes)}, ${key}, 'ready', now())`;
  return id;
}

const sendSchema = z.object({
  title: z.string().trim().min(2, "Give the document a title").max(160),
  kind: z.enum(["contract", "employment_letter", "policy", "other"]),
  message: z.string().trim().max(2000).optional().default(""),
  body: z.string().max(60000).optional().default(""),
  fileId: z.string().uuid().nullable().optional(),
  dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")).optional().default(""),
  userIds: z.array(z.string().uuid()).min(1, "Choose at least one person to sign").max(500),
});

/** Admin: send a contract / letter / policy to chosen people for e-signature. */
export async function sendDocument(input: z.input<typeof sendSchema>) {
  const admin = await requireAdmin();
  const v = sendSchema.safeParse(input);
  if (!v.success) return { error: v.error.issues[0].message };
  const d = v.data;
  const sql = rootSql();
  let fileId = d.fileId ?? null;
  let bytes: Uint8Array;
  if (fileId) {
    const [f] = await sql<{ data: Buffer | null; storage_key: string | null; mime: string; uploaded_by: string | null }[]>`
      select data, storage_key, mime, uploaded_by from files where id = ${fileId} and property_id = ${admin.property_id}`;
    if (!f || f.uploaded_by !== admin.id) return { error: "Upload the PDF again." };
    if (f.mime !== "application/pdf") return { error: "Documents for signing must be PDF files." };
    const b = await fileBytes(f); if (!b) return { error: "Couldn't read the PDF. Upload it again." };
    bytes = b;
    await sql`update files set attached_at = now() where id = ${fileId}`;
  } else {
    if (d.body.trim().length < 20) return { error: "Upload a PDF, or write the letter (at least a couple of sentences)." };
    bytes = await documentPdf({ title: d.title, org: admin.property_name, body: d.body });
    fileId = await storePdf(admin.property_id, admin.id, `${d.title}.pdf`, bytes);
  }
  const people = await sql<{ id: string; name: string; email: string | null }[]>`
    select id, name, email from users where property_id = ${admin.property_id} and active and id = any(${d.userIds}::uuid[])`;
  if (!people.length) return { error: "Choose at least one active person." };
  const docId = await sql.begin(async (tx) => {
    const [doc] = await tx<{ id: string }[]>`insert into sign_documents (property_id, title, kind, message, body_text, file_id, original_hash, due_on, created_by)
      values (${admin.property_id}, ${d.title}, ${d.kind}, ${d.message || null}, ${d.body.trim() || null}, ${fileId}, ${sha256Bytes(bytes)},
        ${d.dueOn || null}, ${admin.id}) returning id`;
    for (const p of people) await tx`insert into sign_requests (property_id, document_id, user_id) values (${admin.property_id}, ${doc.id}, ${p.id})`;
    return doc.id;
  });
  const reqs = await sql<{ id: string; user_id: string }[]>`select id, user_id from sign_requests where document_id = ${docId}`;
  for (const p of people) {
    const r = reqs.find((x) => x.user_id === p.id)!;
    await notifySigner(admin.property_id, admin.property_name, admin.name, d.title, d.kind, d.message, d.dueOn, p, r.id, false);
  }
  revalidatePath("/documents");
  return { ok: true as const, id: docId, sent: people.length };
}

async function notifySigner(propertyId: string, org: string, from: string, title: string, kind: keyof typeof DOC_KINDS, message: string | null, dueOn: string | null,
  p: { id: string; name: string; email: string | null }, requestId: string, reminder: boolean) {
  const url = `${appUrl()}/my-documents/${requestId}`;
  await rootSql()`insert into notifications (property_id, user_id, title, body, url)
    values (${propertyId}, ${p.id}, ${(reminder ? "Reminder: please sign " : "Please sign: ") + title}, ${`${from} sent you a ${DOC_KINDS[kind].toLowerCase()} to sign.`}, ${"/my-documents/" + requestId})`;
  if (p.email) await sendEmail({ to: p.email, propertyId, subject: `${reminder ? "Reminder: " : ""}Please sign — ${title}`,
    html: emailLayout({ propertyName: org, title: reminder ? `Reminder: ${title} is waiting for your signature` : `${title} — please read and sign`,
      intro: `Hi ${p.name.split(" ")[0]}, ${from} sent you a ${DOC_KINDS[kind].toLowerCase()} to sign electronically.${message ? `\n\n${message}` : ""}`,
      rows: dueOn ? [["Please sign by", dueOn]] : [], buttons: [{ label: "Read and sign", url }], footer: "You'll be asked to sign in to Velkomo Signa first." }) });
}

/** Signer opens the document — recorded once for the certificate. */
export async function markViewed(requestId: string) {
  const u = await requireUser();
  await rootSql()`update sign_requests set viewed_at = now() where id = ${requestId} and user_id = ${u.id} and viewed_at is null`;
}

/** Signer: sign with a drawn signature and typed full name, after agreeing to sign electronically. */
export async function signDocument(requestId: string, input: { name: string; signature: string; agree: boolean }) {
  const u = await requireUser();
  const name = input.name.trim().replace(/\s+/g, " ");
  if (!input.agree) return { error: "Tick the box to confirm you've read the document and agree to sign electronically." };
  if (name.length < 3) return { error: "Type your full name." };
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(input.signature) || input.signature.length > 300_000) return { error: "Draw your signature in the box." };
  const sql = rootSql();
  const [r] = await sql<{ id: string; property_id: string; status: string; document_id: string; viewed_at: Date | null; created_at: Date; cancelled_at: Date | null; title: string; file_id: string | null;
    original_hash: string; created_by: string | null; sender: string | null; tz: string }[]>`
    select r.id, r.property_id, r.status, r.document_id, r.viewed_at, d.created_at, d.cancelled_at, d.title, coalesce(r.file_id, d.file_id) as file_id, coalesce(r.original_hash, d.original_hash) as original_hash, d.created_by,
      (select name from users where id = d.created_by) as sender, p.time_zone as tz
    from sign_requests r join sign_documents d on d.id = r.document_id join properties p on p.id = r.property_id
    where r.id = ${requestId} and r.user_id = ${u.id}`;
  if (!r) return { error: "Document not found." };
  if (r.cancelled_at || r.status === "cancelled") return { error: "This document was withdrawn by your organisation." };
  if (r.status !== "pending") return { error: `You already ${r.status} this document.` };
  const [f] = await sql<{ data: Buffer | null; storage_key: string | null }[]>`select data, storage_key from files where id = ${r.file_id}`;
  const original = f ? await fileBytes(f) : null;
  if (!original) return { error: "The document file is missing. Ask your admin to send it again." };
  if (sha256Bytes(original) !== r.original_hash) return { error: "The document has changed since it was sent. Ask your admin to send it again." };
  const h = await headers();
  const ip = shortIp(await clientIp()), ua = h.get("user-agent");
  const code = verifyCode(); const now = new Date();
  const pdf = await signedPdf(original, {
    title: r.title, org: u.property_name, signerName: name, signerEmail: u.email, signedAt: fmtDate(now, true, r.tz), viewedAt: r.viewed_at ? fmtDate(r.viewed_at, true, r.tz) : null,
    sentAt: fmtDate(r.created_at, true, r.tz), sentBy: r.sender ?? "Admin", ip, device: deviceName(ua), signature: input.signature, originalHash: r.original_hash,
    verifyCode: code, verifyUrl: `${appUrl()}/d/${code}`,
  });
  const fileId = await storePdf(r.property_id, u.id, `${r.title} — signed by ${name}.pdf`, pdf);
  const done = await sql`update sign_requests set status = 'signed', signed_at = ${now}, signed_name = ${name}, signature = ${input.signature}, ip_prefix = ${ip},
    user_agent = ${ua?.slice(0, 300) ?? null}, signed_file_id = ${fileId}, signed_hash = ${sha256Bytes(pdf)}, verify_code = ${code},
    viewed_at = coalesce(viewed_at, ${now}) where id = ${requestId} and status = 'pending'`;
  if (done.count !== 1) return { error: "This document was already handled." };
  if (r.created_by) await sql`insert into notifications (property_id, user_id, title, body, url)
    values (${r.property_id}, ${r.created_by}, ${`${u.name} signed ${r.title}`}, 'The signed copy is ready to download.', ${"/documents/" + r.document_id})`;
  revalidatePath("/my-documents"); revalidatePath(`/my-documents/${requestId}`);
  return { ok: true as const };
}

export async function declineDocument(requestId: string, reason: string) {
  const u = await requireUser();
  const why = reason.trim().slice(0, 1000);
  if (!why) return { error: "Tell your organisation why you're not signing." };
  const sql = rootSql();
  const [r] = await sql<{ document_id: string; title: string; created_by: string | null; property_id: string }[]>`
    update sign_requests r set status = 'declined', decline_reason = ${why} from sign_documents d
    where d.id = r.document_id and r.id = ${requestId} and r.user_id = ${u.id} and r.status = 'pending' and d.cancelled_at is null
    returning r.document_id, d.title, d.created_by, r.property_id`;
  if (!r) return { error: "This document can't be declined now." };
  if (r.created_by) await sql`insert into notifications (property_id, user_id, title, body, url)
    values (${r.property_id}, ${r.created_by}, ${`${u.name} declined to sign ${r.title}`}, ${why}, ${"/documents/" + r.document_id})`;
  revalidatePath("/my-documents");
  return { ok: true as const };
}

/** Admin: withdraw a document — anything not yet signed is cancelled; signed copies stay. */
export async function cancelDocument(docId: string) {
  const admin = await requireAdmin();
  const sql = rootSql();
  const [d] = await sql`update sign_documents set cancelled_at = now() where id = ${docId} and property_id = ${admin.property_id} and cancelled_at is null returning id`;
  if (!d) return { error: "Already withdrawn." };
  await sql`update sign_requests set status = 'cancelled' where document_id = ${docId} and status = 'pending'`;
  revalidatePath(`/documents/${docId}`); revalidatePath("/documents");
  return { ok: true as const };
}

/** Admin: remind everyone who hasn't signed yet. */
export async function remindDocument(docId: string) {
  const admin = await requireAdmin();
  const sql = rootSql();
  const [d] = await sql<{ title: string; kind: keyof typeof DOC_KINDS; message: string | null; due: string | null }[]>`
    select title, kind, message, to_char(due_on, 'YYYY-MM-DD') as due from sign_documents where id = ${docId} and property_id = ${admin.property_id} and cancelled_at is null`;
  if (!d) return { error: "Not found." };
  const waiting = await sql<{ rid: string; id: string; name: string; email: string | null }[]>`
    select r.id as rid, u.id, u.name, u.email from sign_requests r join users u on u.id = r.user_id
    where r.document_id = ${docId} and r.status = 'pending' and (r.reminded_at is null or r.reminded_at < now() - interval '12 hours')`;
  for (const w of waiting) {
    await notifySigner(admin.property_id, admin.property_name, admin.name, d.title, d.kind, d.message, d.due, w, w.rid, true);
    await sql`update sign_requests set reminded_at = now() where id = ${w.rid}`;
  }
  revalidatePath(`/documents/${docId}`);
  return { ok: true as const, count: waiting.length };
}

/* ---------- templates with blanks ---------- */

const tplSchema = z.object({
  title: z.string().trim().min(2, "Give the template a name").max(160),
  kind: z.enum(["contract", "employment_letter", "policy", "other"]),
  body: z.string().trim().min(20, "Write the letter — at least a couple of sentences").max(60000),
});

export async function saveTemplate(id: string | null, input: z.input<typeof tplSchema>) {
  const admin = await requireAdmin();
  const v = tplSchema.safeParse(input);
  if (!v.success) return { error: v.error.issues[0].message };
  const sql = rootSql();
  if (id) {
    const r = await sql`update doc_templates set title = ${v.data.title}, kind = ${v.data.kind}, body = ${v.data.body}, updated_at = now()
      where id = ${id} and property_id = ${admin.property_id}`;
    if (!r.count) return { error: "Template not found." };
  } else {
    const [t] = await sql<{ id: string }[]>`insert into doc_templates (property_id, title, kind, body, created_by)
      values (${admin.property_id}, ${v.data.title}, ${v.data.kind}, ${v.data.body}, ${admin.id}) returning id`;
    id = t.id;
  }
  revalidatePath("/documents/templates");
  return { ok: true as const, id };
}

export async function archiveTemplate(id: string) {
  const admin = await requireAdmin();
  await rootSql()`update doc_templates set archived_at = now() where id = ${id} and property_id = ${admin.property_id}`;
  revalidatePath("/documents/templates");
  return { ok: true as const };
}

const fromTplSchema = z.object({
  templateId: z.string().uuid(),
  title: z.string().trim().min(2).max(160),
  message: z.string().trim().max(2000).optional().default(""),
  dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")).optional().default(""),
  people: z.array(z.object({ userId: z.string().uuid(), values: z.record(z.string(), z.string().max(500)) })).min(1, "Add at least one person").max(200),
});

/** Send a template: every person gets their own copy with the blanks filled in. */
export async function sendFromTemplate(input: z.input<typeof fromTplSchema>) {
  const admin = await requireAdmin();
  const v = fromTplSchema.safeParse(input);
  if (!v.success) return { error: v.error.issues[0].message };
  const d = v.data;
  const sql = rootSql();
  const [t] = await sql<{ id: string; title: string; kind: keyof typeof DOC_KINDS; body: string }[]>`
    select id, title, kind, body from doc_templates where id = ${d.templateId} and property_id = ${admin.property_id} and archived_at is null`;
  if (!t) return { error: "Template not found." };
  const people = await sql<{ id: string; name: string; department: string | null; email: string | null }[]>`
    select id, name, department, email from users where property_id = ${admin.property_id} and active and id = any(${d.people.map((p) => p.userId)}::uuid[])`;
  const custom = customBlanks(t.body);
  const today = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: admin.time_zone });
  const copies: { p: (typeof people)[number]; fileId: string; hash: string; values: Record<string, string> }[] = [];
  for (const p of people) {
    const given = d.people.find((x) => x.userId === p.id)!.values;
    const missing = custom.filter((b) => !(Object.entries(given).find(([k]) => k.toLowerCase() === b.toLowerCase())?.[1] ?? "").trim());
    if (missing.length) return { error: `Fill in ${missing.join(", ")} for ${p.name}.` };
    const values = { ...autoValues(p, admin.property_name, today), ...given };
    const pdf = await documentPdf({ title: t.title, org: admin.property_name, body: fillTemplate(t.body, values) });
    copies.push({ p, values, hash: sha256Bytes(pdf), fileId: await storePdf(admin.property_id, admin.id, `${t.title} — ${p.name}.pdf`, pdf) });
  }
  if (!copies.length) return { error: "Choose at least one active person." };
  const docId = await sql.begin(async (tx) => {
    const [doc] = await tx<{ id: string }[]>`insert into sign_documents (property_id, title, kind, message, body_text, template_id, due_on, created_by)
      values (${admin.property_id}, ${d.title}, ${t.kind}, ${d.message || null}, ${t.body}, ${t.id}, ${d.dueOn || null}, ${admin.id}) returning id`;
    for (const c of copies) await tx`insert into sign_requests (property_id, document_id, user_id, file_id, original_hash, fields)
      values (${admin.property_id}, ${doc.id}, ${c.p.id}, ${c.fileId}, ${c.hash}, ${tx.json(c.values)})`;
    return doc.id;
  });
  const reqs = await sql<{ id: string; user_id: string }[]>`select id, user_id from sign_requests where document_id = ${docId}`;
  for (const c of copies) await notifySigner(admin.property_id, admin.property_name, admin.name, d.title, t.kind, d.message, d.dueOn, c.p, reqs.find((x) => x.user_id === c.p.id)!.id, false);
  revalidatePath("/documents");
  return { ok: true as const, id: docId, sent: copies.length };
}
