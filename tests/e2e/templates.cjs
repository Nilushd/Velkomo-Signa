// Document templates with blanks: create, send personalised copies, each person signs their own version.
const { chromium } = require('playwright');
const fs = require('fs');
const pg = require('/home/user/velkomo-signa/node_modules/postgres'); const sql = (pg.default || pg)('postgres://postgres:postgres@localhost:5432/signa');
const B = 'http://localhost:3000', S = __dirname + '/../shots/tp-';
const res = []; const ok = (c, m) => { res.push(!!c); console.log((c ? 'PASS ' : 'FAIL ') + m); };
const HTL = sql`(select id from properties where property_code = 'HTL01')`;
async function login(ctx, user) { const p = ctx.pages()[0] || await ctx.newPage(); await ctx.clearCookies(); await p.goto(B + '/login'); if (await p.locator('#change-property').count()) await p.click('#change-property');
  await p.fill('#property', 'HTL01'); await p.fill('#username', user); await p.fill('#password', 'Welcome123'); await p.click('button[type=submit]');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 8000 }); await p.waitForLoadState('networkidle');
  if (p.url().includes('/privacy/accept')) { await p.click('button:has-text("I agree")'); await p.waitForURL((u) => !u.pathname.startsWith('/privacy')); }
  return p; }
async function pick(p, name) { const pk = p.locator('input[aria-label="Add people…"]'); await pk.click(); await pk.fill(name); await p.locator(`button:has-text("${name}")`).first().click(); await p.keyboard.press('Escape'); }
(async () => {
  await sql`delete from rate_limits`; await sql`delete from sign_documents where property_id = ${HTL}`; await sql`delete from doc_templates where property_id = ${HTL}`;
  const b = await chromium.launch(); const errs = [];
  const mk = async () => { const c = await b.newContext({ viewport: { width: 1400, height: 950 }, deviceScaleFactor: 2 }); const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); return c; };
  const a = await mk(); const ap = await login(a, 'admin');
  await ap.goto(B + '/documents'); await ap.click('text=Templates'); await ap.click('text=New template'); await ap.waitForSelector('#tb');
  ok((await ap.inputValue('#tb')).includes('{{Position}}'), 'new template starts from a ready letter of appointment');
  await ap.fill('#tt', 'Letter of appointment 2027');
  await ap.screenshot({ path: S + 'editor.png', fullPage: true });
  await ap.click('button:has-text("Save & send")'); await ap.waitForURL(/documents\/send\//);
  const [t] = await sql`select id, body from doc_templates where property_id = ${HTL}`; ok(!!t, 'template saved');
  for (const n of ['John Silva', 'Nimali Jayasinghe']) await pick(ap, n);
  const blanks = (await ap.locator('thead th').allTextContents()).map((x) => x.toLowerCase()); ok(blanks.some((x) => x.startsWith('position')) && blanks.some((x) => x.startsWith('salary')) && !blanks.some((x) => x.startsWith('name')), 'table asks only for the blanks you type (Position, Start date, Salary…), not Name');
  ok(await ap.locator('button:has-text("Send 2 personalised copies")').isDisabled(), 'cannot send while blanks are empty');
  const fill = async (who, b, v) => ap.fill(`input[aria-label="${b} for ${who}"]`, v);
  await fill('John Silva', 'Position', 'Finance Executive'); await fill('Nimali Jayasinghe', 'Position', 'Sous Chef');
  await fill('John Silva', 'Salary', 'LKR 185,000'); await fill('Nimali Jayasinghe', 'Salary', 'LKR 140,000');
  await fill('John Silva', 'Start date', '1 January 2027'); await ap.locator('th:has-text("Start date") button:has-text("same for all")').click();
  await fill('John Silva', 'Probation period', 'six months'); await ap.locator('th:has-text("Probation period") button:has-text("same for all")').click();
  ok(await ap.inputValue('input[aria-label="Start date for Nimali Jayasinghe"]') === '1 January 2027', '"same for all" copies a value down the column');
  await ap.screenshot({ path: S + 'send.png', fullPage: true });
  await ap.click('button[aria-label="Preview for Nimali Jayasinghe"]'); const pv = await ap.locator('[role=dialog]').innerText();
  ok(pv.includes('Dear Nimali Jayasinghe') && pv.includes('Sous Chef') && pv.includes('LKR 140,000') && !pv.includes('{{'), 'preview shows Nimali\'s personalised letter');
  await ap.screenshot({ path: S + 'preview.png' }); await ap.click('[role=dialog] button[aria-label="Close"]');
  await ap.click('button:has-text("Send 2 personalised copies")'); await ap.waitForURL(/sent=2/);
  const reqs = await sql`select r.id, u.username, r.file_id, r.original_hash, r.fields from sign_requests r join users u on u.id = r.user_id join sign_documents d on d.id = r.document_id where d.template_id = ${t.id} order by u.username`;
  ok(reqs.length === 2 && reqs[0].file_id !== reqs[1].file_id && reqs[0].original_hash !== reqs[1].original_hash, 'each person has their own copy and fingerprint');
  await ap.screenshot({ path: S + 'admin.png', fullPage: true });
  // John opens his copy and signs; it shows his details only
  const j = await mk(); const jp = await login(j, 'john'); const jr = reqs.find((r) => r.username === 'john'); const nr = reqs.find((r) => r.username === 'nimali');
  const mine = await jp.request.get(B + `/api/files/${jr.file_id}`); ok(mine.ok(), 'John can open his copy');
  const theirs = await jp.request.get(B + `/api/files/${nr.file_id}`); ok(theirs.status() >= 400, `John cannot open Nimali's copy (${theirs.status()})`);
  await jp.goto(B + '/my-documents/' + jr.id); await jp.waitForSelector('#sign'); await jp.waitForSelector('canvas'); await jp.waitForTimeout(1500);
  await jp.screenshot({ path: S + 'john.png', fullPage: true });
  const c = jp.locator('#sign canvas'); await c.scrollIntoViewIfNeeded(); const bx = await c.boundingBox(); await jp.mouse.move(bx.x + 20, bx.y + 60); await jp.mouse.down(); for (let i = 0; i < 12; i++) await jp.mouse.move(bx.x + 20 + i * 18, bx.y + 60 - Math.sin(i) * 20, { steps: 2 }); await jp.mouse.up();
  await jp.check('input[aria-label="I agree to sign electronically"]'); await jp.click('button:has-text("Sign and submit")'); await jp.waitForSelector('text=Signed by', { timeout: 15000 });
  const [js] = await sql`select status, signed_file_id from sign_requests where id = ${jr.id}`; ok(js.status === 'signed', 'John signed his personalised letter');
  const pdf = await jp.request.get(B + `/api/files/${js.signed_file_id}?download=1`); fs.writeFileSync(__dirname + '/../shots/signed-appointment.pdf', await pdf.body()); ok(pdf.ok(), 'signed copy downloads');
  console.log('page errors:', errs.length ? errs : 'none'); console.log(`${res.filter(Boolean).length}/${res.length} passed`);
  await b.close(); await sql.end();
})().catch((e) => { console.error('STOPPED', e.message); console.log(`${res.filter(Boolean).length}/${res.length} passed before stop`); process.exit(1); });
