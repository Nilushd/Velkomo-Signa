/**
 * Create or update a Platform (Super Admin) account.
 *   npm run platform:admin -- <username> <password> ["Full name"] [email]
 * Signs in on the normal login page with property code PLATFORM.
 * If the account exists, its password is replaced and it is unlocked and re-activated.
 */
import postgres from "postgres";
import bcrypt from "bcryptjs";

async function main() {
  const [username, password, name = "Super Admin", email = null] = process.argv.slice(2);
  if (!username || !password) { console.error('Usage: npm run platform:admin -- <username> <password> ["Full name"] [email]'); process.exit(1); }
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) { console.error("Password needs 8+ characters with a letter and a number."); process.exit(1); }
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false, onnotice: () => {} });
  const hash = await bcrypt.hash(password, 10);
  const [row] = await sql<{ created: boolean }[]>`
    insert into platform_admins (username, name, email, password_hash, active, must_change_password)
    values (${username}, ${name}, ${email}, ${hash}, true, false)
    on conflict ((lower(username))) do update set password_hash = excluded.password_hash, active = true, failed_logins = 0, locked_until = null, must_change_password = false
    returning (xmax = 0) as created`;
  await sql`delete from platform_sessions where admin_id = (select id from platform_admins where lower(username) = lower(${username}))`;
  console.log(`${row.created ? "Created" : "Updated"} Super Admin "${username}". Sign in with property code PLATFORM.`);
  await sql.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
