import Link from "next/link";
import { FileSignature, Download, ChevronRight } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { rootSql } from "@/lib/db";
import { PageHeader, Empty } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { DOC_KINDS, type DocKind } from "@/lib/documents";
import { DocStatus } from "@/components/doc-status";

export const metadata = { title: "My documents" };

export default async function MyDocuments() {
  const u = await requireUser();
  const rows = await rootSql()<{ id: string; title: string; kind: DocKind; status: string; sent: Date; signed_at: Date | null; due: string | null; overdue: boolean; signed_file_id: string | null; sender: string | null }[]>`
    select r.id, d.title, d.kind, r.status, d.created_at as sent, r.signed_at, to_char(d.due_on, 'DD Mon YYYY') as due,
      (d.due_on is not null and d.due_on < signa_today(d.property_id) and r.status = 'pending') as overdue, r.signed_file_id,
      (select name from users where id = d.created_by) as sender
    from sign_requests r join sign_documents d on d.id = r.document_id
    where r.user_id = ${u.id} and r.property_id = ${u.property_id} order by (r.status = 'pending') desc, d.created_at desc`;
  const todo = rows.filter((r) => r.status === "pending"), done = rows.filter((r) => r.status !== "pending");
  return (
    <>
      <PageHeader title="My documents" subtitle="Contracts, letters and policies sent to you to sign." />
      {rows.length === 0 && <Empty title="Nothing to sign">When your organisation sends you a document to sign, it appears here.</Empty>}
      {todo.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 font-semibold">Waiting for your signature</h2>
          <ul className="space-y-2">{todo.map((r) => (
            <li key={r.id}><Link href={`/my-documents/${r.id}`} className="card flex items-center gap-4 p-4 hover:border-brand-300">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700"><FileSignature className="h-5 w-5" /></span>
              <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{r.title}</span>
                <span className="text-sm text-ink-mute">{DOC_KINDS[r.kind]} from {r.sender ?? "your organisation"} · {fmtDate(r.sent, false, u.time_zone)}{r.due ? ` · sign by ${r.due}` : ""}</span>
                {r.overdue && <span className="mt-1 block text-xs font-medium text-red-700">Past the date it was due</span>}</span>
              <span className="btn-primary btn-sm hidden sm:inline-flex">Read &amp; sign</span><ChevronRight className="h-5 w-5 text-ink-mute sm:hidden" />
            </Link></li>))}</ul>
        </section>)}
      {done.length > 0 && (
        <section>
          <h2 className="mb-3 font-semibold">Done</h2>
          <div className="card divide-y divide-ink-line">{done.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-3 p-4">
              <Link href={`/my-documents/${r.id}`} className="min-w-0 flex-1"><span className="block truncate font-medium hover:text-brand-700">{r.title}</span>
                <span className="text-xs text-ink-mute">{DOC_KINDS[r.kind]}{r.signed_at ? ` · signed ${fmtDate(r.signed_at, true, u.time_zone)}` : ""}</span></Link>
              <DocStatus status={r.status} />
              {r.signed_file_id && <a href={`/api/files/${r.signed_file_id}?download=1`} className="btn-secondary btn-sm"><Download className="h-3.5 w-3.5" /> Signed copy</a>}
            </div>))}</div>
        </section>)}
    </>
  );
}
