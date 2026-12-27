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
      other.discards = [3,6,6,9,27].map(take);
      for (const p of s.players.slice(1)) p.hand = pool.filter(x => x.t < 34 && (x.t < 3 || x.t > 7)).slice(0, 13).map(x => take(x.t));
      s.wall = pool;
      s.order = null;
      s.ui.actions = [];
      s.ui.choices = TW_test.analyzeDiscards(0, {});
      s.callout = null;
      s.say = null;
      s.sayQ = [];
      s.wasReady = true;
      s.waits = [{ t: 6, left: 2 }];
      TW_api.render();
    });
    async function select(t, message, expected){
      // Activate the same accessible rack button as a tap, without a second tap to throw.
      const result = await page.evaluate(t => {
        const s = TW_state(), me = s.players[0], tile = me.hand.find(x => x.t === t);
        document.querySelector('#hand [data-id="' + tile.id + '"]').click();
        // Keep this hand's advice when a temporary note expires.
        s.ui.coach = s.say.text;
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
    const planner = page.locator('.planner');
    const shortcut = page.locator('#ghosts > .sw-in [data-plan-draw="6"]');
    for (const [width,height] of [[800,600],[1366,768],[390,844]]){
      await page.setViewportSize({width,height});
      await page.waitForTimeout(650);
      if (process.argv[3]) await page.screenshot({path: process.argv[3] + "/preview-" + width + ".png", animations:"disabled"});
      if (width === 390){
        // A kept bonus explanation can return after the selection advice expires.
        await page.evaluate(() => {
          const s = TW_state();
          s.sayQ = [{
            text:'You got a bonus tile. <span class="tile f35" data-t="35"></span> The Orchid is set aside, and you draw another tile. If its number matches your seat, it doubles your points.',
            ms:30000, opt:{ keep:true }
          }];
          s.say = {alive:() => false};
          TW_api.render({rackOnly:true});
        });
        await page.locator('#coach .sw-in .tile.f35').waitFor();
        const positions = await page.evaluate(() => {
          const rect = sel => document.querySelector(sel).getBoundingClientRect();
          const coach = rect('#coach > .sw-in');
          const waits = [...document.querySelectorAll('#ghosts > .sw-in :is(.near,.ghost,.ghost > i)')];
          const plan = rect('#bPlan');
          // Project the selected tile as drawn. handXY gives its resting position.
          const h = TW_V.hand.get(TW_state().selected), v = new THREE.Vector3();
          const pos = h.body.geometry.attributes.position;
          let top = innerHeight;
          for (let i = 0; i < pos.count; i++){
            v.fromBufferAttribute(pos, i).applyMatrix4(h.g.matrixWorld).project(TW_V.hcam);
            top = Math.min(top, (1 - v.y) * innerHeight / 2);
          }
          return {
            waitsClear:waits.every(el => {
              const r = el.getBoundingClientRect();
              return r.left >= 0 && r.right <= innerWidth && r.bottom <= coach.top;
            }),
            handClear:coach.bottom <= top && coach.bottom <= innerHeight - TW_V.handH,
            hudClear:rect('#hpill').right <= plan.left && plan.right <= rect('#hud .corner.r').left &&
              plan.bottom <= rect('#bMenu').bottom
          };
        });
        assert.deepEqual(positions, { waitsClear:true, handClear:true, hudClear:true });
        if (process.argv[3]) await page.screenshot({path: process.argv[3] + '/preview-note-390.png', animations:'disabled'});
        await page.evaluate(() => { TW_state().say = null; TW_api.render({rackOnly:true}); });
        await page.locator('#coach .tile.f35').waitFor({state:'detached'});
      }
    }
    // The planner works on copies. Even a double click on a tile cannot throw one.
    const match = () => page.evaluate(() => {
      const s = TW_state();
      return [s.players[0].hand, s.players[0].discards, s.wall, s.selected, s.waits, s.rs,
        TW_api.handOrder(), localStorage.getItem('tilewind.resume')];
    });
    const before = await match();
    await shortcut.click({delay:650});
    assert.ok(await page.locator('#info').isVisible());
    assert.equal(await planner.count(), 0, 'Inspecting a draw must not open the planner.');
    await shortcut.click();
    assert.equal(await planner.locator('.plan-key').getAttribute('data-t'), '6');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.winDraw), '6');
    await page.keyboard.press('Escape');
    await planner.waitFor({state:'detached'});
    assert.ok(await shortcut.evaluate(b => document.activeElement === b));
    assert.deepEqual(await match(), before);
    await page.click('#bPlan');
    const helpful = () => planner.locator('.plan-draws > *').evaluateAll(tiles =>
      tiles.map(el => [+el.querySelector('.tile').dataset.t, +el.querySelector('b').textContent]));
    assert.deepEqual(await helpful(), [[3,3], [6,2]]);
    assert.match(await planner.locator('.plan-outcome p').textContent(), /5 hidden tiles could finish/);
    assert.ok(await page.locator('#screen-game').evaluate(el => el.inert));
    const tryType = t => planner.locator('[data-try]:has(.tile.f' + t + ')').first();
    const draws = planner.locator('[data-win-draw]');
    const groups = planner.locator('.plan-groups');
    const shown = () => groups.locator('.plan-group').evaluateAll(rows =>
      rows.map(row => [...row.querySelectorAll('.tile')].map(tile => +tile.dataset.t)));
    const marked = () => groups.locator('.plan-key').evaluateAll(tiles => tiles.map(tile => +tile.dataset.t));
    assert.equal(await draws.count(), 2);
    await draws.first().click({delay:650});
    assert.ok(await page.locator('#info').isVisible());
    assert.equal(await groups.count(), 0, 'A long press should only explain the tile.');
    await tryType(7).click();
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.winDraw), '3');
    await page.keyboard.press('Enter');
    assert.match(await planner.locator('.plan-outcome p').textContent(), /4 of Characters.*4 sets and 1 pair/);
    assert.deepEqual(await marked(), [3]);
    assert.match(await groups.locator('.plan-group').first().getAttribute('aria-label'), /4 of Characters completes/);
    assert.match(await planner.getByRole('status').textContent(), /4 of Characters.*4 sets and 1 pair/);
    assert.deepEqual(await shown(), [[3,4,5],[9,10,11],[18,19,20],[31,31,31],[27,27]]);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Space');
    assert.deepEqual(await marked(), [6]);
    assert.deepEqual(await shown(), [[4,5,6],[9,10,11],[18,19,20],[31,31,31],[27,27]]);
    await draws.last().click();
    assert.equal(await groups.count(), 0);
    assert.match(await planner.locator('.plan-outcome p').textContent(), /5 hidden tiles/);
    await tryType(5).dblclick();
    assert.equal(await draws.count(), 0); // A helpful tile would not win yet.
    assert.match(await planner.locator('.plan-choice').textContent(), /2 tiles from winning/);
    assert.match(await planner.locator('.plan-last').textContent(), /1 tile from winning/);
    assert.match(await planner.locator('.plan-last').textContent(), /5 hidden tiles/);
    await tryType(4).click();
    assert.match(await planner.locator('.plan-outcome p').textContent(), /2 hidden tiles could finish/);
    assert.deepEqual(await helpful(), [[6,2]]);
    await draws.first().click();
    assert.deepEqual(await marked(), [6]);
    assert.deepEqual(await shown(), [[5,6,7],[9,10,11],[18,19,20],[31,31,31],[27,27]]);
    for (const [width,height] of [[800,600],[390,844],[1366,768]]){
      await page.setViewportSize({width,height});
      if (process.argv[3]) await page.screenshot({path: process.argv[3] + "/plan-" + width + ".png", animations:"disabled"});
      assert.ok(await groups.evaluate(el => [...el.querySelectorAll('.tile')].every(tile => {
        const r = tile.getBoundingClientRect();
        return r.width >= 24 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
      })), 'The entire winning hand should be visible');
      assert.ok(await planner.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      assert.equal(await planner.locator('button[data-try]').count(), 14);
    }
    await tryType(7).click();
    assert.equal(await groups.count(), 0, 'Switching throws should clear the previous example.');
    assert.deepEqual(await helpful(), [[3,3],[6,2]]);
    await planner.locator('h2').click();
    await page.keyboard.press('Escape');
    await planner.waitFor({ state:'detached' });
    assert.equal(await page.locator('.menu').count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'bPlan');
    assert.ok(await page.locator('#screen-game').evaluate(el => !el.inert));
    assert.deepEqual(await match(), before);
    await select(5, /2 tiles from winning/i, []);          // 5,8 cannot form a run
    await select(4, /After this throw/i, [[6,2]]);         // 6,8 need 7
    // Match a visible throw, switch to a different match, choose the second
    // copy, then leave the matching tiles. Every old rim must clear.
    const changes = await page.evaluate(() => {
      const s = TW_state(), hand = s.players[0].hand, view = TW_api.V;
      const buttons = [...document.querySelectorAll('#hand .tile')];
      const sync = view.sync;
      let redraws = 0;
      view.sync = () => { redraws++; sync(); };
      try {
        return [[9,0], [27,0], [27,1], [31,0], [31,1], [4,0]].map(([t, copy]) => {
          const id = hand.filter(x => x.t === t)[copy].id;
          const button = buttons.find(b => +b.dataset.id === id);
          button.focus();
          redraws = 0;
          button.click();
          const selected = buttons.filter(b => b.getAttribute('aria-selected') === 'true');
          const lifted = hand.filter(x => TW_V.hand.get(x.id)?.rim.visible);
          return {
            redraws, focus: document.activeElement === button,
            selected: selected.length === 1 && selected[0] === button && s.selected === id,
            lifted: lifted.length === 1 && lifted[0].id === id,
            marked: TW_V.tiles.filter(o => o.g.visible && o.rim.visible).map(o => o.t)
          };
        });
      } finally { view.sync = sync; }
    });
    assert.deepEqual(changes.map(c => c.marked), [[9], [27], [27], [], [], []]);
    assert.deepEqual(changes.map(c => c.redraws), [1, 1, 0, 1, 0, 0]);
    assert.ok(changes.every(c => c.focus && c.selected && c.lifted), JSON.stringify(changes));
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
    console.log('Throw preview passed. Switching throws and winning draws updates groups and counts without changing the hand.');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
