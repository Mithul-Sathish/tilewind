// Exercise the title's first interaction without waiting for idle thumbnail work.
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport:{ width:800, height:600 }, reducedMotion:'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      localStorage.setItem('tilewind.v1', JSON.stringify({
        cosPts:6, cos:{back:'indigo'}, settings:{quality:0, musicOn:false, sfxOn:false}
      }));
      // Open the book as soon as the title is ready. The normal title
      // timer should leave the fast queue alone once this request arrives.
      const ready = () => {
        if (!window.TW_ready) return requestAnimationFrame(ready);
        const { V } = TW_api, queue = V.renderTileImages;
        window.batches = [];
        V.renderTileImages = n => { batches.push(n ?? 42); return queue(n); };
        document.querySelector('#hBook').click();
      };
      requestAnimationFrame(ready);
    });
    await page.goto(pathToFileURL(process.argv[2]).href);
    await page.waitForFunction(() => window.TW_ready && TW_api.V.tilesDone, null, {timeout:120000});
    await page.locator('.book .cards').waitFor();
    const state = await page.evaluate(async () => {
      const files = TW_api.V.IMG;
      const thumbs = await Promise.all(Array.from(files, async src => {
        const img = new Image();
        img.src = src;
        await img.decode();
        return img.naturalWidth > 0 && img.naturalHeight > 0;
      }));
      return { batches, count:thumbs.filter(Boolean).length, ink:TW_V.M.jade.color.getHex(),
        expected:new THREE.Color(0x234e9c).multiplyScalar(.68).getHex() };
    });
    assert.deepEqual(state.batches, [42]);
    assert.equal(state.count, 42);
    assert.equal(state.ink, state.expected, 'Saved tile backs apply before the first game');
    await page.click('[data-tab="tables"]');
    await page.click('[data-cos="back:jade"]');
    await page.locator('.peekbar').waitFor();
    assert.notEqual(await page.evaluate(() => TW_V.M.jade.color.getHex()), state.ink);
    if (process.argv[3]) await page.screenshot({path:process.argv[3], animations:'disabled'});
    await page.click('.peekbar [data-back]');
    assert.equal(await page.evaluate(() => TW_V.M.jade.color.getHex()), state.ink);
    await page.click('.book [data-close]');
    await page.locator('.book').waitFor({state:'detached'});
    assert.ok(await page.locator('#hPlay').isVisible());
    assert.deepEqual(errors, []);
    console.log('Immediate Collection launch passed. All 42 tile pictures loaded and previewing a tile back kept the saved choice.');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
