// node source/tests/perf/rack.js index.html [older-index.html]
// Compare Low-mode rack focus with an optional older build. Timings include
// a GPU flush per selection, so they measure the entire sequence, not FPS.
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');

async function measure(browser, file, checkCache){
  const page = await browser.newPage({ viewport: { width:1366, height:768 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem('tilewind.v1', JSON.stringify({
    tut:true, kind:'casual', intro:4, seenSeat:true, metChars:true,
    settings:{ length:4, quality:0, musicOn:false, sfxOn:false }
  })));
  await page.goto(pathToFileURL(file).href);
  await page.waitForFunction(() => window.TW_ready);
  await page.click('#hPlay');
  await page.click('#handcard button');
  await page.waitForFunction(() => TW_state()?.ui?.mode === 'discard' && !TW_api.V.dealing() && !TW_busy, null, { timeout:90000 });
  await page.waitForTimeout(600);
  for (const width of [1366, 800]){
    if (width === 800){
      await page.setViewportSize({ width, height:600 });
      // The camera eases to its new framing. It must redraw during that move.
      await page.waitForFunction(() => {
        const { W, cv, ct } = TW_V.camDbg;
        return W === 800 && cv.R === ct.R && cv.tilt === ct.tilt && !TW_busy;
      }, null, { timeout:60000 });
    }
    const result = await page.evaluate(async () => {
      const { renderer, scene, hscene } = TW_V, { V } = TW_api;
      const gl = renderer.getContext(), draw = renderer.render;
      const w = gl.drawingBufferWidth, h = Math.floor(gl.drawingBufferHeight * .7);
      const ids = TW_api.handOrder().ids;
      const tick = () => new Promise(resolve => requestAnimationFrame(resolve));
      const focus = async i => { V.setFocus(ids[i]); await tick(); await tick(); };
      let table = 0, rack = 0, copies = 0, before, after;
      let sampling = true;
      // Read inside the draw call, before the default framebuffer is discarded.
      // Compare only the table, excluding the rack and all HTML overlays.
      renderer.render = function (obj, ...args){
        const r = draw.call(this, obj, ...args);
        if (obj === scene) table++;
        else if (obj === hscene) rack++;
        else copies++;
        if (sampling && obj !== hscene){
          const pixels = new Uint8Array(w * h * 4);
          gl.readPixels(0, gl.drawingBufferHeight - h, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          if (obj === scene) before = pixels;
          else after = pixels;
        }
        return r;
      };
      V.invalidate();
      await tick(); await tick();
      await focus(0);
      sampling = false;
      const same = !!(before && after && before.some((x,i) => i % 4 !== 3 && x > 0) && before.every((x,i) => x === after[i]));
      table = rack = copies = 0;
      const pixel = new Uint8Array(4);
      const start = performance.now();
      for (const i of [1,2,4,6,7,9,11,12,2,5,3,4]){
        await focus(i);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      }
      const ms = Math.round(performance.now() - start);
      renderer.render = draw;
      V.setFocus(null);
      return { table, rack, copies, same, ms };
    });
    console.log(file, width, result);
    assert.ok(result.rack >= 12, 'Rack did not respond to every focus change');
    if (checkCache){
      assert.ok(result.same, 'Reused table pixels differ from the full draw');
      assert.equal(result.table, 0, 'A rack focus change rendered the table');
      assert.equal(result.copies, result.rack, 'Missing table behind the rack');
    }
  }
  assert.deepEqual(errors, []);
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  try {
    await measure(browser, process.argv[2] || 'index.html', true);
    if (process.argv[3]) await measure(browser, process.argv[3], false);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
