"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { FileUp, PenLine, Send, X, FileText } from "lucide-react";
import { sendDocument } from "@/app/actions/documents";
import { uploadFile } from "@/lib/upload-client";
import { Picker, type PickOption } from "@/components/picker";
import { Alert } from "@/components/ui";

type Person = { id: string; name: string; department: string | null; email: string | null };

export function SendDocumentForm({ people, groups }: { people: Person[]; groups: { id: string; name: string; members: string[] }[] }) {
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<"contract" | "employment_letter" | "policy" | "other">("employment_letter");
  const [source, setSource] = useState<"pdf" | "text">("pdf");
  const [file, setFile] = useState<{ id: string; name: string; size: number } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [body, setBody] = useState("");
  const [message, setMessage] = useState("");
  const [due, setDue] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  const options: PickOption[] = [
    ...groups.map((g) => ({ key: `g:${g.id}`, label: g.name, sub: `Group · ${g.members.length} people`, kind: "group" as const })),
    ...people.map((p) => ({ key: `u:${p.id}`, label: p.name, sub: p.department ?? (p.email ? p.email : "no e-mail — app only"), kind: "user" as const })),
  ];
  const userIds = [...new Set(picked.flatMap((k) => k.startsWith("g:") ? groups.find((g) => `g:${g.id}` === k)?.members ?? [] : [k.slice(2)]))];

  async function pickFile(f: File) {
    setErr(null);
    if (!/\.pdf$/i.test(f.name)) { setErr("Choose a PDF file. Save Word documents as PDF first."); return; }
    setUploading(true);
    try { const r = await uploadFile(f, { purpose: "document" }); setFile({ id: r.fileId, name: r.name, size: r.size }); if (!title) setTitle(f.name.replace(/\.pdf$/i, "")); }
    catch (e) { setErr(e instanceof Error ? e.message : "Upload failed"); }
    finally { setUploading(false); }
  }
  const send = () => start(async () => {
    setErr(null);
    const r = await sendDocument({ title, kind, message, body: source === "text" ? body : "", fileId: source === "pdf" ? file?.id ?? null : null, dueOn: due, userIds });
    if ("error" in r && r.error) { setErr(r.error); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    if ("id" in r) router.push(`/documents/${r.id}?sent=${r.sent}`);
  });

  return (
    <div className="max-w-3xl space-y-6">
      {err && <Alert kind="error">{err}</Alert>}
      <section className="card space-y-4 p-5">
        <h2 className="font-semibold">1. The document</h2>
        <div className="grid gap-4 sm:grid-cols-[1fr_220px]">
          <div><label className="label" htmlFor="dt">Title</label><input id="dt" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Employment contract 2027" /></div>
          <div><label className="label" htmlFor="dk">Type</label>
            <select id="dk" className="input" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
              <option value="employment_letter">Employment letter</option><option value="contract">Contract</option><option value="policy">Policy</option><option value="other">Other</option>
            </select></div>
        </div>
        <div className="inline-flex rounded-lg border border-ink-line bg-white p-0.5" role="tablist">
          {([["pdf", "Upload a PDF", FileUp], ["text", "Write a letter", PenLine]] as const).map(([v, l, I]) => (
            <button key={v} type="button" role="tab" aria-selected={source === v} onClick={() => setSource(v)}
              className={clsx("flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium", source === v ? "bg-brand-600 text-white" : "text-ink-soft hover:bg-ink-wash")}><I className="h-4 w-4" /> {l}</button>))}
        </div>
        {source === "pdf" ? (
          file ? (
            <div className="flex items-center gap-3 rounded-lg border border-ink-line p-3">
              <FileText className="h-8 w-8 text-red-600" /><div className="min-w-0 flex-1"><p className="truncate font-medium">{file.name}</p><p className="text-xs text-ink-mute">{Math.max(1, Math.round(file.size / 1024))} KB · PDF</p></div>
              <button type="button" className="btn-ghost btn-sm" onClick={() => setFile(null)} aria-label="Remove file"><X className="h-4 w-4" /></button>
            </div>
          ) : (
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-ink-line bg-ink-wash/40 px-4 py-10 text-center hover:border-brand-400">
              <FileUp className="h-8 w-8 text-brand-600" />
              <span className="font-medium">{uploading ? "Uploading…" : "Choose the PDF to be signed"}</span>
              <span className="text-xs text-ink-mute">Up to 10 MB. Signatures are added on a certificate page at the end.</span>
              <input type="file" accept="application/pdf,.pdf" className="sr-only" disabled={uploading} onChange={(e) => e.target.files?.[0] && pickFile(e.target.files[0])} />
            </label>)
        ) : (
          <div>
            <label className="label" htmlFor="db">Letter</label>
            <textarea id="db" rows={14} className="input font-[inherit] leading-relaxed" value={body} onChange={(e) => setBody(e.target.value)}
              placeholder={"Dear colleague,\n\nWe are pleased to confirm your appointment as …\n\nYour terms of employment are …\n\nPlease sign below to accept these terms.\n\nYours sincerely,\nHuman Resources"} />
            <p className="help">Laid out on A4 with your organisation&apos;s name. Leave a blank line between paragraphs.</p>
          </div>)}
      </section>

      <section className="card space-y-4 p-5">
        <h2 className="font-semibold">2. Who signs</h2>
        <Picker options={options} selected={picked} onChange={setPicked} placeholder="Add people or groups…" />
        <p className="text-sm text-ink-mute">{userIds.length ? `${userIds.length} ${userIds.length === 1 ? "person" : "people"} will each sign their own copy.` : "Each person you add signs their own copy."}</p>
        <div className="grid gap-4 sm:grid-cols-[1fr_200px]">
          <div><label className="label" htmlFor="dm">Message <span className="font-normal text-ink-mute">(optional)</span></label>
            <textarea id="dm" rows={3} className="input" value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Please read and sign by Friday. Contact HR with any questions." /></div>
          <div><label className="label" htmlFor="dd">Sign by <span className="font-normal text-ink-mute">(optional)</span></label>
            <input id="dd" type="date" className="input" value={due} onChange={(e) => setDue(e.target.value)} /></div>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary px-6 py-3 text-base" disabled={pending || uploading} onClick={send}><Send className="h-4 w-4" /> {pending ? "Sending…" : `Send for signature${userIds.length ? ` (${userIds.length})` : ""}`}</button>
        <p className="text-sm text-ink-mute">Each person gets an e-mail and an app notification.</p>
      </div>
    </div>
  );
}
