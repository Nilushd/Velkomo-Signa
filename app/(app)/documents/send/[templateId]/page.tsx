import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { rootSql } from "@/lib/db";
import { PageHeader } from "@/components/ui";
import { customBlanks, type DocKind } from "@/lib/documents";
import { SendFromTemplate } from "./form";

export const metadata = { title: "Send from template" };

export default async function SendTemplate({ params }: { params: Promise<{ templateId: string }> }) {
  const admin = await requireAdmin();
  const { templateId } = await params;
  const [t] = await rootSql()<{ id: string; title: string; kind: DocKind; body: string }[]>`
    select id, title, kind, body from doc_templates where id = ${templateId} and property_id = ${admin.property_id} and archived_at is null`;
  if (!t) notFound();
  const people = await rootSql()<{ id: string; name: string; department: string | null; email: string | null }[]>`
    select id, name, department, email from users where property_id = ${admin.property_id} and active order by name`;
  const today = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: admin.time_zone });
  return (
    <>
      <Link href="/documents/templates" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-mute hover:text-ink"><ArrowLeft className="h-4 w-4" /> Templates</Link>
      <PageHeader title={`Send “${t.title}”`} subtitle="Add the people, fill in their details, and each gets a personalised copy to sign." />
      <SendFromTemplate template={t} blanks={customBlanks(t.body)} people={people} org={admin.property_name} today={today} />
    </>
  );
}
