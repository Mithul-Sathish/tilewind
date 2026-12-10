const { chromium } = require('playwright');
const [,, FILE, GPU, DPR = '1.5', W = '1280', H = '720'] = process.argv;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: +W, height: +H }, deviceScaleFactor: +DPR });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(g => {
    localStorage.setItem('tilewind.v1', JSON.stringify({ tut: true, asked: true, kind: 'casual' }));
    Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 });
    const gp = WebGLRenderingContext.prototype.getParameter;
    WebGLRenderingContext.prototype.getParameter = function(x){ return x === 0x9246 ? g : gp.call(this, x); };
    const gp2 = WebGL2RenderingContext.prototype.getParameter;
    WebGL2RenderingContext.prototype.getParameter = function(x){ return x === 0x9246 ? g : gp2.call(this, x); };
  }, GPU);
  await p.goto('file://' + FILE); await p.waitForFunction(() => window.TW_ready, null, { timeout: 240000, polling: 100 });
  const st = () => p.evaluate(() => ({ gpu: TW_gpu, tier: TW_quality, px: TW_px, aa: TW_aa, rpr: TW_V.renderer.getPixelRatio(), cc: TW_V.M.ivory.clearcoat, sheen: TW_V.M.felt.sheen, cast: TW_V.spot.castShadow, saved: localStorage.getItem('tilewind.perf') }));
  const out = [await st()];
  for (let i = 0; i < 5; i++){ await p.evaluate(() => TW_api.V.stepDown()); out.push(await st()); }
  // reload: learned level should be used
  await p.reload(); await p.waitForFunction(() => window.TW_ready, null, { timeout: 240000, polling: 100 }); out.push(await st());
  await p.evaluate(() => TW_api.V.setTier('auto')); out.push(await st());
  out.forEach(o => console.log(JSON.stringify(o))); console.log('errs', errs); await b.close();
})();
