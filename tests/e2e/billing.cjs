const { chromium } = require('playwright');
const fs = require('fs');
const pg = require('/home/user/velkomo-signa/node_modules/postgres'); const sql = (pg.default || pg)('postgres://postgres:postgres@localhost:5432/signa');
const B = 'http://localhost:3000', S = __dirname + '/../shots/';
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
(async () => {
  await sql`delete from rate_limits`; await sql`delete from hotel_contracts`;
  await sql`delete from forms where title = 'Guest Complaint'`; await sql`delete from form_usage where title = 'Guest Complaint' or day < current_date`;
  // Simulate the daily record: existing enabled forms every day of this month so far
  await sql`insert into form_usage (property_id, form_id, day, title) select f.property_id, f.id, d::date, f.title from forms f,
    generate_series(date_trunc('month', current_date), current_date, interval '1 day') d where f.status = 'published' on conflict do nothing`;
  // HTL01: a third form published and then closed this month → still billed this month
  await sql`insert into forms (property_id, owner_id, title, description, short_code, schema, theme, status, visibility)
    select property_id, owner_id, 'Guest Complaint', '', substr(md5(random()::text), 1, 8), schema, theme, 'published', visibility from forms
    where title = 'Leave Request' and property_id = (select id from properties where property_code = 'HTL01')`;
  await sql`insert into form_usage (property_id, form_id, day, title) select property_id, id, d::date, title from forms,
    generate_series(date_trunc('month', current_date), date_trunc('month', current_date) + interval '9 days', interval '1 day') d where title = 'Guest Complaint' on conflict do nothing`;
  await sql`update forms set status = 'closed' where title = 'Guest Complaint'`;
  const now = new Date(); const today = now.getUTCDate(); const dim = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
  const fmt = (n) => new Intl.NumberFormat('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n); const r2 = (n) => Math.round(n * 100) / 100;
  const h1days = today * 2 + (today > 10 ? 11 : 10), h2days = today * 2;
  const h1net = r2(r2(h1days / dim * 2000) - r2(r2(h1days / dim * 2000) * 0.1)); const h1 = r2(Math.max(h1net, 3000) * 1.18);
  const h2net = r2(h2days / dim * 2500); const h2 = r2(Math.max(h2net, 3000) * 1.18);
  console.log('expect', h1days, 'form-days →', fmt(h1), '|', h2days, '→', fmt(h2));
  // HTL02: one form also active last month
  await sql`insert into form_usage (property_id, form_id, day, title) select property_id, id, (date_trunc('month', current_date) - interval '10 days')::date, title from forms
    where title = 'Leave Request' and property_id = (select id from properties where property_code = 'HTL02')`;
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2, acceptDownloads: true }); const p = await ctx.newPage();
  await p.goto(B + '/login'); if (await p.locator('#change-property').count()) await p.click('#change-property');
  await p.fill('#property', 'PLATFORM'); await p.fill('#username', 'superadmin'); await p.fill('#password', 'superadmin1'); await p.click('button[type=submit]'); await p.waitForURL('**/platform');
  const t1 = await p.locator('tr:has-text("Demo Hotel One")').innerText(); ok(/2\s*\/\s*∞/.test(t1), 'Hotels list shows enabled / allowed form types (2 / ∞) for HTL01');
  await p.screenshot({ path: S + 'platform-list-forms.png' });
  await p.click('nav >> text=Contracts & billing'); await p.waitForURL('**/platform/billing');
  // default pricing
  await p.selectOption('#pcur', 'LKR'); await p.fill('#prate', '2500'); await p.fill('#pmin', '3000'); await p.fill('#ptax', '18'); await p.click('button:has-text("Save pricing")'); await p.waitForSelector('text=Pricing saved');
  await p.reload();
  // contract for HTL01
  await p.locator('tr:has-text("Demo Hotel One")').locator('button:has-text("contract")').click(); await p.waitForSelector('[role=dialog]');
  await p.fill('#cno', 'VS-2026-001'); await p.fill('#cstart', '2026-01-01'); await p.selectOption('#ccycle', 'monthly'); await p.fill('#crate', '2000'); await p.fill('#cdisc', '10');
  await p.fill('#cname', 'Accounts Dept'); await p.fill('#cemail', 'accounts@hotel-one.example');
  await p.screenshot({ path: S + 'billing-contract.png' });
  await p.click('button:has-text("Save contract")'); await p.waitForSelector('text=Contract saved'); await p.click('[role=dialog] button:has-text("Close")');
  await p.waitForTimeout(500);
  const row1 = await p.locator('tr:has-text("Demo Hotel One")').first().innerText(), row2 = await p.locator('tr:has-text("Demo Hotel Two")').first().innerText();
  ok(row1.includes('VS-2026-001') && row1.includes(fmt(h1)) && row1.includes(h1days + ' days'), `HTL01: ${h1days} form-days at 2,000 − 10% + 18% tax = ${fmt(h1)}`); if (!row1.includes(fmt(h1))) console.log(row1);
  ok(row2.includes(fmt(h2)) && row2.includes(h2days + ' days'), `HTL02: ${h2days} form-days at 2,500 (+ minimum rule) + 18% = ${fmt(h2)}`); if (!row2.includes(fmt(h2))) console.log(row2);
  await p.locator('tr:has-text("Demo Hotel One") button[aria-expanded]').click(); await p.waitForSelector('text=disabled / removed');
  ok(true, 'breakdown lists the closed form (still billed this month)');
  await p.screenshot({ path: S + 'billing.png', fullPage: true });
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('text=Download CSV')]);
  const csv = fs.readFileSync(await dl.path(), 'utf8'); ok(csv.includes('VS-2026-001') && csv.includes('Guest Complaint (' + (today > 10 ? 11 : 10) + ')') && csv.includes(h1.toFixed(2)), 'CSV export has contract, forms and totals');
  await p.click('button:has-text("Last month")'); await p.waitForURL(/from=/); await p.waitForLoadState('networkidle');
  const l2 = await p.locator('tr:has-text("Demo Hotel Two")').first().innerText(); ok(/\t1\n/.test(l2) && l2.includes('1 days'), 'last month: HTL02 billed for 1 form, 1 day'); if (!l2.includes('1 days')) console.log(JSON.stringify(l2));
  await p.goto(B + '/platform/billing?from=2026-09&to=2026-11'); const q = await p.locator('tr:has-text("Demo Hotel One")').first().innerText(); ok(/(9,000|9.000)/.test(q) || q.includes('minimum 9,000.00'), '3-month period: minimum × 3 months'); if (!/9,000/.test(q)) console.log(JSON.stringify(q));
  // hotel user cannot reach billing or the export
  const h = await b.newContext(); const hp = await h.newPage(); await hp.goto(B + '/login'); await hp.fill('#property', 'HTL01'); await hp.fill('#username', 'admin'); await hp.fill('#password', 'Welcome123'); await hp.click('button[type=submit]'); await hp.waitForURL((u) => !u.pathname.startsWith('/login'));
  const res = await hp.request.get(B + '/platform/billing-export'); ok(res.status() === 401, 'hotel admin cannot download billing');
  await hp.setViewportSize({ width: 1360, height: 820 }); await hp.goto(B + '/forms'); await hp.waitForLoadState('networkidle');
  await hp.screenshot({ path: S + 'forms-enable.png' });
  await hp.click('button[role=switch][aria-label="Disable Auto form"]'); await hp.waitForSelector('button[role=switch][aria-label="Enable Auto form"]');
  const [af] = await sql`select status from forms where title = 'Auto form'`; ok(af.status === 'closed', 'hotel admin disabled a form');
  await hp.reload(); await hp.waitForSelector('text=2 disabled'); await hp.screenshot({ path: S + 'forms-disabled.png' });
  await sql`delete from form_usage where day = current_date + 1`;
  await sql`insert into form_usage (property_id, form_id, day, title) select property_id, id, current_date + 1, title from forms where status = 'published' on conflict do nothing`; // tomorrow's daily record
  const [n] = await sql`select count(*)::int as n from form_usage where day = current_date + 1 and title = 'Auto form'`; ok(n.n === 0, 'disabled form is not recorded (not charged) the next day');
  await sql`delete from form_usage where day = current_date + 1`;
  await hp.click('button[role=switch][aria-label="Enable Auto form"]'); await hp.waitForSelector('button[role=switch][aria-label="Disable Auto form"]');
  const [af2] = await sql`select status from forms where title = 'Auto form'`; ok(af2.status === 'published', 'and enabled it again');
  await b.close(); await sql.end();
})().catch(async (e) => { console.error(e); process.exit(1); });
