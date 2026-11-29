// E-sign: admin sends a PDF contract and a typed letter; staff sign / decline; signed PDF, verification, permissions.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const { PDFDocument } = require('/home/user/velkomo-signa/node_modules/pdf-lib');
const pg = require('/home/user/velkomo-signa/node_modules/postgres'); const sql = (pg.default || pg)('postgres://postgres:postgres@localhost:5432/signa');
const B = 'http://localhost:3000', S = __dirname + '/../shots/es-', SM = __dirname + '/../samples/';
const res = []; const ok = (c, m) => { res.push(!!c); console.log((c ? 'PASS ' : 'FAIL ') + m); };
const HTL = sql`(select id from properties where property_code = 'HTL01')`;
async function login(ctx, user) { const p = ctx.pages()[0] || await ctx.newPage(); await ctx.clearCookies(); await p.goto(B + '/login'); if (await p.locator('#change-property').count()) await p.click('#change-property');
  await p.fill('#property', 'HTL01'); await p.fill('#username', user); await p.fill('#password', 'Welcome123'); await p.click('button[type=submit]');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 8000 }); await p.waitForLoadState('networkidle');
  if (p.url().includes('/privacy/accept')) { await p.click('button:has-text("I agree")'); await p.waitForURL((u) => !u.pathname.startsWith('/privacy')); }
  return p; }
async function draw(p) { const c = p.locator('#sign canvas'); await c.scrollIntoViewIfNeeded(); const bx = await c.boundingBox();
  await p.mouse.move(bx.x + 20, bx.y + bx.height * 0.6); await p.mouse.down(); for (let i = 0; i < 14; i++) await p.mouse.move(bx.x + 20 + i * 16, bx.y + bx.height * 0.6 - Math.sin(i * 0.9) * 22, { steps: 2 }); await p.mouse.up(); }
(async () => {
  await sql`delete from rate_limits`; await sql`delete from sign_documents where property_id = ${HTL}`;
  await sql`update users set must_change_password = false, privacy_accepted_at = coalesce(privacy_accepted_at, now()) where property_id = ${HTL}`;
  const b = await chromium.launch(); const errs = [];
  const mk = async (o = { viewport: { width: 1360, height: 950 }, deviceScaleFactor: 2 }) => { const c = await b.newContext(o); const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); return c; };

  // 1. admin sends a PDF contract to John and Nimali
  const a = await mk(); const ap = await login(a, 'admin');
  ok(await ap.locator('a[href="/documents"]').count() === 1, 'admin menu has "Send for signing"');
  await ap.goto(B + '/documents/new');
  await ap.setInputFiles('input[type=file]', SM + 'employment-contract.pdf'); await ap.waitForSelector('text=employment-contract.pdf');
  await ap.fill('#dt', 'Employment contract 2027'); await ap.selectOption('#dk', 'contract');
  for (const n of ['John', 'Nimali']) { const pk = ap.locator('input[aria-label="Add people or groups…"]'); await pk.click(); await pk.fill(n); await ap.locator('button:has-text("' + n + '")').first().click(); await ap.keyboard.press('Escape'); }
  await ap.fill('#dm', 'Please read and sign by Friday. Contact HR with any questions.'); await ap.fill('#dd', '2026-12-15');
  await ap.screenshot({ path: S + 'send.png', fullPage: true });
  await ap.click('button:has-text("Send for signature")'); await ap.waitForURL(/\/documents\/[0-9a-f-]+\?sent=2/);
  const docId = ap.url().match(/documents\/([0-9a-f-]+)/)[1];
  const reqs = await sql`select r.id, u.username, r.status from sign_requests r join users u on u.id = r.user_id where r.document_id = ${docId} order by u.username`;
  ok(reqs.length === 2 && reqs.every((r) => r.status === 'pending'), 'contract sent to 2 people');
  const [mail] = await sql`select count(*)::int n from email_log where subject like '%Employment contract 2027%' and created_at > now() - interval '2 minutes'`; ok(mail.n >= 1, `e-mails sent (${mail.n})`);

  // 2. John sees it and signs
  const j = await mk(); let jp = await login(j, 'john');
  ok(await jp.locator('text=Please sign: Employment contract 2027').count() === 1, 'dashboard prompts John to sign');
  await jp.screenshot({ path: S + 'dashboard.png' });
  await jp.click('text=Please sign: Employment contract 2027'); await jp.waitForSelector('#sign'); await jp.waitForSelector('canvas'); await jp.waitForTimeout(1200);
  const jr = reqs.find((r) => r.username === 'john');
  const [v] = await sql`select viewed_at from sign_requests where id = ${jr.id}`; ok(!!v.viewed_at, 'opening the document is recorded');
  ok(await jp.locator('button:has-text("Sign and submit")').isDisabled(), 'cannot sign before drawing + agreeing');
  await jp.fill('#sn', 'John Anthony Silva'); await draw(jp); await jp.check('input[aria-label="I agree to sign electronically"]');
  await jp.screenshot({ path: S + 'sign.png', fullPage: true });
  await jp.click('button:has-text("Sign and submit")'); await jp.waitForSelector('text=Signed by John Anthony Silva', { timeout: 15000 });
  await jp.screenshot({ path: S + 'signed.png' });
  const [sr] = await sql`select status, signed_file_id, verify_code, ip_prefix, signed_hash from sign_requests where id = ${jr.id}`;
  ok(sr.status === 'signed' && sr.signed_file_id && sr.verify_code, `John signed — code ${sr.verify_code}`);
  const dl = await jp.request.get(B + `/api/files/${sr.signed_file_id}?download=1`); const buf = await dl.body();
  fs.writeFileSync(__dirname + '/../shots/signed-contract.pdf', buf);
  const pdf = await PDFDocument.load(buf); ok(dl.ok() && pdf.getPageCount() === 3, `signed PDF: original 2 pages + certificate (${pdf.getPageCount()} pages)`);
  const [nn] = await sql`select count(*)::int n from notifications n join users u on u.id = n.user_id where u.username = 'admin' and u.property_id = ${HTL} and n.title like 'John Silva signed%'`;
  ok(nn.n >= 1, 'admin notified that John signed');

  // 3. verification page
  const anon = await mk(); const vp = anon.pages()[0]; await vp.goto(B + '/d/' + sr.verify_code); const vt = await vp.locator('body').innerText();
  ok(vt.includes('Genuine signature') && vt.includes('John Anthony Silva') && !vt.includes('185,000'), 'QR check page confirms the signature without showing the document');
  await vp.screenshot({ path: S + 'verify.png' });

  // 4. Nimali declines
  const n = await mk(); const np = await login(n, 'nimali'); const nr = reqs.find((r) => r.username === 'nimali');
  await np.goto(B + '/my-documents/' + nr.id); await np.waitForSelector('#sign');
  await np.click('text=I don\'t want to sign'); await np.fill('#dr', 'The start date is wrong — it should be 1 February.'); await np.click('button:has-text("Decline to sign")');
  await np.waitForSelector('text=You declined to sign'); const [nd] = await sql`select status, decline_reason from sign_requests where id = ${nr.id}`;
  ok(nd.status === 'declined' && nd.decline_reason.includes('February'), 'Nimali declined with a reason');

  // 5. permissions
  jp = await login(j, 'john');
  await jp.goto(B + '/documents'); ok(!jp.url().endsWith('/documents'), 'staff cannot open "Send for signing"');
  await jp.goto(B + '/my-documents/' + nr.id); ok((await jp.locator('body').innerText()).match(/not found|404/i), 'John cannot open Nimali\'s document');
  const [d0] = await sql`select file_id from sign_documents where id = ${docId}`;
  const sup = await mk(); const supp = await login(sup, 'supervisor');
  const leak = await supp.request.get(B + `/api/files/${sr.signed_file_id}`); ok(leak.status() >= 400, `someone else can't download John's signed copy (${leak.status()})`);
  const leak2 = await supp.request.get(B + `/api/files/${d0.file_id}`); ok(leak2.status() >= 400, `people not sent the document can't open it (${leak2.status()})`);

  // 6. admin view, typed letter to the supervisor
  await ap.goto(B + '/documents/' + docId); const at = await ap.locator('main').innerText();
  ok(at.includes('1 of 2 signed') && at.includes('February'), 'admin sees 1 of 2 signed and the decline reason');
  await ap.screenshot({ path: S + 'admin.png', fullPage: true });
  await ap.goto(B + '/documents/new'); await ap.click('button[role=tab]:has-text("Write a letter")');
  await ap.fill('#dt', 'Letter of appointment — Supervisor'); await ap.selectOption('#dk', 'employment_letter');
  await ap.fill('#db', 'Dear Sam,\n\nWe are pleased to confirm your appointment as Front Office Supervisor from 1 January 2027.\n\nYour monthly salary will be LKR 120,000.\n\nPlease sign below to accept.\n\nHuman Resources');
  const pk = ap.locator('input[aria-label="Add people or groups…"]'); await pk.click(); await pk.fill('Sam'); await ap.locator('button:has-text("Sam Fernando")').first().click(); await ap.keyboard.press('Escape');
  await ap.click('button:has-text("Send for signature")'); await ap.waitForURL(/sent=1/);
  const [lr] = await sql`select r.id from sign_requests r join sign_documents d on d.id = r.document_id where d.title like 'Letter of appointment%'`;
  await supp.goto(B + '/my-documents/' + lr.id); await supp.waitForSelector('#sign'); await supp.waitForSelector('canvas'); await draw(supp);
  await supp.check('input[aria-label="I agree to sign electronically"]'); await supp.click('button:has-text("Sign and submit")'); await supp.waitForSelector('text=Signed by', { timeout: 15000 });
  const [ls] = await sql`select status from sign_requests where id = ${lr.id}`; ok(ls.status === 'signed', 'typed letter signed by the supervisor');

  // 7. remind / withdraw
  await sql`update sign_requests set status = 'pending', decline_reason = null where id = ${nr.id}`;
  await ap.goto(B + '/documents/' + docId); await ap.click('button:has-text("Remind 1")'); await ap.waitForSelector('text=Reminder sent to 1');
  ok(true, 'reminder sent to the one still waiting');
  ap.once('dialog', (d) => d.accept()); await ap.click('button:has-text("Withdraw")'); await ap.waitForSelector('text=Withdrawn on');
  const [w] = await sql`select status from sign_requests where id = ${nr.id}`; const [w2] = await sql`select status from sign_requests where id = ${jr.id}`;
  ok(w.status === 'cancelled' && w2.status === 'signed', 'withdrawing cancels unsigned copies and keeps the signed one');

  // 8. phone
  const ph = await mk({ ...devices['iPhone 13'] }); await sql`update sign_requests set status = 'pending' where id = ${nr.id}`; await sql`update sign_documents set cancelled_at = null where id = ${docId}`;
  const pp = await login(ph, 'nimali'); await pp.goto(B + '/my-documents/' + nr.id); await pp.waitForSelector('canvas'); await pp.waitForTimeout(1500);
  ok(await pp.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, 'signing page fits a phone');
  await pp.screenshot({ path: S + 'phone.png', fullPage: false }); await pp.locator('#sign').scrollIntoViewIfNeeded(); await pp.screenshot({ path: S + 'phone-sign.png' });

  console.log('page errors:', errs.length ? errs : 'none'); console.log(`${res.filter(Boolean).length}/${res.length} passed`);
  await b.close(); await sql.end();
})().catch((e) => { console.error('STOPPED', e.message); console.log(`${res.filter(Boolean).length}/${res.length} passed before stop`); process.exit(1); });
