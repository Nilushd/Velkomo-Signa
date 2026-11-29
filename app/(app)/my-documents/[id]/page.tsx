import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Download, ShieldCheck } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { rootSql } from "@/lib/db";
import { Alert } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { DOC_KINDS, type DocKind } from "@/lib/documents";
import { DocStatus } from "@/components/doc-status";
import { PdfPreview } from "@/components/pdf-preview";
import { markViewed } from "@/app/actions/documents";
import { SignPanel } from "./sign";

export const metadata = { title: "Sign document" };

export default async function SignDocument({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const { id } = await params;
  const [r] = await rootSql()<{ id: string; status: string; title: string; kind: DocKind; message: string | null; file_id: string | null; sent: Date; due: string | null;
    signed_at: Date | null; signed_name: string | null; signed_file_id: string | null; decline_reason: string | null; cancelled_at: Date | null; sender: string | null; verify_code: string | null }[]>`
    select r.id, r.status, d.title, d.kind, d.message, coalesce(r.file_id, d.file_id) as file_id, d.created_at as sent, to_char(d.due_on, 'DD Mon YYYY') as due, r.signed_at, r.signed_name,
      r.signed_file_id, r.decline_reason, d.cancelled_at, (select name from users where id = d.created_by) as sender, r.verify_code
    from sign_requests r join sign_documents d on d.id = r.document_id where r.id = ${id} and r.user_id = ${u.id}`;
  if (!r) notFound();
  if (r.status === "pending") await markViewed(r.id);
  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/my-documents" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-mute hover:text-ink"><ArrowLeft className="h-4 w-4" /> My documents</Link>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="page-title">{r.title}</h1>
          <p className="mt-1 text-sm text-ink-mute">{DOC_KINDS[r.kind]} from {r.sender ?? u.property_name} · {fmtDate(r.sent, false, u.time_zone)}{r.due ? ` · please sign by ${r.due}` : ""}</p></div>
        <DocStatus status={r.status} />
      </div>
      {r.message && <p className="mb-4 rounded-lg bg-ink-wash/70 p-3 text-sm text-ink-soft"><b className="text-ink">{r.sender ?? "Message"}: </b>{r.message}</p>}
      {r.status === "signed" && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl bg-emerald-50 p-4 ring-1 ring-emerald-200">
          <ShieldCheck className="h-6 w-6 text-emerald-700" />
          <p className="flex-1 text-sm text-emerald-900"><b>Signed by {r.signed_name}</b> on {fmtDate(r.signed_at, true, u.time_zone)}. Verification code <span className="font-mono">{r.verify_code}</span>.</p>
          {r.signed_file_id && <a href={`/api/files/${r.signed_file_id}?download=1`} className="btn-primary btn-sm"><Download className="h-3.5 w-3.5" /> Download signed copy</a>}
        </div>)}
      {r.status === "declined" && <div className="mb-4"><Alert kind="warn">You declined to sign this document: “{r.decline_reason}”.</Alert></div>}
      {r.status === "cancelled" && <div className="mb-4"><Alert kind="info">Your organisation withdrew this document — there&apos;s nothing to sign.</Alert></div>}
      <div className="card overflow-hidden">
        <div className="max-h-[70vh] overflow-y-auto bg-ink-wash/50 p-3 sm:p-5">
          {r.file_id ? <PdfPreview url={`/api/files/${r.file_id}`} /> : <p className="text-sm text-ink-mute">The document file is missing.</p>}
        </div>
      </div>
      {r.status === "pending" && !r.cancelled_at && <SignPanel requestId={r.id} defaultName={u.name} />}
    </div>
  );
}
