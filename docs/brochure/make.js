const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 2 });
  await p.goto('file://' + __dirname + '/brochure.html'); await p.waitForLoadState('networkidle'); await p.evaluate(() => document.fonts.ready);
  await p.pdf({ path: __dirname + '/Velkomo-Signa-Product-Overview.pdf', format: 'A4', printBackground: true, preferCSSPageSize: true });
  // page previews for checking
  const n = await p.locator('.page').count();
  for (let i = 0; i < n; i++) await p.locator('.page').nth(i).screenshot({ path: __dirname + `/prev-${i + 1}.png` });
  // overflow check: content running past the footer
  const over = await p.evaluate(() => [...document.querySelectorAll('.page')].map((pg, i) => { const foot = pg.querySelector('.foot'); const lim = foot ? foot.getBoundingClientRect().top : pg.getBoundingClientRect().bottom; let max = 0;
    pg.querySelectorAll('*').forEach((e) => { if (e.closest('.foot') || e.classList.contains('sheet')) return; const r = e.getBoundingClientRect(); if (r.height && r.bottom > max) max = r.bottom; }); return `p${i + 1}: ${Math.round(lim - max)}px spare`; }));
  console.log(over.join(' | ')); await b.close();
})();
