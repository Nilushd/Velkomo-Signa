-- Privacy notice is accepted once per person (at their first sign-in), not on every form.
alter table users add column if not exists privacy_accepted_at timestamptz;
alter table users add column if not exists privacy_accepted_version int;
