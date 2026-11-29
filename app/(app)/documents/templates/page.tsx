import Link from "next/link";
import { ArrowLeft, LayoutTemplate, Plus, Send } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { rootSql } from "@/lib/db";
import { PageHeader, Empty } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { DOC_KINDS, customBlanks, type DocKind } from "@/lib/documents";

export const metadata = { title: "Document templates" };

export default async function Templates() {
  const admin = await requireAdmin();
  const rows = await rootSql()<{ id: string; title: string; kind: DocKind; body: string; updated_at: Date; sent: number }[]>`
    select t.id, t.title, t.kind, t.body, t.updated_at, (select count(*)::int from sign_requests r join sign_documents d on d.id = r.document_id where d.template_id = t.id) as sent
    from doc_templates t where t.property_id = ${admin.property_id} and t.archived_at is null order by t.title`;
  return (
    <>
      <Link href="/documents" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-mute hover:text-ink"><ArrowLeft className="h-4 w-4" /> Documents</Link>
      <PageHeader title="Document templates" subtitle="Write a letter or contract once with blanks like {{Position}} — then send a personalised copy to each person."
        actions={<Link href="/documents/templates/new" className="btn-primary"><Plus className="h-4 w-4" /> New template</Link>} />
      {rows.length === 0 ? <Empty title="No templates yet">Create an appointment letter, contract or policy acknowledgement once, and reuse it for every new joiner.</Empty> : (
        <div className="grid gap-3 sm:grid-cols-2">{rows.map((t) => {
          const blanks = customBlanks(t.body);
          return (
            <div key={t.id} className="card flex flex-col p-5">
              <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700"><LayoutTemplate className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1"><Link href={`/documents/templates/${t.id}`} className="font-semibold hover:text-brand-700">{t.title}</Link>
                  <p className="text-xs text-ink-mute">{DOC_KINDS[t.kind]} · updated {fmtDate(t.updated_at, false, admin.time_zone)} · sent to {t.sent} {t.sent === 1 ? "person" : "people"}</p></div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">{blanks.length ? blanks.map((b) => <span key={b} className="rounded-md bg-amber-50 px-2 py-0.5 text-xs text-amber-900 ring-1 ring-amber-200">{b}</span>)
                : <span className="text-xs text-ink-mute">No blanks to fill — the same text for everyone</span>}</div>
              <div className="mt-4 flex gap-2 pt-1">
                <Link href={`/documents/send/${t.id}`} className="btn-primary btn-sm"><Send className="h-3.5 w-3.5" /> Send</Link>
                <Link href={`/documents/templates/${t.id}`} className="btn-ghost btn-sm">Edit</Link>
              </div>
            </div>);
        })}</div>)}
    </>
  );
}
