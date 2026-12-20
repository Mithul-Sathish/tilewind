// node tests/check/challenge.js build/coolmath.html [screenshot-directory]
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 600 }, hasTouch: true, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.addInitScript(() => {
      localStorage.setItem('tilewind.v1', JSON.stringify({ xp: 37 }));
      window.eventsSeen = [];
      window.cmgGameEvent = (...args) => eventsSeen.push(args);
      window.cmgAdBreak = () => eventsSeen.push(['ad']);
    });
    await page.goto(pathToFileURL(process.argv[2]).href);
    await page.waitForFunction(() => document.querySelector('#hChallenge') && !document.querySelector('#boot'), null, { timeout: 240000 });
    for (const [width, height] of [[800, 600], [390, 844]]){
      await page.setViewportSize({ width, height });
      const press = locator => width === 390 ? locator.tap() : locator.click();
      const shot = async tag => {
        if (process.argv[3]) await page.screenshot({ path: process.argv[3] + '/challenge-' + width + '-' + tag + '.png' });
      };
      await press(page.locator('#hChallenge'));
      const challenge = page.locator('.challenge');
      const next = challenge.locator('.ch-next');
      const options = challenge.locator('button.ch-option');
      const step = challenge.locator('.ch-step');
      for (let round = 1; round <= 5; round++){
        await options.first().waitFor();
        assert.equal((await step.innerText()).trim().toLowerCase(), 'round ' + round + ' of 5');
        assert.equal(await options.count(), 3);
        assert.ok(await next.isHidden());
        let order = [0, 1, 2];
        if (round === 1){
          // The pair has an independent answer. Try a different tile first, then the match.
          const given = await challenge.locator('.ch-given .tile[data-t]').getAttribute('data-t');
          const choices = await options.locator('.tile[data-t]').evaluateAll(tiles => tiles.map(t => t.dataset.t));
          assert.equal(choices.length, 3);
          const correct = choices.indexOf(given);
          const wrong = choices.findIndex(t => t !== given);
          assert.ok(correct >= 0 && wrong >= 0);
          order = [wrong, correct];
          await shot('pair');
        }
        for (const i of order){
          const option = options.nth(i);
          await press(option);
          if (await challenge.locator('.ch-option.right').count()){
            assert.match(await option.getAttribute('class'), /\bright\b/);
            if (round === 1) assert.equal(i, order[1]);
            break;
          }
          assert.match(await option.getAttribute('class'), /\bwrong\b/);
          assert.ok(await option.isDisabled());
          assert.ok(await next.isHidden());
          if (round === 1) await shot('retry');
        }
        assert.equal(await challenge.locator('.ch-option.right').count(), 1);
        await press(next);
      }
      await challenge.locator('.ch-home').waitFor();
      await shot('summary');
      await press(challenge.locator('.ch-replay'));
      await options.first().waitFor();
      assert.match(await step.innerText(), /round 1 of 5/i);
      assert.equal(await challenge.locator('.ch-option:is(.wrong,.right,:disabled)').count(), 0);
      assert.ok(await next.isHidden());
      await press(challenge.locator('.ch-close'));
      await challenge.waitFor({ state: 'hidden' });
      await page.locator('#hPlay').waitFor();
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('tilewind.v1')).xp), 37);
      assert.deepEqual(await page.evaluate(() => eventsSeen), [['start']]);
      assert.deepEqual(errors, []);
      console.log(width + 'x' + height + ' Tile Challenge passed');
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
