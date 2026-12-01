-- Security: rows that link a person, group or form must all belong to the same organisation.
-- (Foreign keys alone don't check the tenant, so an admin could otherwise point a row at another
-- organisation's form or group and gain access there.)

-- A user belongs to an organisation if it's their home, or they are a cluster member there.
create or replace function signa_user_in(uid uuid, pid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from users where id = uid and property_id = pid)
      or exists (select 1 from user_properties up join users u on u.id = up.user_id where up.user_id = uid and up.property_id = pid and signa_same_group(u.property_id, pid))
$$;

create or replace function signa_check_tenant_links() returns trigger language plpgsql security definer set search_path = public as $$
declare ok boolean := true;
begin
  if tg_table_name = 'form_access' then
    ok := exists (select 1 from forms where id = new.form_id and property_id = new.property_id)
      and (new.user_id is null or signa_user_in(new.user_id, new.property_id))
      and (new.group_id is null or exists (select 1 from groups where id = new.group_id and property_id = new.property_id));
  elsif tg_table_name = 'group_members' then
    ok := exists (select 1 from groups where id = new.group_id and property_id = new.property_id) and signa_user_in(new.user_id, new.property_id);
  elsif tg_table_name = 'approval_step_approvers' then
    ok := exists (select 1 from approval_steps where id = new.step_id and property_id = new.property_id)
      and (new.user_id is null or signa_user_in(new.user_id, new.property_id))
      and (new.group_id is null or exists (select 1 from groups where id = new.group_id and property_id = new.property_id));
  end if;
  if not ok then raise exception 'TENANT_MISMATCH' using errcode = '42501'; end if;
  return new;
end $$;

drop trigger if exists form_access_tenant on form_access;
create trigger form_access_tenant before insert or update on form_access for each row execute function signa_check_tenant_links();
drop trigger if exists group_members_tenant on group_members;
create trigger group_members_tenant before insert or update on group_members for each row execute function signa_check_tenant_links();
drop trigger if exists step_approvers_tenant on approval_step_approvers;
create trigger step_approvers_tenant before insert or update on approval_step_approvers for each row execute function signa_check_tenant_links();

-- Remove any mismatched rows that already exist.
delete from form_access fa where not exists (select 1 from forms f where f.id = fa.form_id and f.property_id = fa.property_id)
  or (fa.group_id is not null and not exists (select 1 from groups g where g.id = fa.group_id and g.property_id = fa.property_id))
  or (fa.user_id is not null and not signa_user_in(fa.user_id, fa.property_id));
delete from group_members gm where not exists (select 1 from groups g where g.id = gm.group_id and g.property_id = gm.property_id)
  or not signa_user_in(gm.user_id, gm.property_id);

-- And the access check itself only counts rows of the organisation the session is in.
create or replace function signa_form_access(f uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when bool_or(access = 'approve') then 'approve'
    when bool_or(access = 'review') then 'review'
    when bool_or(access = 'general') then 'general' end
  from form_access fa
  where fa.form_id = f and fa.property_id = signa_prop() and (
    fa.user_id = signa_uid()
    or fa.group_id in (select gm.group_id from group_members gm where gm.user_id = signa_uid() and gm.property_id = signa_prop()))
$$;
grant execute on function signa_user_in(uuid, uuid) to signa_app;
