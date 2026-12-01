const { chromium, devices } = require('playwright');
const B = 'http://localhost:3000', S = __dirname + '/../shots/';
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const out = async (ctx) => { const cs = await ctx.cookies(); await ctx.clearCookies(); await ctx.addCookies(cs.filter((c) => c.name === 'signa_property')); };
(async () => {
  const b = await chromium.launch();
  for (const [name, opts] of [['desktop', { viewport: { width: 1280, height: 820 }, deviceScaleFactor: 2 }], ['phone', { ...devices['iPhone 13'] }]]) {
    const ctx = await b.newContext(opts); const p = await ctx.newPage();
    await p.goto(B + '/login'); ok(await p.locator('#property').isVisible(), name + ': first time shows property code box');
    if (name === 'desktop') await p.screenshot({ path: S + 'login-first.png' });
    // wrong password → not saved
    await p.fill('#property', 'HTL02'); await p.fill('#username', 'admin'); await p.fill('#password', 'nope'); await p.click('button[type=submit]'); await p.waitForFunction(() => document.querySelector('#password').value === '');
    ok(!(await ctx.cookies()).some((c) => c.name === 'signa_property'), name + ': failed sign-in saves nothing');
    await p.fill('#password', 'Welcome123'); await p.click('button[type=submit]'); await p.waitForURL((u) => !u.pathname.startsWith('/login'));
    await out(ctx); await p.goto(B + '/login');
    ok(await p.locator('text=Demo Hotel Two').count() > 0 && !(await p.locator('#property').count()), name + ': next visit shows saved property');
    await p.screenshot({ path: S + `login-saved-${name}.png` });
    await p.click('#change-property'); ok(await p.locator('#property').isVisible(), name + ': Change opens the box');
    if (name === 'desktop') await p.screenshot({ path: S + 'login-change.png' });
    await p.fill('#property', 'HTL01'); await p.fill('#username', 'admin'); await p.fill('#password', 'Welcome123'); await p.click('button[type=submit]'); await p.waitForURL((u) => !u.pathname.startsWith('/login'));
    await out(ctx); await p.goto(B + '/login'); ok(await p.locator('text=Demo Hotel One').count() > 0, name + ': new code saved after signing in');
    await ctx.close();
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
