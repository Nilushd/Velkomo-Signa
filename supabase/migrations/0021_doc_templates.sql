-- Reusable document templates with blanks ({{Position}}, {{Salary}} …) — one personalised copy per person.
create table if not exists doc_templates (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references properties(id) on delete cascade,
  title text not null,
  kind text not null default 'employment_letter' check (kind in ('contract','employment_letter','policy','other')),
  body text not null,
  created_by uuid references users(id) on delete set null,
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);
grant select, insert, update, delete on doc_templates to signa_app;
alter table doc_templates enable row level security;
create policy doc_templates_access on doc_templates to signa_app using (property_id = signa_prop() and signa_is_system()) with check (property_id = signa_prop());

alter table sign_documents add column if not exists template_id uuid references doc_templates(id) on delete set null;
alter table sign_documents alter column original_hash drop not null;
-- personalised copy for this person (when sent from a template)
alter table sign_requests add column if not exists file_id uuid references files(id) on delete set null;
alter table sign_requests add column if not exists original_hash text;
alter table sign_requests add column if not exists fields jsonb;
