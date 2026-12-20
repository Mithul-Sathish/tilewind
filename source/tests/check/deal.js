// node source/tests/check/deal.js source/build/test.html [dealt-rack.png]
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 600 }, reducedMotion: 'no-preference' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      if (localStorage.getItem('tilewind.v1')) return;
      localStorage.setItem('tilewind.v1', JSON.stringify({
        tut: true, asked: true, kind: 'casual', intro: 4, metChars: true, seenSeat: true,
        settings: { length: 4, oneTap: true, coach: 1, calls: 'standard', difficulty: 1 }
      }));
    });
    const deal = page.locator('#handcard button'), finish = page.locator('#finishDeal');
    async function readOpening(label){
      await page.waitForFunction(() => window.TW_ready && !document.querySelector('#boot'), null, { timeout: 240000 });
      assert.match(await page.locator('#hPlay').innerText(), label);
      await page.click('#hPlay');
      await deal.waitFor();
      assert.match(await page.locator('#handcard h3').innerText(), /Hand 1 of 4/);
      assert.equal(await finish.isVisible(), false);
      return page.evaluate(() => {
        const s = TW_state();
        return { hands: s.players.map(p => p.hand), flowers: s.players.map(p => p.flowers),
          wall: s.wall, slot: [...s.slot], dealt: [...s.dealt], order: TW_api.handOrder().ids };
      });
    }
    await page.goto(pathToFileURL(process.argv[2]).href);
    const opening = await readOpening(/Play/);
    assert.deepEqual(opening.hands.map(h => h.length), [13, 13, 13, 13]);
    // Reload before dismissing the card, when no player has drawn a tile yet.
    await page.reload();
    assert.deepEqual(await readOpening(/Continue/), opening);
    await deal.click();
    // The button only lives for the deal. Waiting for several stable WebGL
    // frames can outlast it on a software renderer. Hit-test the visible center
    // and verify the click reached the button while the deal was still active.
    const point = await page.waitForFunction(() => {
      const b = document.getElementById('finishDeal');
      if (b.hidden) return false;
      const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (document.elementFromPoint(x, y) !== b) return false;
      b.addEventListener('click', () => { window.clickedDuringDeal = TW_api.V.dealing(); }, { capture: true, once: true });
      return { x, y };
    }, null, { polling: 25 });
    const { x, y } = await point.jsonValue();
    await page.mouse.click(x, y);
    assert.equal(await page.evaluate(() => window.clickedDuringDeal), true);
    await page.waitForFunction(() => {
      const s = TW_state(), me = s.players[0];
      return s.ui.mode === 'discard' && !TW_api.V.dealing() && me.hand.length === 14 && me.hand.every(x => {
        const p = TW_api.V.handXY(x.id);
        return p && p.x > 0 && p.x < innerWidth && p.y > 0 && p.y < innerHeight;
      });
    });
    const state = await page.evaluate(() => {
      const s = TW_state();
      return { drawn: s.players[0].drawnId, ids: TW_api.handOrder().ids, selected: s.selected,
        throws: s.players.flatMap(p => p.discards), sort: TW_api.settings.autoSort };
    });
    assert.equal(await finish.isVisible(), false);
    assert.deepEqual(state.throws, []);
    assert.equal(state.selected, null);
    assert.equal(state.sort, 'on');
    assert.deepEqual(state.ids, [...opening.order, state.drawn]);
    if (process.argv[3]) await page.screenshot({ path: process.argv[3] });
    assert.deepEqual(errors, []);
    console.log('Finish deal passed. Reload restored the same deal and all 14 tiles are visible in order before the first throw.');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
