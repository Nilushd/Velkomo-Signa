import { getSession, asUser } from "./auth";
import { rootSql } from "./db";
import { sha256 } from "./crypto";
import { fileIdsIn } from "./validate";
import type { Field } from "./types";

export interface StoredFile { id: string; property_id: string; name: string; mime: string; data: Buffer | null; storage_key: string | null; is_public: boolean; uploaded_by: string | null; size: number }

/**
 * May this request read the file? Logos are public. Attachments: a signed-in user of the property who can see a
 * submission containing the file (Row Level Security decides), or the e-mail approval link (?a=) / status link (?s=)
 * of that submission.
 */
export async function canReadFile(f: Pick<StoredFile, "id" | "property_id" | "is_public" | "uploaded_by">, params: URLSearchParams) {
  if (f.is_public) return true;
  const needle = `%${f.id}%`;
  // Only a real attachment counts: the id must sit in one of the form's file fields (not typed into a text
  // answer) of a submission of the same organisation as the file.
  const attached = (rows: { data: Record<string, unknown>; schema: Field[]; property_id: string }[]) =>
    rows.some((r) => r.property_id === f.property_id && fileIdsIn(r.schema, r.data).includes(f.id));
  const u = await getSession();
  if (u && u.property_id === f.property_id) {
    if (u.is_admin || f.uploaded_by === u.id) return true;
    const rows = await asUser(u, (tx) => tx<{ data: Record<string, unknown>; schema: Field[]; property_id: string }[]>`
      select s.data, fo.schema, s.property_id from submissions s join forms fo on fo.id = s.form_id where s.data::text like ${needle}
      union all select v.data, fo.schema, s.property_id from submission_versions v join submissions s on s.id = v.submission_id join forms fo on fo.id = s.form_id
        where v.data::text like ${needle} limit 50`);
    if (attached(rows)) return true;
    // documents sent for e-signature: the original and each person's own signed copy
    const signed = await rootSql()`select 1 from sign_requests r join sign_documents d on d.id = r.document_id
      where r.user_id = ${u.id} and r.property_id = ${f.property_id} and (d.file_id = ${f.id} or r.file_id = ${f.id} or r.signed_file_id = ${f.id}) limit 1`;
    if (signed.length) return true;
  }
  const sql = rootSql();
  const a = params.get("a"), s = params.get("s");
  if (a) {
    const rows = await sql<{ data: Record<string, unknown>; schema: Field[]; property_id: string }[]>`
      select sub.data, fo.schema, sub.property_id from action_tokens t join approvals ap on ap.id = t.approval_id join submissions sub on sub.id = ap.submission_id
      join forms fo on fo.id = sub.form_id join users au on au.id = ap.approver_user_id and au.active
      where t.token_hash = ${sha256(a)} and t.used_at is null and t.expires_at > now() and sub.data::text like ${needle}`;
    if (attached(rows)) return true;
  }
  if (s) {
    const rows = await sql<{ data: Record<string, unknown>; schema: Field[]; property_id: string }[]>`
      select sub.data, fo.schema, sub.property_id from status_tokens t join submissions sub on sub.id = t.submission_id join forms fo on fo.id = sub.form_id
      where t.token_hash = ${sha256(s)} and sub.data::text like ${needle}`;
    if (attached(rows)) return true;
  }
  return false;
}

/** Content-Disposition that keeps non-ASCII file names intact. */
export function disposition(kind: "inline" | "attachment", name: string) {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

/** The file's bytes, wherever they are stored (for the ZIP, PDFs, and the upload check). */
export async function fileBytes(f: { data: Buffer | null; storage_key: string | null }): Promise<Uint8Array | null> {
  if (f.data) return new Uint8Array(f.data);
  if (f.storage_key) { const { getObject } = await import("./storage"); return getObject(f.storage_key); }
  return null;
}
