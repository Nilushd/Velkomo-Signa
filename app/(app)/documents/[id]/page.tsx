import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Download, Eye } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { rootSql } from "@/lib/db";
import { PageHeader, Alert } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { DOC_KINDS, type DocKind } from "@/lib/documents";
import { DocStatus, SignProgress } from "@/components/doc-status";
import { DocAdminActions } from "./actions";

export const metadata = { title: "Document" };

export default async function DocumentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ sent?: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params; const { sent } = await searchParams;
  const sql = rootSql();
  const [d] = await sql<{ id: string; title: string; kind: DocKind; message: string | null; file_id: string | null; created_at: Date; due: string | null; cancelled_at: Date | null; sender: string | null; original_hash: string | null; template: string | null }[]>`
    select d.id, d.title, d.kind, d.message, d.file_id, d.created_at, to_char(d.due_on, 'DD Mon YYYY') as due, d.cancelled_at, d.original_hash, (select title from doc_templates where id = d.template_id) as template,
      (select name from users where id = d.created_by) as sender from sign_documents d where d.id = ${id} and d.property_id = ${admin.property_id}`;
  if (!d) notFound();
  const rows = await sql<{ id: string; name: string; department: string | null; status: string; viewed_at: Date | null; signed_at: Date | null; signed_file_id: string | null; decline_reason: string | null; reminded_at: Date | null; file_id: string | null }[]>`
    select r.id, u.name, u.department, r.status, r.viewed_at, r.signed_at, r.signed_file_id, r.decline_reason, r.reminded_at, r.file_id
    from sign_requests r join users u on u.id = r.user_id where r.document_id = ${id} order by (r.status = 'pending') desc, u.name`;
  const live = rows.filter((r) => r.status !== "cancelled");
  const signed = live.filter((r) => r.status === "signed").length;
  const waiting = live.filter((r) => r.status === "pending").length;
  const tz = admin.time_zone;
  return (
    <>
      <Link href="/documents" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-mute hover:text-ink"><ArrowLeft className="h-4 w-4" /> Documents</Link>
      <PageHeader title={d.title} subtitle={`${DOC_KINDS[d.kind]} · sent ${fmtDate(d.created_at, true, tz)} by ${d.sender ?? "an admin"}${d.due ? ` · sign by ${d.due}` : ""}`}
        actions={<>
          {d.file_id && <a className="btn-secondary" href={`/api/files/${d.file_id}`} target="_blank" rel="noopener"><Eye className="h-4 w-4" /> View document</a>}
          {!d.cancelled_at && <DocAdminActions id={d.id} waiting={waiting} />}
        </>} />
      {sent && <div className="mb-4"><Alert kind="success">Sent to {sent} {sent === "1" ? "person" : "people"}. They&apos;ve been notified by e-mail and in the app.</Alert></div>}
      {d.cancelled_at && <div className="mb-4"><Alert kind="warn">Withdrawn on {fmtDate(d.cancelled_at, true, tz)}. Copies already signed are kept.</Alert></div>}
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <div className="card p-4"><p className="text-xs text-ink-mute">Signed</p><p className="text-2xl font-semibold text-emerald-700">{signed}</p></div>
        <div className="card p-4"><p className="text-xs text-ink-mute">Waiting</p><p className="text-2xl font-semibold text-amber-700">{waiting}</p></div>
        <div className="card p-4"><SignProgress signed={signed} total={live.length} /></div>
      </div>
      {d.message && <p className="mb-4 rounded-lg bg-ink-wash/70 p-3 text-sm text-ink-soft"><b className="text-ink">Message: </b>{d.message}</p>}
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Person</th><th>Status</th><th>Opened</th><th>Signed</th><th></th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id}>
              <td><p className="font-medium">{r.name}</p><p className="text-xs text-ink-mute">{r.department ?? ""}</p></td>
              <td><DocStatus status={r.status} />{r.decline_reason && <p className="mt-1 max-w-xs text-xs text-red-700">“{r.decline_reason}”</p>}</td>
              <td className="whitespace-nowrap text-ink-mute">{r.viewed_at ? fmtDate(r.viewed_at, true, tz) : r.status === "pending" ? "Not yet" : "—"}</td>
              <td className="whitespace-nowrap text-ink-mute">{r.signed_at ? fmtDate(r.signed_at, true, tz) : "—"}</td>
              <td className="whitespace-nowrap text-right">{r.file_id && !r.signed_file_id && <a className="btn-ghost btn-sm" href={`/api/files/${r.file_id}`} target="_blank" rel="noopener"><Eye className="h-3.5 w-3.5" /> Their copy</a>}{r.signed_file_id && <a className="btn-secondary btn-sm" href={`/api/files/${r.signed_file_id}?download=1`}><Download className="h-3.5 w-3.5" /> Signed PDF</a>}</td>
            </tr>))}</tbody>
        </table>
      </div>
      {d.original_hash ? <p className="mt-3 text-xs text-ink-mute">Document fingerprint (SHA-256): <span className="break-all font-mono">{d.original_hash}</span></p>
        : <p className="mt-3 text-xs text-ink-mute">Sent from the template “{d.template}” — each person has their own personalised copy and fingerprint.</p>}
    </>
  );
}
