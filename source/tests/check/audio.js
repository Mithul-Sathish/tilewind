// node tests/check/audio.js build/coolmath.html
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 600 }, reducedMotion: 'reduce', hasTouch: true });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.addInitScript(() => {
      if (!localStorage.getItem('tilewind.v1')) localStorage.setItem('tilewind.v1', JSON.stringify({
        settings: { musicOn: false, music: .45, sfxOn: false, sfx: .8 }
      }));
      // Tap the real output mix without replacing the device, clock or decoder.
      const probe = window.audioProbe = { starts: 0, plays: 0, sources: 0, loads: 0 };
      const source = AudioContext.prototype.createMediaElementSource;
      AudioContext.prototype.createMediaElementSource = function (media) {
        probe.sources++;
        probe.track = media;
        media.addEventListener('loadstart', () => probe.loads++);
        return source.call(this, media);
      };
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        probe.plays++;
        return play.call(this);
      };
      const connect = AudioNode.prototype.connect;
      AudioNode.prototype.connect = function (target, ...args) {
        const result = connect.call(this, target, ...args);
        if (target === this.context.destination && this.context instanceof AudioContext) {
          if (!probe.meter) {
            probe.context = this.context;
            probe.meter = this.context.createAnalyser();
            const data = new Float32Array(probe.meter.fftSize);
            probe.signal = () => {
              probe.meter.getFloatTimeDomainData(data);
              return data.some(v => Math.abs(v) > .00001);
            };
          }
          connect.call(this, probe.meter);
        }
        return result;
      };
      for (const type of [AudioBufferSourceNode, OscillatorNode]) {
        const start = type.prototype.start;
        type.prototype.start = function (...args) {
          if (this.context instanceof AudioContext) probe.starts++;
          return start.apply(this, args);
        };
      }
    });
    const ready = () => page.waitForFunction(() => document.querySelector('#hSet') && !document.querySelector('#boot'), null, { timeout: 240000 });
    const corner = key => page.locator('#screen-home [data-aud="' + key + '"]');
    const music = corner('musicOn'), sound = corner('sfxOn');
    const starts = () => page.evaluate(() => audioProbe.starts);
    const playing = () => page.waitForFunction(() => audioProbe.track?.paused === false && audioProbe.track.currentTime > 0 &&
      audioProbe.context?.state === 'running' && audioProbe.signal());
    const silent = () => page.waitForFunction(() => audioProbe.track.paused &&
      (audioProbe.context.state === 'suspended' || !audioProbe.signal()));
    const idle = () => page.evaluate(() => [audioProbe.starts, audioProbe.plays]);
    const ad = event => page.evaluate(name => document.dispatchEvent(new Event(name)), event);
    const volume = page.locator('[data-sl="music"]');

    await page.goto(pathToFileURL(process.argv[2]).href);
    await ready();
    assert.equal(await music.getAttribute('aria-pressed'), 'false');
    assert.equal(await sound.getAttribute('aria-pressed'), 'false');
    await page.click('#hSet');
    assert.deepEqual(await idle(), [0, 0], 'A muted first tap started audio');
    await volume.fill('0.25');
    await playing();
    assert.equal(await starts(), 0, 'The recording should not schedule synthesized voices');
    assert.ok(await page.evaluate(() => audioProbe.track instanceof HTMLAudioElement && audioProbe.track.loop));
    assert.equal(await sound.getAttribute('aria-pressed'), 'false');
    await page.reload();
    await ready();
    assert.deepEqual(await idle(), [0, 0], 'Playback started before a user gesture');
    assert.equal(await music.getAttribute('aria-pressed'), 'true');
    await page.tap('#hSet');
    assert.equal(await volume.inputValue(), '0.25');
    await playing();

    // Cross the actual loop point with effects muted. The new opening must
    // come through the original music source without another user gesture.
    await page.evaluate(() => {
      const song = audioProbe.track;
      song.currentTime = song.duration - .6;
    });
    await page.waitForFunction(() => {
      const song = audioProbe.track;
      return !song.seeking && !song.paused && song.currentTime > .3 &&
        song.currentTime < song.duration / 2 && audioProbe.signal();
    });
    assert.deepEqual(await page.evaluate(() => [audioProbe.sources, audioProbe.starts]), [1, 0]);

    await ad('adBreakStart');
    await page.waitForFunction(() => audioProbe.context.state === 'suspended' && audioProbe.track.paused);
    const snapshot = () => page.evaluate(() => [audioProbe.context.currentTime, audioProbe.starts, audioProbe.plays]);
    const frozen = await snapshot();
    // A settings change would normally play a confirmation sound.
    await page.click('[data-key="sfxOn"] [data-v="true"]');
    await page.click('[data-key="sfxOn"] [data-v="false"]');
    assert.deepEqual(await snapshot(), frozen, 'Audio ran during the ad');
    await ad('adBreakComplete');
    await page.waitForFunction(t => audioProbe.context.currentTime > t + .1, frozen[0]);
    await playing();

    await page.click('.book [data-close]');
    await music.click();
    assert.equal(await music.getAttribute('aria-pressed'), 'false');
    await silent();
    await music.click();
    await playing();
    assert.deepEqual(await page.evaluate(() => [audioProbe.sources, audioProbe.starts]), [1, 0]);
    assert.ok(await page.evaluate(() => audioProbe.loads <= 1), 'Toggling music reloaded the track');
    await music.click();
    await silent();
    const muted = await starts();
    await sound.click();
    assert.ok(await starts() > muted, 'Enabling effects did not play the confirmation sound');
    assert.ok(await page.evaluate(() => audioProbe.track.paused), 'Sound effects restarted the music');
    await sound.click();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('tilewind.v1')).settings);
    assert.deepEqual([saved.musicOn, saved.sfxOn, saved.music], [false, false, .25]);
    await page.click('#hSet');
    await volume.fill('0.3');
    await playing();
    await volume.fill('0');
    await silent();
    assert.equal(await music.getAttribute('aria-pressed'), 'false');
    await page.reload();
    await ready();
    await page.tap('#hSet');
    assert.equal(await volume.inputValue(), '0');
    assert.deepEqual(await idle(), [0, 0], 'Zero volume was lost on reload');
    await page.click('[data-key="musicOn"] [data-v="true"]');
    await playing();
    assert.deepEqual(errors, []);
    console.log('Audio passed. Music and effects are independent, settings persist and ad breaks pause playback.');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
