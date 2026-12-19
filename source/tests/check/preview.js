// node source/tests/check/preview.js source/build/test.html
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 600 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(pathToFileURL(process.argv[2]).href);
    await page.waitForFunction(() => window.TW_ready && !document.querySelector('#boot'), null, { timeout: 240000 });
    await page.evaluate(() => {
      TW_api.setKind('new');
      TW_api.profile.intro = 4; TW_api.profile.viewTip = true;
      Object.assign(TW_api.settings, { length: 1, coach: 2, oneTap: false });
      TW_api.startGame();
    });
    await page.waitForFunction(() => TW_state().ui.mode === 'discard', null, { timeout: 120000 });
    // Three sets, an East pair and 6,8 of Characters, then draw the 5.
    // One 4 and two 7s are already visible. Keep physical tile IDs unique.
    await page.evaluate(() => {
      const s = TW_state(), [me, other] = s.players;
      const pool = [...s.wall, ...s.players.flatMap(p => p.hand)];
      const take = t => {
        const i = pool.findIndex(x => x.t === t);
        if (i < 0) throw new Error("Missing tile " + t);
        return pool.splice(i, 1)[0];
      };
      me.hand = [5,7,9,10,11,18,19,20,27,27,31,31,31,4].map(take);
      me.drawnId = me.hand.at(-1).id;
      other.discards = [3,6,6].map(take);
      for (const p of s.players.slice(1)) p.hand = pool.filter(x => x.t < 34 && (x.t < 3 || x.t > 7)).slice(0, 13).map(x => take(x.t));
      s.wall = pool;
      s.order = null;
      s.ui.actions = [];
      s.ui.choices = TW_test.analyzeDiscards(0, {});
      s.callout = null;
      s.wasReady = true;
      s.waits = [{ t: 6, left: 2 }];
      TW_api.render();
    });
    async function select(t, message, expected){
      // Activate the same accessible rack button as a tap, without a second tap to throw.
      const result = await page.evaluate(t => {
        const s = TW_state(), me = s.players[0], tile = me.hand.find(x => x.t === t);
        document.querySelector('#hand [data-id="' + tile.id + '"]').click();
        const strip = document.querySelector('#ghosts > .sw-in');
        return {
          selected: s.selected === tile.id, size: me.hand.length, waits: s.waits, ready: s.wasReady,
          text: strip?.textContent || '',
          icons: [...(strip?.querySelectorAll('.ghost') || [])].map(g => [
            Number(g.querySelector('.tile').dataset.t), Number(g.querySelector(':scope > i').textContent)
          ])
        };
      }, t);
      assert.equal(result.selected, true);
      assert.equal(result.size, 14);
      assert.equal(result.ready, true);
      assert.deepEqual(result.waits, [{ t: 6, left: 2 }]);
      assert.match(result.text, message);
      assert.deepEqual(result.icons, expected);
    }
    await select(7, /After this throw/i, [[3,3], [6,2]]); // 5,6 need 4 or 7
    for (const [width,height] of [[800,600],[390,844],[1366,768]]){
      await page.setViewportSize({width,height});
      await page.waitForTimeout(650);
      if (process.argv[3]) await page.screenshot({path: process.argv[3] + "/preview-" + width + ".png", animations:"disabled"});
    }
    await select(5, /2 tiles from winning/i, []);          // 5,8 cannot form a run
    await select(4, /After this throw/i, [[6,2]]);         // 6,8 need 7
    // Simulate a claimed Pung and an exhausted wall. The other hands exclude
    // the 6 and nearby numbers, so nobody can claim the last discard.
    await page.evaluate(() => {
      const s = TW_state(), me = s.players[0];
      const tiles = me.hand.filter(x => x.t === 31);
      me.hand = me.hand.filter(x => x.t !== 31);
      me.melds.push({ type: 'pung', tiles, concealed: false, claimed: tiles[1].id });
      s.wall.length = 0;
      s.ui.resolve({ type: 'discard', id: me.hand.find(x => x.t === 5).id });
    });
    const highlight = page.locator('.slip .set-highlight');
    await highlight.waitFor();
    assert.equal(await highlight.locator('.tile.f31').count(), 3);
    assert.match(await highlight.textContent(), /3 Red Dragons/);
    if (process.argv[3]) await page.screenshot({ path: process.argv[3] + '/set-highlight.png', animations: 'disabled' });
    assert.deepEqual(errors, []);
    console.log('Throw preview passed. Switching tiles updates winning tiles and counts without changing the hand.');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
