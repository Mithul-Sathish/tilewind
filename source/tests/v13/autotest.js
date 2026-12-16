const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await p.goto('file://' + process.argv[2]); await p.waitForFunction(() => window.TW_ready, null, { timeout: 120000 });
  await p.evaluate(() => window.TW_fast = true);
  const r = await p.evaluate(() => TW_autotest(+3));
  console.log(JSON.stringify(r), 'pageErrors:', errs.length, errs.slice(0, 5).join(' | '));
  await b.close();
})();
