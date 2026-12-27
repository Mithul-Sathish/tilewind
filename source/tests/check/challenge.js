// node tests/check/challenge.js build/coolmath.html [screenshot-directory]
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

// Solve the visible puzzle independently, including hands that can split in several ways.
function complete(tiles){
  if (!tiles.length) return true;
  const [t, b, c] = tiles;
  if (tiles.length % 3 === 2 && t === b && complete(tiles.slice(2))) return true;
  if (t === c && complete(tiles.slice(3))) return true;
  if (t >= 27 || t % 9 > 6) return false;
  const rest = tiles.slice(1);
  for (const value of [t + 1, t + 2]){
    const i = rest.indexOf(value);
    if (i < 0) return false;
    rest.splice(i, 1);
  }
  return complete(rest);
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 600 }, hasTouch: true, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.addInitScript(() => {
      if (!localStorage.getItem('tilewind.v1')) localStorage.setItem('tilewind.v1', JSON.stringify({ xp: 37 }));
      window.eventsSeen = [];
      window.cmgGameEvent = (...args) => eventsSeen.push(args);
      window.cmgAdBreak = () => eventsSeen.push(['ad']);
    });
    const profile = () => page.evaluate(() => JSON.parse(localStorage.getItem('tilewind.v1')));
    const best = [null, null, null];
    let mixBest = null;
    for (const [width, height] of [[800, 600], [390, 844]]){
      await page.setViewportSize({ width, height });
      if (width === 800) await page.goto(pathToFileURL(process.argv[2]).href);
      else await page.reload();
      await page.waitForFunction(() => document.querySelector('#hChallenge') && !document.querySelector('#boot'), null, { timeout: 240000 });
      const blocked = await page.locator('#screen-home').evaluate(home =>
        [...home.querySelectorAll('button')].filter(b => {
          const r = b.getBoundingClientRect();
          return !r.width || r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight ||
            document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('button') !== b;
        }).map(b => b.id || b.getAttribute('aria-label')));
      assert.deepEqual(blocked, [], 'All title actions should fit and be tappable');
      const press = locator => width === 390 ? locator.tap() : locator.click();
      const shot = async tag => {
        if (process.argv[3]) await page.screenshot({ path: process.argv[3] + '/challenge-' + width + '-' + tag + '.png' });
      };
      await shot('title');
      await press(page.locator('#hChallenge'));
      const challenge = page.locator('.challenge');
      const options = challenge.locator('button.ch-option');
      const next = challenge.locator('.ch-next');
      const stage = i => challenge.locator('.ch-stage[data-stage="' + i + '"]');
      async function checkMap(){
        await page.locator('.challenge.ch-map').waitFor();
        assert.equal(await challenge.locator('.ch-stage').count(), 3);
        assert.equal(await challenge.locator('.ch-mix small').textContent(), mixBest == null ? '5 puzzles' : 'Best ' + mixBest + '/5');
        assert.ok(await challenge.evaluate(el => el.scrollHeight <= el.clientHeight + 1), 'Stage map overflowed');
        for (const [i, name] of ['Bao', 'Kai', 'Mei'].entries()){
          const entry = stage(i);
          assert.match(await entry.textContent(), new RegExp(name));
          assert.equal(await entry.evaluate(el => el.classList.contains('earned')), best[i] !== null);
          if (best[i] !== null) assert.equal((await entry.locator('.ch-badge').textContent()).trim(), 'Best ' + best[i] + '/5');
        }
      }
      async function playStage(index, missFirst){
        const mixed = index == null, hosts = new Set(), answers = [];
        const before = await profile();
        for (let round = 1; round <= 5; round++){
          await options.first().waitFor();
          const step = await challenge.locator('.ch-step').textContent();
          assert.ok(step.includes('Round ' + round + ' of 5'), step);
          assert.equal(await options.count(), 3);
          assert.equal(await challenge.locator('.ch-option:is(.wrong,.right,:disabled)').count(), 0);
          assert.ok(await next.isHidden());
          const types = selector => challenge.locator(selector + ' .tile[data-t]').evaluateAll(tiles => tiles.map(t => +t.dataset.t));
          const given = await types('.ch-given'), choices = await types('.ch-option');
          assert.equal(choices.length, 3);
          if (mixed){
            assert.match(step, /^Mix/);
            hosts.add(await challenge.locator('h2').textContent());
            assert.equal(given.length === 13, round === 5);
          }
          const matches = choices.map(t => complete([...given, t].sort((a, b) => a - b)));
          assert.equal(matches.filter(Boolean).length, 1, JSON.stringify({ step, given, choices }));
          if (mixed && round === 1){
            // Inspect a wrong answer, release, then keep playing normally.
            const art = options.nth(matches.indexOf(false)).locator('.tile');
            await art.hover();
            await page.mouse.down();
            try { await page.locator('#info').waitFor({ state:'visible', timeout:5000 }); }
            finally { await page.mouse.up(); }
            assert.equal(await challenge.locator('.ch-option:disabled').count(), 0);
            assert.ok(await next.isHidden());
          }
          if (round === 1 && missFirst){
            if (!mixed) await shot('pair');
            const wrong = options.nth(matches.indexOf(false));
            await press(wrong);
            assert.match(await wrong.getAttribute('class'), /\bwrong\b/);
            assert.ok(await wrong.isDisabled());
            assert.ok(await next.isHidden());
            if (!mixed) await shot('retry');
          }
          if (round === 5 && index === 2) await shot('hand');
          const correct = options.nth(matches.indexOf(true));
          answers.push(choices[matches.indexOf(true)]);
          await press(correct);
          assert.match(await correct.getAttribute('class'), /\bright\b/);
          assert.equal(await challenge.locator('.ch-option.right').count(), 1);
          assert.equal(await challenge.locator('.ch-given .ch-placed').getAttribute('data-t'), await correct.getAttribute('value'));
          if (round === 5 && index === 2) await shot('solved');
          await press(next);
        }
        await page.locator('.challenge.ch-summary').waitFor();
        if (mixed){
          assert.equal(hosts.size, 3);
          assert.deepEqual(await challenge.locator('.ch-answers .tile').evaluateAll(tiles => tiles.map(t => +t.dataset.t)), answers);
          const labels = await challenge.locator('.ch-answers small').allTextContents();
          assert.deepEqual(labels, [missFirst ? '2 tries' : 'First try', ...Array(4).fill('First try')]);
          mixBest = Math.max(mixBest ?? 0, missFirst ? 4 : 5);
          const after = await profile();
          assert.equal(after.challengeMixBest, mixBest);
          assert.deepEqual(after.challengeBest, before.challengeBest);
          assert.deepEqual(after.cos, before.cos ?? { back:'table', wood:'walnut', lamp:'table' });
          assert.equal(await challenge.locator('.ch-equip').count(), 0);
          assert.ok(await challenge.evaluate(el => el.scrollHeight <= el.clientHeight + 1), 'Mix results overflowed');
          return;
        }
        best[index] = Math.max(best[index] ?? 0, missFirst ? 4 : 5);
        assert.deepEqual((await profile()).challengeBest, best);
        const equip = challenge.locator('button.ch-equip');
        if (await equip.getAttribute('aria-pressed') !== 'true') await press(equip);
        assert.equal(await equip.getAttribute('aria-pressed'), 'true');
        assert.equal((await profile()).cos.back, ['bamboo', 'sunset', 'orchid'][index]);
      }

      await checkMap();
      await shot('map');
      await press(challenge.locator('.ch-mix'));
      await playStage(null, width === 800);
      await shot('mix');
      if (width === 390){
        // Retry a new mix and keep the higher score from the previous run.
        await press(challenge.locator('.ch-replay'));
        await playStage(null, true);
      }
      await press(challenge.locator('.ch-map-btn'));
      await checkMap();
      await press(stage(0));
      if (width === 800){
        await playStage(0, true);
        await press(challenge.locator('.ch-continue'));
        await playStage(1, false);
        await press(challenge.locator('.ch-continue'));
        await playStage(2, false);
      } else {
        // Improve Bao's saved score after reload. A later miss must not lower it.
        await playStage(0, false);
        await press(challenge.locator('.ch-replay'));
        await playStage(0, true);
      }
      await shot('summary');
      await press(challenge.locator('.ch-map-btn'));
      await checkMap();
      await press(stage(2));
      await options.first().waitFor();
      assert.match(await challenge.locator('.ch-step').textContent(), /Round 1 of 5/i);
      assert.ok(await next.isHidden());
      if (width === 390) await playStage(2, false);
      await press(challenge.locator('.ch-close'));
      await challenge.waitFor({ state: 'hidden' });
      await page.locator('#hPlay').waitFor();
      assert.equal((await profile()).xp, 37);
      assert.deepEqual((await profile()).challengeBest, best);
      assert.deepEqual(await page.evaluate(() => eventsSeen), [['start']]);
      assert.deepEqual(errors, []);
      console.log(width + 'x' + height + ' Tile Challenge passed');
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
