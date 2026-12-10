// usage: node perf.js file.html query label
const { chromium } = require('playwright');
const [,, FILE, Q = '?q=1', LABEL = ''] = process.argv;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => { localStorage.setItem('tilewind.v1', JSON.stringify({ tut: true, asked: true, kind: 'casual' })); });
  await p.goto('file://' + FILE + Q); await p.waitForFunction(() => window.TW_ready, null, { timeout: 240000, polling: 100 });
  await p.waitForTimeout(+process.env.WAIT || 4000);
  const stat = fr => { const c = fr.map(f => f.cost).sort((a, b) => a - b); const avg = c.reduce((a, b) => a + b, 0) / (c.length || 1); return { n: c.length, avg: +avg.toFixed(1), p50: c[c.length >> 1] | 0, p90: c[Math.floor(c.length * .9)] | 0 }; };
  await p.evaluate(() => TW_api.V.prof.start('home', true)); await p.waitForTimeout(8000);
  const home = await p.evaluate(() => TW_api.V.prof.stop());
  await p.evaluate(() => { TW_api.startGame('play'); });
  await p.evaluate(() => TW_api.V.prof.start('game', true));
  const t0 = Date.now();
  while (Date.now() - t0 < 40000){
    const st = await p.evaluate(() => { const S = TW_state(); return S && S.ui && S.ui.mode || 'wait'; });
    if (st === 'discard') await p.evaluate(() => { const ui = TW_state().ui; const c = TW_test.analyzeDiscards ? TW_test.analyzeDiscards(0, {})[0] : null; const h = TW_state().players[0].hand; ui.resolve({ type: 'discard', id: h[h.length - 1].id }); });
    else if (st === 'claim') await p.evaluate(() => TW_state().ui.resolve(null));
    else if (st !== 'wait') await p.evaluate(() => { const ui = TW_state().ui; try { ui.mode === 'chowpick' ? ui.resolve(ui.starts[0]) : ui.resolve(); } catch(e){} });
    await p.waitForTimeout(300);
  }
  const game = await p.evaluate(() => TW_api.V.prof.stop());
  const info = await p.evaluate(() => ({ tier: TW_quality, px: TW_px, calls: TW_api.V.info ? TW_api.V.info() : null }));
  await p.screenshot({ path: '/home/user/w/shot-' + LABEL + '.png' });
  console.log(LABEL, JSON.stringify({ info, home: stat(home), game: stat(game), errs: errs.slice(0, 3) }));
  await b.close();
})();
