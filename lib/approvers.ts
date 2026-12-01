import type { Sql } from "./db";

/** Remove approvers (users/groups) that no longer have Approval access on the form. Returns their names. */
export async function pruneApprovers(tx: Sql, formId: string): Promise<string[]> {
  const gone = await tx<{ id: string; name: string }[]>`
    select sa.id, coalesce(u.name, g.name) as name from approval_step_approvers sa
    join approval_steps st on st.id = sa.step_id and st.form_id = ${formId}
    left join users u on u.id = sa.user_id left join groups g on g.id = sa.group_id
    where (sa.user_id is not null and sa.user_id not in (
            select user_id from form_access where form_id = ${formId} and access = 'approve' and user_id is not null
            union select gm.user_id from form_access fa join group_members gm on gm.group_id = fa.group_id where fa.form_id = ${formId} and fa.access = 'approve'))
       or (sa.group_id is not null and sa.group_id not in (select group_id from form_access where form_id = ${formId} and access = 'approve' and group_id is not null))`;
  if (gone.length) await tx`delete from approval_step_approvers where id in ${tx(gone.map((g) => g.id))}`;
  return gone.map((g) => g.name);
}
