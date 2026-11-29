import Link from "next/link";
import { FileSignature, Plus, LayoutTemplate } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { rootSql } from "@/lib/db";
import { PageHeader, Empty } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { DOC_KINDS, type DocKind } from "@/lib/documents";
import { SignProgress } from "@/components/doc-status";

export const metadata = { title: "Documents" };

export default async function DocumentsPage() {
  const admin = await requireAdmin();
  const docs = await rootSql()<{ id: string; title: string; kind: DocKind; created_at: Date; due: string | null; cancelled_at: Date | null; sender: string | null;
    total: number; signed: number; declined: number }[]>`
    select d.id, d.title, d.kind, d.created_at, to_char(d.due_on, 'DD Mon YYYY') as due, d.cancelled_at, (select name from users where id = d.created_by) as sender,
      (select count(*)::int from sign_requests r where r.document_id = d.id and r.status <> 'cancelled') as total,
      (select count(*)::int from sign_requests r where r.document_id = d.id and r.status = 'signed') as signed,
      (select count(*)::int from sign_requests r where r.document_id = d.id and r.status = 'declined') as declined
    from sign_documents d where d.property_id = ${admin.property_id} order by d.created_at desc`;
  return (
    <>
      <PageHeader title="Documents to sign" subtitle="Send contracts, employment letters and policies for staff to sign electronically."
        actions={<><Link href="/documents/templates" className="btn-secondary"><LayoutTemplate className="h-4 w-4" /> Templates</Link><Link href="/documents/new" className="btn-primary"><Plus className="h-4 w-4" /> Send a document</Link></>} />
      {docs.length === 0 ? (
        <Empty title="Nothing sent yet">Upload a contract or letter as a PDF — or type it — choose who should sign, and they&apos;ll sign it on their phone or computer.</Empty>
      ) : (
        <div className="card overflow-x-auto">
          <table className="table">
            <thead><tr><th>Document</th><th>Type</th><th>Progress</th><th>Sent</th><th>Due</th></tr></thead>
            <tbody>{docs.map((d) => (
              <tr key={d.id} className={d.cancelled_at ? "opacity-60" : "hover:bg-ink-wash/60"}>
                <td><Link href={`/documents/${d.id}`} className="flex items-center gap-2 font-medium text-ink hover:text-brand-700"><FileSignature className="h-4 w-4 text-brand-600" />{d.title}</Link>
                  {d.cancelled_at && <p className="text-xs text-ink-mute">Withdrawn</p>}{d.declined > 0 && <p className="text-xs text-red-700">{d.declined} declined</p>}</td>
                <td className="text-ink-soft">{DOC_KINDS[d.kind]}</td>
                <td><SignProgress signed={d.signed} total={d.total} /></td>
                <td className="whitespace-nowrap text-ink-mute">{fmtDate(d.created_at, false, admin.time_zone)}<span className="block text-xs">{d.sender}</span></td>
                <td className="whitespace-nowrap text-ink-mute">{d.due ?? "—"}</td>
              </tr>))}</tbody>
          </table>
        </div>)}
    </>
  );
}
