import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireAdmin, asUser } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import { SendDocumentForm } from "./form";

export const metadata = { title: "Send a document" };

export default async function NewDocument() {
  const admin = await requireAdmin();
  const { people, groups } = await asUser(admin, async (tx) => ({
    people: await tx<{ id: string; name: string; department: string | null; email: string | null }[]>`select id, name, department, email from users where active and property_id = ${admin.property_id} order by name`,
    groups: await tx<{ id: string; name: string; members: string[] }[]>`select g.id, g.name, coalesce(array_agg(gm.user_id) filter (where gm.user_id is not null), '{}') as members
      from groups g left join group_members gm on gm.group_id = g.id group by g.id order by g.name`,
  }));
  return (
    <>
      <Link href="/documents" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-mute hover:text-ink"><ArrowLeft className="h-4 w-4" /> Documents</Link>
      <PageHeader title="Send a document to sign" subtitle="A contract, employment letter or policy. Each person reads it, signs with their finger or mouse, and gets a signed PDF." />
      <p className="mb-4 max-w-3xl rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-900 ring-1 ring-brand-200">Sending the same letter with different details to each person (position, salary, start date)? <Link href="/documents/templates" className="font-semibold underline">Use a template</Link>.</p>
      <SendDocumentForm people={people} groups={groups} />
    </>
  );
}
