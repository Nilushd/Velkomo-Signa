import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { rootSql } from "@/lib/db";
import { PageHeader } from "@/components/ui";
import type { DocKind } from "@/lib/documents";
import { TemplateEditor } from "./editor";

export const metadata = { title: "Template" };

const STARTER = `Dear {{Name}},

Letter of appointment

We are pleased to offer you the position of {{Position}} in the {{Department}} department of {{Organisation}}, starting on {{Start date}}.

Your monthly salary will be {{Salary}}, paid on the last working day of each month. The first {{Probation period}} are a probation period.

Your normal working hours are 40 hours a week, Monday to Friday. You are entitled to 14 days of annual leave and 7 days of casual leave each year.

Please sign below to confirm that you accept these terms.

Yours sincerely,

Human Resources
{{Organisation}}
{{Date}}`;

export default async function TemplatePage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  let t: { id: string | null; title: string; kind: DocKind; body: string } = { id: null, title: "Letter of appointment", kind: "employment_letter", body: STARTER };
  if (id !== "new") {
    const [row] = await rootSql()<{ id: string; title: string; kind: DocKind; body: string }[]>`
      select id, title, kind, body from doc_templates where id = ${id} and property_id = ${admin.property_id} and archived_at is null`;
    if (!row) notFound();
    t = row;
  }
  return (
    <>
      <Link href="/documents/templates" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-mute hover:text-ink"><ArrowLeft className="h-4 w-4" /> Templates</Link>
      <PageHeader title={t.id ? "Edit template" : "New template"} subtitle="Put a blank wherever each person's details differ. Name, Department, Email, Organisation and Date fill in by themselves." />
      <TemplateEditor initial={t} org={admin.property_name} />
    </>
  );
}
