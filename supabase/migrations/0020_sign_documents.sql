-- Documents for staff to e-sign: contracts, employment letters, policies.
-- An admin sends a PDF (or a typed letter) to chosen people; each signs with a drawn signature + typed name,
-- and gets a signed PDF with a signature certificate (time, shortened IP, device, document fingerprint).
create table if not exists sign_documents (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references properties(id) on delete cascade,
  title text not null,
  kind text not null default 'other' check (kind in ('contract','employment_letter','policy','other')),
  message text,
  body_text text,                                   -- typed letter (when no PDF)
  file_id uuid references files(id) on delete set null,  -- the original PDF
  original_hash text not null,                      -- SHA-256 of what people are asked to sign
  due_on date,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  cancelled_at timestamptz
);
create index if not exists sign_documents_prop on sign_documents (property_id, created_at desc);

create table if not exists sign_requests (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references properties(id) on delete cascade,
  document_id uuid not null references sign_documents(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','signed','declined','cancelled')),
  viewed_at timestamptz,
  signed_at timestamptz,
  signed_name text,
  signature text,                                   -- PNG data URL of the drawn signature
  decline_reason text,
  ip_prefix text,
  user_agent text,
  signed_file_id uuid references files(id) on delete set null,
  signed_hash text,
  verify_code text unique,
  reminded_at timestamptz,
  created_at timestamptz not null default now(),
  unique (document_id, user_id)
);
create index if not exists sign_requests_user on sign_requests (user_id, status);

grant select, insert, update, delete on sign_documents, sign_requests to signa_app;
alter table sign_documents enable row level security;
alter table sign_requests enable row level security;
create policy sign_documents_access on sign_documents to signa_app
  using (property_id = signa_prop() and (signa_is_system() or exists (select 1 from sign_requests r where r.document_id = id and r.user_id = signa_uid())))
  with check (property_id = signa_prop());
create policy sign_requests_access on sign_requests to signa_app
  using (property_id = signa_prop() and (signa_is_system() or user_id = signa_uid()))
  with check (property_id = signa_prop());
