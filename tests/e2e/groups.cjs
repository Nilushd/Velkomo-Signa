const { chromium } = require('playwright');
const pg = require('/home/user/velkomo-signa/node_modules/postgres'); const sql = (pg.default || pg)('postgres://postgres:postgres@localhost:5432/signa');
const B = 'http://localhost:3000', S = __dirname + '/../shots/';
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
async function login(ctx, code, user, pw = 'Welcome123') { const p = ctx.pages()[0] || await ctx.newPage(); await ctx.clearCookies(); await p.goto(B + '/login'); if (await p.locator('#change-property').count()) await p.click('#change-property');
  await p.fill('#property', code); await p.fill('#username', user); await p.fill('#password', pw); await p.click('button[type=submit]'); await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 6000 }).catch(() => {}); await p.waitForLoadState('networkidle');
  if (p.url().includes('/privacy/accept')) { await p.click('button:has-text("I agree")'); await p.waitForURL((u) => !u.pathname.startsWith('/privacy')); } return p; }
(async () => {
  await sql`delete from rate_limits`; await sql`delete from users where username = 'kamal'`; await sql`update properties set group_id = null`; await sql`delete from hotel_groups`;
  const b = await chromium.launch();
  const sa = await b.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 }); await sa.newPage(); const s = await login(sa, 'PLATFORM', 'superadmin', 'superadmin1');
  // group HTL01 + HTL02 on the Hotels page
  await s.check('input[aria-label="Select Demo Hotel One"]'); await s.check('input[aria-label="Select Demo Hotel Two"]');
  await s.click('button:has-text("Group…")'); await s.fill('input[aria-label="Group name"]', 'Demo Collection');
  await s.screenshot({ path: S + 'groups-naming.png' });
  await s.click('button:has-text("Group 2")'); await s.waitForSelector('text=grouped in “Demo Collection”');
  const gp = await sql`select p.property_code from properties p join hotel_groups g on g.id = p.group_id where g.name = 'Demo Collection' order by 1`;
  ok(gp.map((r) => r.property_code).join() === 'HTL01,HTL02', 'Super Admin grouped HTL01 + HTL02');
  await s.screenshot({ path: S + 'groups-list.png' });
  // HTL01 admin adds a cluster user with access to HTL02
  const a1 = await b.newContext({ viewport: { width: 1360, height: 1000 }, deviceScaleFactor: 2 }); await a1.newPage(); const p1 = await login(a1, 'HTL01', 'admin');
  await p1.goto(B + '/users/new'); await p1.waitForSelector('text=Other hotels in Demo Collection');
  await p1.fill('#name', 'Kamal Perera'); await p1.fill('#username', 'kamal'); await p1.fill('#department', 'Cluster Finance'); await p1.fill('#password', 'Welcome123');
  await p1.check('input[name^="hotel_"]'); await p1.locator('section:has-text("Other hotels in Demo Collection")').screenshot({ path: S + 'groups-add-user.png' });
  await p1.click('button:has-text("Create user")'); await p1.waitForURL(/created=1/);
  const [m] = await sql`select up.is_admin from user_properties up join users u on u.id = up.user_id join properties p on p.id = up.property_id where u.username = 'kamal' and p.property_code = 'HTL02'`;
  ok(m && m.is_admin === false, 'Kamal (HTL01) has access to HTL02 as a regular user');
  await p1.locator('#hotels').screenshot({ path: S + 'groups-user-hotels.png' });
  // HTL02 admin sees Kamal as a cluster user and makes him form designer there
  const a2 = await b.newContext({ viewport: { width: 1360, height: 1000 }, deviceScaleFactor: 2 }); await a2.newPage(); const p2 = await login(a2, 'HTL02', 'admin');
  await p2.goto(B + '/users'); const krow = await p2.locator('tr:has-text("Kamal Perera")').innerText(); ok(krow.includes('Cluster · HTL01'), 'HTL02 Users list shows Kamal as a cluster user from HTL01');
  await p2.screenshot({ path: S + 'groups-users-list.png' });
  await p2.click('text=Kamal Perera'); await p2.waitForSelector('text=cluster user from Demo Hotel One');
  await p2.click('button[role=switch][aria-label*="designer" i]'); await p2.waitForTimeout(800);
  const [m2] = await sql`select up.can_build_forms from user_properties up join users u on u.id = up.user_id join properties p on p.id = up.property_id where u.username = 'kamal' and p.property_code = 'HTL02'`;
  ok(m2.can_build_forms === true, 'HTL02 admin made Kamal a form designer in HTL02 only');
  const [home] = await sql`select can_build_forms from users where username = 'kamal'`; ok(home.can_build_forms === false, 'his HTL01 rights are unchanged');
  await p2.screenshot({ path: S + 'groups-member-page.png' });
  // Kamal signs in at HTL01 and switches to HTL02
  const k = await b.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 }); await k.newPage(); let kp = await login(k, 'HTL01', 'kamal');
  if (kp.url().includes('change-password')) { await kp.fill('#current', 'Welcome123'); await kp.fill('#password', 'Kamal2026x'); await kp.fill('#confirm', 'Kamal2026x'); await kp.click('button[type=submit]'); await kp.waitForURL((u) => !u.pathname.includes('change-password')); }
  await kp.goto(B + '/'); await kp.waitForLoadState('networkidle'); if (kp.url().includes('/privacy/accept')) { await kp.click('button:has-text("I agree")'); await kp.waitForURL((u) => !u.pathname.startsWith('/privacy')); }
  ok(!(await kp.locator('a[href="/forms"]').count()), 'in HTL01 he has no Forms menu (not a designer there)');
  if (!(await kp.locator('button[aria-label="Switch hotel"]').count())) console.log('DEBUG', kp.url(), (await kp.locator('body').innerText()).slice(0, 250).replace(/\n/g, ' '));
  await kp.click('button[aria-label="Switch hotel"]'); await kp.waitForSelector('text=Switch hotel'); await kp.screenshot({ path: S + 'groups-switcher.png' });
  await kp.click('[role=menuitem]:has-text("Demo Hotel Two")'); await kp.waitForFunction(() => document.querySelector('aside')?.innerText.includes('HTL02'), null, { timeout: 10000 }).catch(() => {}); await kp.waitForLoadState('networkidle');
  ok((await kp.locator('aside').first().innerText()).includes('Demo Hotel Two') || (await kp.locator('body').innerText()).includes('Demo Hotel Two'), 'switched to Demo Hotel Two');
  await kp.waitForSelector('aside a[href="/forms"]', { timeout: 8000 }).catch(() => {}); ok(await kp.locator('a[href="/forms"]').count() > 0, 'in HTL02 he has the Forms menu (designer there)');
  await kp.goto(B + '/users'); ok(!kp.url().endsWith('/users'), 'not an admin in HTL02 → no Users page');
  await kp.goto(B + '/'); await kp.screenshot({ path: S + 'groups-in-htl02.png' });
  // HTL01 admin's list doesn't show HTL02's own users
  await p1.goto(B + '/users'); const t1 = await p1.locator('table').innerText(); ok(!t1.includes('Cluster ·'), 'HTL01 users list shows only its own people');
  // Ungroup → access ends at once
  await s.goto(B + '/platform'); await s.check('input[aria-label="Select Demo Hotel Two"]'); await s.click('button:has-text("Ungroup")'); await s.waitForSelector('text=ungrouped');
  await kp.goto(B + '/'); ok(!(await kp.locator('button[aria-label="Switch hotel"]').count()) && (await kp.locator('body').innerText()).includes('Demo Hotel One'), 'after ungrouping Kamal is back in HTL01 with no switcher');
  await p2.goto(B + '/users'); ok(!(await p2.locator('text=Kamal Perera').count()), 'HTL02 no longer sees Kamal');
  const [g1] = await sql`select count(*)::int as n from hotel_groups`; ok(g1.n === 1, 'group stays while HTL01 is still in it');
  await s.check('input[aria-label="Select Demo Hotel One"]'); await s.click('button:has-text("Ungroup")'); await s.waitForTimeout(800); await s.waitForLoadState('networkidle');
  const [g0] = await sql`select count(*)::int as n from hotel_groups`; ok(g0.n === 0, 'last hotel ungrouped → empty group removed');
  // regroup for screenshots/demo
  await s.check('input[aria-label="Select Demo Hotel One"]'); await s.check('input[aria-label="Select Demo Hotel Two"]'); await s.click('button:has-text("Group…")'); await s.fill('input[aria-label="Group name"]', 'Demo Collection'); await s.click('button:has-text("Group 2")'); await s.waitForSelector('text=grouped in');
  kp = await login(k, 'HTL01', 'kamal', 'Kamal2026x'); ok(await kp.locator('button[aria-label="Switch hotel"]').count() === 1, 'regrouped → Kamal can switch again (his access was kept)');
  await b.close(); await sql.end();
})().catch((e) => { console.error(e); process.exit(1); });
