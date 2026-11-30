// Real app screenshots for the client proposal (neutral demo company "Northwind Trading").
const { chromium, devices } = require('playwright');
const pg = require('/home/user/velkomo-signa/node_modules/postgres'); const sql = (pg.default || pg)('postgres://postgres:postgres@localhost:5432/signa');
const B = 'http://localhost:3000', O = __dirname + '/../brochure/raw/', SM = __dirname + '/../samples/';
require('fs').mkdirSync(O, { recursive: true });
const P = sql`(select id from properties where property_code = 'NWT01')`;
async function login(ctx, user) { const p = ctx.pages()[0] || await ctx.newPage(); await ctx.clearCookies(); await p.goto(B + '/login'); if (await p.locator('#change-property').count()) await p.click('#change-property');
  await p.fill('#property', 'NWT01'); await p.fill('#username', user); await p.fill('#password', 'Welcome123'); await p.click('button[type=submit]');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 10000 }); await p.waitForLoadState('networkidle'); return p; }
const shot = async (p, name, opts = {}) => { await p.waitForTimeout(400); await p.screenshot({ path: O + name + '.png', ...opts }); console.log('shot', name); };
(async () => {
  const b = await chromium.launch();
  const desk = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }); const a = await login(desk, 'admin');
  const [leave] = await sql`select id, short_code from forms where property_id = ${P} and title = 'Leave Request'`;
  const [done] = await sql`select id, verify_code from submissions where property_id = ${P} and ref_no = 'REQ-2026-0014'`;
  const [john] = await sql`select id from users where property_id = ${P} and username = 'john'`;

  await a.goto(B + '/'); await shot(a, 'dashboard');
  await a.goto(B + '/forms'); await shot(a, 'forms');
  await a.goto(B + '/forms/studio'); await a.setInputFiles('input[type=file]', SM + 'maintenance-request.pdf'); await a.waitForSelector('text=Designed from:', { timeout: 30000 }); await shot(a, 'studio');
  await a.goto(B + `/forms/${leave.id}/edit`); await a.waitForLoadState('networkidle'); await shot(a, 'builder');
  await a.click('button.tab:has-text("Approvals")').catch(() => {}); await shot(a, 'builder-approvals');
  await a.goto(B + `/forms/${leave.id}/edit?share=1`); await a.waitForSelector('text=Online link'); await shot(a, 'share');
  await a.keyboard.press('Escape');
  await a.goto(B + '/approvals'); const boxes = a.locator('input[aria-label^="Select REQ"]'); for (let i = 0; i < 3 && i < await boxes.count(); i++) await boxes.nth(i).check(); await shot(a, 'approvals-bulk');
  await a.goto(B + `/submissions/${done.id}`); await shot(a, 'request-detail', { fullPage: true });
  await a.goto(B + `/print/${done.id}`); await a.waitForLoadState('networkidle'); await shot(a, 'printout', { fullPage: true });
  await a.goto(B + '/submissions'); await shot(a, 'submissions');
  await a.goto(B + `/users/${john.id}`); await a.locator('#permissions').scrollIntoViewIfNeeded(); await shot(a, 'user-permissions');
  const [tpl] = await sql`select id from doc_templates where property_id = ${P} and archived_at is null order by updated_at desc limit 1`;
  await a.goto(B + `/documents/templates/${tpl.id}`); await a.waitForSelector('#tb'); await shot(a, 'template-editor');
  await a.goto(B + `/documents/send/${tpl.id}`);
  for (const n of ['John Silva', 'Nimali Jayasinghe']) { const pk = a.locator('input[aria-label="Add people…"]'); await pk.click(); await pk.fill(n); await a.locator(`button:has-text("${n}")`).first().click(); await a.keyboard.press('Escape'); }
  const f = (w, k, v) => a.fill(`input[aria-label="${k} for ${w}"]`, v).catch(() => {});
  await f('John Silva', 'Position', 'Finance Executive'); await f('Nimali Jayasinghe', 'Position', 'Sous Chef'); await f('John Silva', 'Salary', 'LKR 185,000'); await f('Nimali Jayasinghe', 'Salary', 'LKR 140,000');
  await f('John Silva', 'Start date', '1 January 2027'); await f('Nimali Jayasinghe', 'Start date', '1 January 2027'); await f('John Silva', 'Probation period', 'six months'); await f('Nimali Jayasinghe', 'Probation period', 'six months');
  await shot(a, 'template-send');
  const [doc] = await sql`select id from sign_documents where property_id = ${P} and title = 'Employment contract 2027'`;
  if (doc) { await a.goto(B + `/documents/${doc.id}`); await shot(a, 'documents-tracking'); }
  await a.goto(B + '/settings'); await a.locator('#privacy').scrollIntoViewIfNeeded(); await a.locator('#privacy').screenshot({ path: O + 'privacy.png' });
  await a.locator('#two-factor').screenshot({ path: O + 'two-factor.png' }); await a.locator('#your-data').screenshot({ path: O + 'your-data.png' });

  // phones
  const ph = await b.newContext({ ...devices['iPhone 13'] });
  const j = await login(ph, 'john'); await j.goto(B + '/f/' + leave.short_code); await j.waitForLoadState('networkidle');
  await j.selectOption('select', { index: 1 }).catch(() => {}); await j.locator('input[type=date]').nth(0).fill('2027-01-10').catch(() => {}); await j.locator('input[type=date]').nth(1).fill('2027-01-12').catch(() => {});
  await j.fill('input[type=number]', '3').catch(() => {}); await j.locator('textarea').first().fill('Family wedding in Kandy').catch(() => {});
  await shot(j, 'phone-form');
  const [nr] = await sql`select r.id from sign_requests r join users u on u.id = r.user_id where u.username = 'nimali' and r.property_id = ${P} and r.status = 'pending' limit 1`;
  if (nr) { const n = await login(ph, 'nimali'); await n.goto(B + '/my-documents/' + nr.id); await n.waitForSelector('canvas'); await n.waitForTimeout(1500); await shot(n, 'phone-document');
    await n.locator('#sign').scrollIntoViewIfNeeded(); await shot(n, 'phone-sign'); }
  const ad = await login(ph, 'admin'); await ad.goto(B + '/approvals'); await shot(ad, 'phone-approvals');
  const an = await (await b.newContext({ ...devices['iPhone 13'] })).newPage(); await an.goto(B + '/v/' + done.verify_code); await shot(an, 'phone-verify');
  await b.close(); await sql.end();
})().catch((e) => { console.error('STOPPED', e.message); process.exit(1); });
