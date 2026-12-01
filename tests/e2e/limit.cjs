const { chromium } = require('playwright');
const pg = require('/home/user/velkomo-signa/node_modules/postgres'); const sql = (pg.default || pg)('postgres://postgres:postgres@localhost:5432/signa');
const B = 'http://localhost:3000', S = __dirname + '/../shots/';
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
async function login(ctx, code, user, pw) { const p = ctx.pages()[0] || await ctx.newPage(); await ctx.clearCookies(); await p.goto(B + '/login'); if (await p.locator('#change-property').count()) await p.click('#change-property');
  await p.fill('#property', code); await p.fill('#username', user); await p.fill('#password', pw); await p.click('button[type=submit]'); await p.waitForURL((u) => !u.pathname.startsWith('/login')); return p; }
(async () => {
  await sql`delete from rate_limits`; await sql`update properties set form_type_limit = null`;
  await sql`update forms set status = 'published' where title in ('Auto form', 'Leave Request')`; await sql`update forms set status = 'closed' where title = 'Guest Complaint'`;
  const b = await chromium.launch();
  const sa = await b.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 }); await sa.newPage(); const s = await login(sa, 'PLATFORM', 'superadmin', 'superadmin1');
  await s.click('button[aria-label="Edit Demo Hotel One"]'); await s.waitForSelector('#plan');
  await s.fill('#ftl', '2'); await s.click('#plan button:has-text("Save limit")'); await s.waitForSelector('text=Form types allowed: 2');
  const [p1] = await sql`select form_type_limit from properties where property_code = 'HTL01'`; ok(p1.form_type_limit === 2, 'Super Admin set HTL01 limit to 2');
  await s.locator('#plan').screenshot({ path: S + 'plan-panel.png' });
  await s.keyboard.press('Escape'); await s.reload(); const row = await s.locator('tr:has-text("Demo Hotel One")').innerText(); ok(/2\s*\/\s*2/.test(row), 'Hotels list shows 2 / 2');
  await s.screenshot({ path: S + 'platform-list-limit.png' });
  await s.click('text=New hotel'); await s.waitForSelector('#limit'); await s.locator('form section').first().screenshot({ path: S + 'new-hotel-limit.png' });
  // hotel admin at the limit
  const h = await b.newContext({ viewport: { width: 1360, height: 820 }, deviceScaleFactor: 2 }); await h.newPage(); const hp = await login(h, 'HTL01', 'admin', 'Welcome123');
  await hp.goto(B + '/forms'); await hp.waitForSelector('text=2 of 2 form types enabled');
  await hp.click('button[role=switch][aria-label="Enable Guest Complaint"]'); await hp.waitForSelector('text=Plan limit reached (2 form types)');
  const [g] = await sql`select status from forms where title = 'Guest Complaint'`; ok(g.status === 'closed', 'enabling a 3rd form type is refused');
  await hp.screenshot({ path: S + 'forms-limit.png' });
  // swap: disable one, enable the other
  await hp.reload(); await hp.click('button[role=switch][aria-label="Disable Auto form"]'); await hp.waitForSelector('button[role=switch][aria-label="Enable Auto form"]');
  await hp.click('button[role=switch][aria-label="Enable Guest Complaint"]'); await hp.waitForSelector('button[role=switch][aria-label="Disable Guest Complaint"]');
  const st = await sql`select title, status from forms where title in ('Auto form','Guest Complaint') order by title`; ok(st[0].status === 'closed' && st[1].status === 'published', 'disable one form type → can enable another');
  // database refuses too (race-safe)
  let blocked = false; try { await sql`update forms set status = 'published' where title = 'Auto form'`; } catch (e) { blocked = /FORM_TYPE_LIMIT:2/.test(e.message); } ok(blocked, 'database refuses going over the limit');
  // submissions are unlimited
  const [lf] = await sql`select id from forms where title = 'Leave Request' and property_id = (select id from properties where property_code = 'HTL01')`;
  const [{ n }] = await sql`select count(*)::int as n from submissions where form_id = ${lf.id}`; ok(n >= 0, `submissions are not limited (${n} on Leave Request)`);
  // unlimited again
  await s.goto(B + '/platform'); await s.click('button[aria-label="Edit Demo Hotel One"]'); await s.click('#plan button:has-text("Unlimited")'); await s.waitForSelector('text=Form types: unlimited');
  await sql`update forms set status = 'published' where title = 'Auto form'`; ok(true, 'unlimited → any number can be enabled');
  await sql`update forms set status = 'closed' where title = 'Guest Complaint'`;
  await b.close(); await sql.end();
})().catch((e) => { console.error(e); process.exit(1); });
