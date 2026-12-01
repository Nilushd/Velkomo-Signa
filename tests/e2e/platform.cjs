const { chromium, devices } = require('playwright');
const pg = require('/home/user/velkomo-signa/node_modules/postgres'); const sql = (pg.default || pg)('postgres://postgres:postgres@localhost:5432/signa');
const B = 'http://localhost:3000', S = __dirname + '/../shots/';
async function saved(p, click) { const loc = p.locator('[role=dialog] >> text=/Subscription (now ends|has no end)/'); const before = (await loc.count()) ? await loc.first().innerText() : '';
  await click(); await p.waitForFunction((b) => { const el = [...document.querySelectorAll('[role=dialog] *')].find((e) => /^Subscription (now ends|has no end)/.test(e.textContent || '') && e.children.length === 0); return el && el.textContent !== b; }, before); await p.waitForLoadState('networkidle'); }
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const iso = (days) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };
async function login(ctx, code, user, pw) {
  await ctx.clearCookies(); const p = ctx.pages()[0] || await ctx.newPage();
  await p.goto(B + '/login'); if (await p.locator('#change-property').count()) await p.click('#change-property');
  await p.fill('#property', code); await p.fill('#username', user); await p.fill('#password', pw); await p.click('button[type=submit]');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 4000 }).catch(() => {}); await p.waitForLoadState('networkidle');
  if (p.url().includes('/privacy/accept')) { await p.click('button:has-text("I agree")'); await p.waitForURL((u) => !u.pathname.startsWith('/privacy')); }
  return p;
}
async function loginError(p) { return (await p.locator('form').innerText()).split('\n')[0]; }
(async () => {
  await sql`delete from properties where property_code in ('LVR01')`; await sql`delete from rate_limits`;
  await sql`update properties set subscription_ends = current_date + 200 where property_code = 'HTL01'`;
  await sql`update properties set subscription_ends = current_date + 12 where property_code = 'HTL02'`;
  const b = await chromium.launch();
  const sa = await b.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 2 }); await sa.newPage();
  await sql`delete from platform_admins where username = 'ops2'`;
  let s = await login(sa, 'VELKOMO', 'superadmin', 'Welcome123'); ok(s.url().includes('/login'), 'old VELKOMO code no longer works');
  s = await login(sa, 'platform', 'superadmin', 'superadmin1'); ok(new URL(s.url()).pathname === '/platform', 'property code PLATFORM opens the Platform console');
  await s.goto(B + '/'); ok(s.url().includes('/login'), 'Platform session does not open the hotel app');
  await s.goto(B + '/platform'); await s.goto(B + '/login'); await s.screenshot({ path: S + 'login-platform-saved.png' });
  await s.goto(B + '/platform');
  // create hotel
  await s.click('text=New hotel'); await s.waitForURL('**/platform/new');
  await s.fill('#name', 'Lagoon View Resort'); await s.fill('#code', 'lvr01'); await s.click('button:has-text("1 year")');
  await s.fill('#notes', 'Contact: Front office manager. Plan: annual.'); await s.fill('#an', 'Priya Silva'); await s.fill('#au', 'priya'); await s.fill('#ae', 'priya@example.com');
  await s.screenshot({ path: S + 'platform-new.png', fullPage: true });
  await s.click('button:has-text("Create hotel")'); await s.waitForSelector('[data-testid=temp-password]');
  let pw = await s.locator('[data-testid=temp-password]').innerText(); ok(/^[A-Z][a-z]{4}-\d{4}$/.test(pw), 'generated temp password ' + pw);
  await s.screenshot({ path: S + 'platform-created.png' });
  // new admin signs in → must change password
  const h = await b.newContext({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 2 }); await h.newPage();
  let hp = await login(h, 'LVR01', 'priya', pw); ok(hp.url().includes('/change-password'), 'new admin must change password');
  const hu = await b.newContext(); await hu.newPage(); const hx = await login(hu, 'HTL01', 'admin', 'Welcome123'); await hx.goto(B + '/platform'); ok(!new URL(hx.url()).pathname.startsWith('/platform'), 'hotel admin cannot open the Platform (sent to ' + new URL(hx.url()).pathname + ')');
  const hcode = await b.newContext(); await hcode.newPage(); const hc = await login(hcode, 'PLATFORM', 'admin', 'Welcome123'); ok(hc.url().includes('/login'), 'hotel username does not work with PLATFORM');
  // platform list
  await s.goto(B + '/platform'); await s.waitForLoadState('networkidle'); await s.screenshot({ path: S + 'platform-list.png', fullPage: true });
  ok(await s.locator('tr:has-text("Lagoon View Resort")').count() === 1, 'hotel listed');
  // Edit drawer
  await s.click('button[aria-label="Edit Lagoon View Resort"]'); await s.waitForSelector('[role=dialog]');
  await s.screenshot({ path: S + 'platform-edit.png' });
  // expire: set yesterday
  await s.fill('#ends', iso(-1)); await s.click('[role=dialog] button:has-text("Save date")'); await s.waitForSelector('text=Subscription now ends');
  await s.waitForSelector('[role=dialog] >> text=Expired on'); await s.screenshot({ path: S + 'platform-expired.png' });
  hp = await login(h, 'LVR01', 'priya', pw); ok(hp.url().includes('/login') && /subscription ended/.test(await loginError(hp)), 'expired hotel cannot sign in: ' + await loginError(hp));
  await hp.screenshot({ path: S + 'login-subscription-ended.png' });
  hp = await login(h, 'LVR01', 'priya', 'WrongPass1'); ok(!/subscription/.test(await loginError(hp)), 'wrong password shows only the generic error');
  // extend +1 month
  await saved(s, () => s.click('[role=dialog] button:has-text("+ 1 month")'));
  const [r1] = await sql`select subscription_ends - current_date as d from properties where property_code='LVR01'`; ok(r1.d >= 27 && r1.d <= 31, 'extended from today by a month (' + r1.d + ' days)');
  // 10 days left → admin banner
  await s.fill('#ends', iso(10)); await saved(s, () => s.click('[role=dialog] button:has-text("Save date")'));
  hp = await login(h, 'LVR01', 'priya', pw); ok(hp.url().includes('/change-password'), 'can sign in again');
  await hp.fill('input[name=current]', pw); await hp.fill('input[name=password]', 'Lagoon2026!'); await hp.fill('input[name=confirm]', 'Lagoon2026!'); await hp.click('button[type=submit]'); await hp.waitForURL((u) => !u.pathname.includes('change-password'), { timeout: 10000 });
  await hp.goto(B + '/'); if (hp.url().includes('/privacy/accept')) { await hp.click('button:has-text("I agree")'); await hp.waitForURL((u) => !u.pathname.startsWith('/privacy')); }
  await hp.waitForTimeout(800); if (!(await hp.locator('text=subscription ends in 10 days').count())) console.log('DEBUG', hp.url(), (await hp.locator('body').innerText()).slice(0, 300).replace(/\n/g, ' '));
  ok(await hp.locator('text=subscription ends in 10 days').count() > 0, 'hotel admin sees renewal reminder'); await hp.screenshot({ path: S + 'admin-renewal-banner.png' });
  // reset password
  await s.click('[role=dialog] button:has-text("Reset password")'); await s.click('[role=dialog] button.btn-primary:has-text("Reset password")'); await s.waitForSelector('[data-testid=temp-password]');
  const pw2 = await s.locator('[data-testid=temp-password]').innerText(); await s.screenshot({ path: S + 'platform-reset.png' });
  await hp.reload(); ok(hp.url().includes('/login'), 'reset signs the admin out');
  hp = await login(h, 'LVR01', 'priya', 'Lagoon2026!'); ok(hp.url().includes('/login'), 'old password no longer works');
  hp = await login(h, 'LVR01', 'priya', pw2); ok(hp.url().includes('/change-password'), 'new temp password works, must change');
  // add second admin
  await s.click('[role=dialog] button:has-text("Add admin")'); await s.fill('#na-name', 'Kasun Perera'); await s.fill('#na-user', 'kasun'); await s.click('[role=dialog] button:has-text("Create admin")');
  await s.waitForSelector('[role=dialog] >> text=kasun'); const [ka] = await sql`select is_admin, must_change_password from users where username='kasun'`; ok(ka?.is_admin && ka.must_change_password, 'second admin created');
  // suspend / resume
  s.once('dialog', (d) => d.accept()); await s.click('[role=dialog] button:has-text("Suspend now")'); await s.waitForSelector('[role=dialog] >> text=Resume hotel');
  hp = await login(h, 'LVR01', 'priya', pw2); ok(/suspended/.test(await loginError(hp)), 'suspended hotel blocked');
  await s.click('[role=dialog] button:has-text("Resume hotel")'); await s.waitForSelector('[role=dialog] >> text=Suspend now');
  // phone view of list
  // delete
  await s.click('[role=dialog] button:has-text("Delete hotel…")'); await s.fill('#confirm-code', 'LVR01'); await s.screenshot({ path: S + 'platform-delete.png' });
  await s.click('button:has-text("Delete permanently")'); await s.waitForSelector('text=were deleted');
  const left = await sql`select 1 from properties where property_code='LVR01'`; const u2 = await sql`select 1 from users where username in ('priya','kasun')`;
  ok(left.length === 0 && u2.length === 0, 'hotel and its users deleted');
  await s.screenshot({ path: S + 'platform-after-delete.png', fullPage: true });
  // Super Admins page: add one, they sign in and choose a password
  await s.goto(B + '/platform/admins'); await s.click('text=Add Super Admin'); await s.fill('#pa-name', 'Operations Two'); await s.fill('#pa-user', 'ops2'); await s.click('form button:has-text("Add Super Admin")');
  await s.waitForSelector('[data-testid=temp-password]'); const opw = await s.locator('[data-testid=temp-password]').innerText(); await s.screenshot({ path: S + 'platform-admins.png' });
  const o = await b.newContext({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 2 }); await o.newPage(); let op = await login(o, 'PLATFORM', 'ops2', opw);
  ok(op.url().includes('/platform/change-password'), 'new Super Admin must choose a password'); await op.screenshot({ path: S + 'platform-first-password.png' });
  await op.fill('#current', opw); await op.fill('#password', 'Platform2026'); await op.fill('#confirm', 'Platform2026'); await op.click('button[type=submit]'); await op.waitForURL('**/platform'); ok(true, 'then lands on Hotels');
  await s.goto(B + '/platform/account'); await s.screenshot({ path: S + 'platform-account.png' });
  const k = await b.newContext({ ...devices['iPhone 13'] }); await k.addCookies(await sa.cookies()); const kp = await k.newPage(); await kp.goto(B + '/platform'); await kp.screenshot({ path: S + 'platform-phone.png' });
  await b.close(); await sql.end();
})().catch(async (e) => { console.error(e); process.exit(1); });
