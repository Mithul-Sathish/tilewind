// node tests/check/daily.js source/build/test.html (or the Coolmath debug build)
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 600 }, timezoneId: 'UTC', reducedMotion: 'reduce' });
    const errors = [];
    const shot = async name => {
      if (!process.argv[3]) return;
      // Let the result or title enter naturally. Forcing all CSS animations to
      // finish during capture can interrupt the browser's frame on a replay.
      await page.waitForFunction(() => !document.getAnimations().some(a =>
        a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime)));
      await page.screenshot({ timeout: 120000, path: process.argv[3] + '/' + name + '.png' });
    };
    page.on('pageerror', e => errors.push(e.message));
    // This daily deal gives Kai a winning hand if the first throw is the 7 of Dots.
    const date = '2062-03-29';
    await page.clock.setFixedTime(new Date(date + 'T12:00:00Z'));
    await page.addInitScript(() => {
      if (!localStorage.getItem('tilewind.v1')) localStorage.setItem('tilewind.v1', JSON.stringify({ tut: true, kind: 'casual', asked: true }));
    });
    await page.goto(pathToFileURL(process.argv[2]).href);
    await page.waitForFunction(() => window.TW_ready && !document.querySelector('#boot'), null, { timeout: 240000 });
    const daily = page.locator('#hDaily');
    assert.equal(await daily.locator('b span').textContent(), 'Play');
    await shot('daily-start');
    await daily.click();

    const result = page.locator('.slip .daily-result');
    const again = page.locator('.slip [data-r="again"]');
    let opening;
    async function attempt(type, expected, best){
      await page.waitForFunction(() => TW_state()?.mode === 'daily' && TW_state().ui.mode === 'discard');
      const deal = await page.evaluate(() => {
        const s = TW_state();
        return { hands: s.players.map(p => p.hand), flowers: s.players.map(p => p.flowers), wall: s.wall };
      });
      assert.equal(deal.hands[0].length, 14);
      if (opening) assert.deepEqual(deal, opening, 'Replay changed the starting tiles');
      else opening = deal;

      await page.evaluate(t => {
        const s = TW_state(), tile = s.players[0].hand.find(x => x.t === t);
        if (!tile) throw new Error('Missing opening choice ' + t);
        // For the alternative throw, simulate an exhausted wall so the game resolves
        // a draw immediately. The normal game loop still scores and saves each hand.
        if (t !== 15) s.wall.length = 0;
        s.ui.resolve({ type: 'discard', id: tile.id });
      }, type);
      await result.waitFor();
      assert.equal(await result.locator('strong').textContent(), expected);
      assert.match(await result.textContent(), type === 15 ? /7 of Dots first/ : /East Wind first/);
      assert.equal(await again.textContent(), 'Try the same tiles');
      const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('tilewind.v1')));
      assert.equal(saved.daily[date], best);
      assert.equal(saved.dailyDays, 1);
    }

    await attempt(15, 'Your first score today is -80 points.', -80);
    await shot('daily-result');
    await again.click();
    await attempt(27, 'Your best today went from -80 to 0 points!', 0);
    await page.click('.slip [data-r="home"]');
    await daily.waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await shot('daily-replay');
    assert.equal(await daily.locator('b span').textContent(), 'Replay');
    assert.match(await daily.textContent(), /best today is 0 points/);
    await daily.click();
    await attempt(15, 'Your best today is still 0 points.', 0);
    await again.click();
    await attempt(27, 'You matched your best today with 0 points!', 0);
    await shot('daily-phone');
    assert.deepEqual(errors, []);
    console.log('Daily Hand passed: same deal, alternate throws, saved best and both replay paths.');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
