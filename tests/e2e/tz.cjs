const { chromium } = require('playwright');
const pg = require('/home/user/velkomo-signa/node_modules/postgres'); const sql = (pg.default || pg)('postgres://postgres:postgres@localhost:5432/signa');
const B = 'http://localhost:3000', S = __dirname + '/../shots/';
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const localDay = (tz, d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: tz });
const shown = (d, tz) => d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: tz });
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
async function login(ctx, code, user, pw = 'Welcome123') { const p = ctx.pages()[0] || await ctx.newPage(); await ctx.clearCookies(); await p.goto(B + '/login'); if (await p.locator('#change-property').count()) await p.click('#change-property');
  await p.fill('#property', code); await p.fill('#username', user); await p.fill('#password', pw); await p.click('button[type=submit]'); await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 5000 }).catch(() => {}); return p; }
(async () => {
  await sql`delete from rate_limits`; await sql`delete from properties where property_code = 'NYC01'`;
  await sql`update properties set time_zone = 'Asia/Colombo', subscription_ends = signa_today(id) + 200 where property_code = 'HTL01'`;
  const b = await chromium.launch();
  const sa = await b.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 }); await sa.newPage(); const s = await login(sa, 'PLATFORM', 'superadmin', 'superadmin1');
  // create a hotel in New York time
  await s.goto(B + '/platform/new'); await s.fill('#name', 'Hudson Suites'); await s.fill('#code', 'NYC01'); await s.selectOption('#tz', 'America/New_York');
  await s.fill('#an', 'Alex Morgan'); await s.fill('#au', 'alex');
  await s.locator('form section').first().screenshot({ path: S + 'new-hotel-tz.png' });
  await s.click('button:has-text("Create hotel")'); await s.waitForSelector('[data-testid=temp-password]');
  const [ny] = await sql`select time_zone, signa_today(id)::text as today from properties where property_code = 'NYC01'`;
  ok(ny.time_zone === 'America/New_York', 'new hotel saved with its time zone');
  ok(ny.today === localDay('America/New_York'), `"today" for NYC01 is New York's date (${ny.today})`);
  await s.goto(B + '/platform'); const row = await s.locator('tr:has-text("Hudson Suites")').innerText(); ok(row.includes('New York'), 'Hotels list shows the zone and local time');
  await s.screenshot({ path: S + 'platform-list-tz.png' });
  // dates on a request page follow the hotel's zone
  const [sub] = await sql`select s.id, s.created_at from submissions s join properties p on p.id = s.property_id where p.property_code = 'HTL01' order by s.created_at desc limit 1`;
  const h = await b.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 }); await h.newPage(); let hp = await login(h, 'HTL01', 'admin');
  await hp.goto(B + '/requests/' + sub.id); let body = await hp.locator('body').innerText();
  ok(body.includes(shown(sub.created_at, 'Asia/Colombo')), 'request shows Colombo time: ' + shown(sub.created_at, 'Asia/Colombo'));
  await s.click('button[aria-label="Edit Demo Hotel One"]'); await s.selectOption('#htz', 'America/New_York'); await s.click('button:has-text("Save details")'); await s.waitForSelector('text=Saved.');
  hp = await login(h, 'HTL01', 'admin'); await hp.goto(B + '/requests/' + sub.id); body = await hp.locator('body').innerText();
  ok(body.includes(shown(sub.created_at, 'America/New_York')), 'after switching zone it shows New York time: ' + shown(sub.created_at, 'America/New_York'));
  await hp.goto(B + '/settings'); await hp.waitForSelector('text=Time zone'); ok((await hp.locator('body').innerText()).includes('America/New York'), 'hotel Settings shows its time zone');
  await hp.locator('dt:has-text("Time zone")').locator('..').screenshot({ path: S + 'settings-tz.png' });
  await sql`update properties set time_zone = 'Asia/Colombo' where property_code = 'HTL01'`;
  // subscription end follows the hotel's calendar: last day = yesterday in Kiritimati (UTC+14)
  const kt = localDay('Pacific/Kiritimati'), ends = addDays(kt, -1);
  await sql`update properties set time_zone = 'Pacific/Kiritimati', subscription_ends = ${ends}::date where property_code = 'HTL02'`;
  hp = await login(h, 'HTL02', 'admin'); ok(hp.url().includes('/login') && (await hp.locator('form').innerText()).includes('subscription ended'), `ends ${ends}: expired in Kiritimati (today ${kt})`);
  await sql`update properties set time_zone = 'Pacific/Pago_Pago' where property_code = 'HTL02'`;
  hp = await login(h, 'HTL02', 'admin'); ok(!hp.url().includes('/login'), `same end date, Pago Pago (today ${localDay('Pacific/Pago_Pago')}): still open`);
  await sql`update properties set time_zone = 'Asia/Colombo', subscription_ends = signa_today(id) + 12 where property_code = 'HTL02'`;
  await sql`delete from properties where property_code = 'NYC01'`;
  await b.close(); await sql.end();
})().catch((e) => { console.error(e); process.exit(1); });
