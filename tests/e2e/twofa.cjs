const { chromium, devices } = require('playwright');
const crypto = require('crypto');
const pg = require('/home/user/velkomo-signa/node_modules/postgres'); const sql = (pg.default || pg)('postgres://postgres:postgres@localhost:5432/signa');
const B = 'http://localhost:3000', S = '../shots/';
function b32(s) { const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '', out = []; for (const c of s.replace(/\s|=/g, '').toUpperCase()) bits += A.indexOf(c).toString(2).padStart(5, '0'); for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(out); }
function totp(secret, off = 0) { const step = Math.floor(Date.now() / 30000) + off; const m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(step)); const h = crypto.createHmac('sha1', b32(secret)).update(m).digest(); const o = h[19] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0'); }
const leave = (p) => p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 5000 }).catch(() => {});
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
async function login(p, u, pw = 'Welcome123') { await p.goto(B + '/login'); await p.fill('#property', 'HTL01'); await p.fill('#username', u); await p.fill('#password', pw); await p.click('button[type=submit]'); await p.waitForLoadState('networkidle'); }
(async () => {
  await sql`update users set totp_secret=null,totp_pending_secret=null,totp_enabled_at=null,totp_last_step=null,recovery_codes=null where username in ('nimali') and property_id=(select id from properties where property_code='HTL01')`;
  const b = await chromium.launch();
  // login page screenshots
  let ctx = await b.newContext({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 2 }); let p = await ctx.newPage();
  await p.goto(B + '/login'); await p.waitForLoadState('networkidle'); await p.screenshot({ path: S + 'login-desktop.png' });
  const m = await b.newContext({ ...devices['iPhone 13'] }); const mp = await m.newPage(); await mp.goto(B + '/login'); await mp.waitForLoadState('networkidle'); await mp.screenshot({ path: S + 'login-phone.png' });
  // enable 2FA
  await login(p, 'nimali'); await p.goto(B + '/settings#two-factor');
  await p.click('button:has-text("Turn on two-factor")'); await p.waitForSelector('img[alt^="QR code"]');
  const secret = (await p.locator('text=Setup key:').locator('..').locator('span.break-all').innerText());
  await p.locator('#two-factor').screenshot({ path: S + '2fa-setup.png' });
  await p.fill('input[aria-label="6-digit code"]', '000000'); await p.click('#two-factor button:has-text("Turn on")'); await p.waitForTimeout(800);
  ok(await p.locator('text=doesn\'t match').count() > 0, 'wrong setup code rejected');
  await p.fill('input[aria-label="6-digit code"]', totp(secret)); await p.click('#two-factor button:has-text("Turn on")');
  await p.waitForSelector('text=Save your backup codes'); const codes = await p.locator('#two-factor ol li').allInnerTexts(); ok(codes.length === 8, '8 backup codes shown');
  await p.locator('#two-factor').screenshot({ path: S + '2fa-backup-codes.png' });
  await p.click('button:has-text("I\'ve saved them")'); await p.waitForSelector('text=backup codes left'); await p.locator('#two-factor').screenshot({ path: S + '2fa-on.png' });
  // sign in with code
  await ctx.clearCookies(); await login(p, 'nimali'); ok(p.url().includes('/login/2fa'), 'password step goes to code step');
  await p.screenshot({ path: S + '2fa-login.png' });
  await mp.context().clearCookies(); await login(mp, 'nimali'); await mp.screenshot({ path: S + '2fa-login-phone.png' });
  await p.fill('#code', '123456'); await p.click('button[type=submit]'); await p.waitForSelector('text=isn\'t right');
  ok(p.url().includes('/login/2fa'), 'wrong code refused');
  await p.screenshot({ path: S + '2fa-wrong.png' });
  await p.fill('#code', totp(secret, 1)); await p.click('button[type=submit]'); await leave(p);
  ok(!p.url().includes('/login'), 'right code signs in → ' + p.url());
  // backup code
  await ctx.clearCookies(); await login(p, 'nimali'); await p.click('text=Use a backup code'); await p.fill('#code', codes[0]); await p.click('button[type=submit]'); await leave(p); await p.waitForLoadState('networkidle');
  ok(p.url().includes('/settings') && await p.locator('text=7 left').count() > 0, 'backup code works, 7 left'); await p.screenshot({ path: S + '2fa-backup-used.png' });
  await ctx.clearCookies(); await login(p, 'nimali'); await p.click('text=Use a backup code'); await p.fill('#code', codes[0]); await p.click('button[type=submit]'); await p.waitForTimeout(2000);
  ok(p.url().includes('/login/2fa'), 'used backup code refused second time');
  // no cookie → code page redirects
  const c2 = await b.newContext(); const p2 = await c2.newPage(); await p2.goto(B + '/login/2fa'); ok(p2.url().includes('/login?expired=1'), 'code page without password step → login'); await p2.screenshot({ path: S + 'login-expired.png' });
  // admin reset
  const a = await b.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 }); const ap = await a.newPage(); await login(ap, 'admin');
  const [nu] = await sql`select id from users where username='nimali' and property_id=(select id from properties where property_code='HTL01')`; await ap.goto(B + '/users/' + nu.id); await ap.locator('h2:has-text("Two-factor")').locator('..').screenshot({ path: S + '2fa-admin.png' });
  // user turns off themselves
  await p.fill('#code', totp(secret, 1)).catch(() => {}); await ctx.clearCookies(); await login(p, 'nimali'); await p.fill('#code', totp(secret, 1));
  // reuse of step+1 must fail (already used) — use backup instead
  await p.click('button[type=submit]'); await p.waitForTimeout(2000); ok(p.url().includes('/login/2fa'), 'same code cannot be reused');
  await p.click('text=Use a backup code'); await p.fill('#code', codes[1]); await p.click('button[type=submit]'); await leave(p);
  await p.goto(B + '/settings'); await p.click('button:has-text("Turn off two-factor")'); await p.fill('input[aria-label="Current code or backup code"]', codes[2]); await p.click('#two-factor button:has-text("Turn off")');
  await p.waitForSelector('text=Two-factor sign-in is off'); ok(true, 'user turned 2FA off');
  await ctx.clearCookies(); await login(p, 'nimali'); await leave(p); ok(!p.url().includes('/login'), 'password-only sign in again');
  // admin reset path
  await sql`update users set totp_secret='x', totp_enabled_at=now() where username='nimali' and property_id=(select id from properties where property_code='HTL01')`; await ap.reload(); await ap.click('button:has-text("Turn off two-factor")'); await ap.waitForLoadState('networkidle');
  const [r] = await sql`select totp_enabled_at from users where username='nimali' and property_id=(select id from properties where property_code='HTL01')`; ok(r.totp_enabled_at === null, 'admin reset turns 2FA off');
  await b.close(); await sql.end();
})().catch(async (e) => { console.error(e); process.exit(1); });
