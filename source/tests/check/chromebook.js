// A quick frame-time sample on a school-Chromebook profile: ChromeOS, Intel UHD 600, 4 cores, 1366x768, CPU 4x slower.
// Prints frames and frame times for the title and a deal. Passes if the game runs without errors; the numbers are for reading
// (they depend on the machine running the check: without a graphics chip the browser draws in software, far slower than a Chromebook).
// node chromebook.js path/to/game.html
const { chromium } = require('playwright');
const FILE = process.argv[2];
const pct = (a, q) => a.length ? Math.round(a[Math.min(a.length - 1, Math.floor(a.length * q))]) : 0;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, userAgent: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => {
    // The Low title can be completely still. Frame intervals alone miss a
    // freeze while the browser prepares the small tile pictures after loading.
    window.titleTasks = [];
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) titleTasks.push([entry.startTime, entry.duration]);
    }).observe({ type: 'longtask', buffered: true });
    localStorage.setItem('tilewind.v1', JSON.stringify({ tut: true, asked: true, kind: 'casual', lessonDone: true }));
    Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 4 });
    for (const C of [WebGLRenderingContext, WebGL2RenderingContext]){ const gp = C.prototype.getParameter; C.prototype.getParameter = function(x){ return x === 0x9246 ? 'ANGLE (Intel, Mesa Intel(R) UHD Graphics 600 (GLK 2), OpenGL ES 3.2)' : gp.call(this, x); }; }
  });
  const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const t0 = Date.now(); await p.goto('file://' + FILE); await p.waitForFunction(() => window.TW_ready, null, { timeout: 300000, polling: 200 });
  const ready = ((Date.now() - t0) / 1000).toFixed(1);
  const phase = async (ms, act) => { await p.evaluate(() => TW_api.V.prof.start('x', false)); if (act) await act(); await p.waitForTimeout(ms);
    const raw = (await p.evaluate(() => TW_api.V.prof.stop())).map(f => f.raw).filter(x => x > 0 && x < 3000).sort((a, b) => a - b);
    if (!raw.length) return 'no frames drawn';
    return `${raw.length} frames, p50 ${pct(raw, .5)} ms, p95 ${pct(raw, .95)} ms`; };
  await p.waitForTimeout(1500);
  const title = await phase(5000);
  const longest = await p.evaluate(() => {
    const ready = performance.getEntriesByName('tw-ready')[0].startTime;
    return Math.round(Math.max(0, ...titleTasks.filter(([t]) => t >= ready).map(([, ms]) => ms)));
  });
  const card = await phase(1500, () => p.click('#hPlay'));
  const opening = await p.evaluate(() => ({
    text: document.querySelector('#handcard h3')?.textContent,
    early: [...TW_V.hand.values()].some(h => h.g.visible) || TW_V.tiles.some(t => t.zone === 'wall' && t.g.visible)
  }));
  if (opening.text !== 'Hand 1 of 4' || opening.early) throw new Error('Expected opening card before the deal');
  const deal = await phase(8000, () => p.click('#handcard button'));
  await p.waitForFunction(() => !TW_api.V.dealing() && TW_state().players[0].hand.some(t => TW_api.V.handXY(t.id)), null, { timeout: 30000 });
  const q = await p.evaluate(() => `look ${['Low', 'Mid', 'High'][TW_quality]}, canvas ${TW_V.renderer.domElement.width}x${TW_V.renderer.domElement.height}, moving table x${window.TW_tableScale || 1}, room ${window.TW_room === false ? 'off' : 'on'}, ${window.TW_fps30 ? '30' : '60'} fps cap`);
  console.log(`  ready in ${ready} s | title: ${title}, longest task after ready ${longest ? longest + ' ms' : 'under 50 ms'} | card: ${card} | deal: ${deal}\n  ${q}`);
  if (errs.length) console.log('  FAIL page errors: ' + errs.slice(0, 3).join(' | '));
  await b.close(); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.log('  FAIL ' + e.message.split('\n')[0]); process.exit(1); });
