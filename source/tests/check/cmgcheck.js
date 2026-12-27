// The Coolmath build: no test hooks, no links or addresses, no Friends or Online, and Coolmath's start events fire.
// node cmgcheck.js path/to/coolmath.html      (exit 0 = pass)
const { chromium } = require('playwright');
const fs = require('fs');
const FILE = process.argv[2];
const fails = [], note = s => console.log('  ' + s), fail = s => { fails.push(s); console.log('  FAIL ' + s); };
(async () => {
  // 1. the file itself: no address a player could see or follow (three.js keeps two links in console warnings, and SVG needs its namespace)
  const src = fs.readFileSync(FILE, 'utf8');
  const urls = (src.match(/https?:\/\/[a-zA-Z0-9./_-]+/g) || []).filter(u => !/^http:\/\/www\.w3\.org\/|^https:\/\/(threejs\.org|discourse\.threejs\.org)\//.test(u));
  if (urls.length) fail('addresses in the file: ' + [...new Set(urls)].slice(0, 5).join(' '));
  if (/wss?:\/\//i.test(src)) fail('a WebSocket address is present in the file');
  for (const w of ['github.io', 'peerjs.com', 'PeerJS', 'mailto:', '@gmail', '?room=', 'tilewind.net', 'WebSocket']) if (src.includes(w)) fail('file contains ' + w);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await (await b.newContext({ viewport: { width: 800, height: 600 } })).newPage(); const errs = [];
  p.on('websocket', () => fail('the game opened a WebSocket'));
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' || (m.type() === 'warning' && /https?:\/\//.test(m.text()))) errs.push(m.text()); });
  await p.addInitScript(() => { window.__cmg = []; window.cmgGameEvent = (...a) => __cmg.push(a.join(':')); window.cmgAdBreak = () => __cmg.push('ad'); });
  await p.goto('file://' + FILE);
  await p.waitForFunction(() => document.querySelector('#hPlay') && !document.querySelector('#boot'), null, { timeout: 240000 });
  await p.waitForTimeout(1000);
  // 2. Check every Tilewind export, including non-enumerable properties.
  const checkHooks = async () => {
    const hooks = await p.evaluate(() => Object.getOwnPropertyNames(window)
      .filter(k => k.startsWith('TW_') || k === 'TWprog' || k === 'Peer'));
    if (hooks.length) fail('test hooks on the page: ' + hooks.join(', '));
  };
  await checkHooks();
  // A host can define arbitrary properties. No gameplay code should consult
  // its test switches, log sounds to it or accept its renderer overrides.
  const inputs = ['TW_fast', 'TW_holdMs', 'TW_coached', 'TW_kind', 'TW_feed', 'TW_shy',
    'TW_v8ai', 'TW_sndLog', 'TW_atlas', 'TW_chars', 'TW_auto', 'TW_gpu'];
  await p.evaluate(names => {
    window.__touches = new Set();
    for (const key of names) Object.defineProperty(window, key, {
      configurable: true,
      get(){ __touches.add(key); return true; },
      set(){ __touches.add(key); }
    });
  }, inputs);
  // 3. Even hidden multiplayer controls or an unused network token are out of place.
  const checkOffline = async () => {
    const state = await p.evaluate(() => ({
      buttons: document.querySelectorAll('#hFriends, #hOnline').length,
      stored: localStorage.getItem('tilewind.net') !== null
    }));
    if (state.buttons) fail('a Friends or Online button is present');
    if (state.stored) fail('network state saved in localStorage');
  };
  await checkOffline();
  const text = await p.evaluate(() => document.body.innerText);
  if (/https?:|wss?:|www\.|\.com\b|\.io\b|@/.test(text)) fail('the title screen shows an address');
  // Both weekly goals and records used to depend on networking state.
  await p.click('#hRank');
  await p.click('.book [data-tab="records"]');
  await p.waitForSelector('.book .recs');
  await p.click('.book [data-close]');
  // 4. The first Play opens the lesson. Only starting an actual match counts as a level.
  await p.click('#hPlay');
  await p.waitForSelector('[data-lskip]');
  await p.click('[data-lskip]');
  await p.waitForSelector('[data-kind]');
  const before = await p.evaluate(() => __cmg.slice());
  if (before.join(',') !== 'start') fail('expected only the load event before the match, got ' + before.join(', '));
  await p.click('[data-kind="casual"]');
  await p.waitForFunction(() => __cmg.includes('start:1'));
  // Exercise a real turn in the shipped build without any debug API.
  await p.click('#handcard button');
  await p.waitForFunction(() => document.querySelectorAll('#hand [data-id][tabindex="0"]').length === 14,
    null, { timeout: 90000 });
  await p.keyboard.press('ArrowRight');
  await p.keyboard.press('Enter');
  const selected = await p.evaluate(() => document.querySelectorAll('#hand [aria-selected="true"]').length);
  if (selected !== 1) fail('the first rack selection did not reach the game');
  await checkOffline();
  const ev = await p.evaluate(() => __cmg.slice());
  if (ev.join(',') !== 'start,start:1') fail('wrong first match events: ' + ev.join(', '));
  note('events: ' + ev.join(', '));
  const touched = await p.evaluate(names => {
    for (const key of names) delete window[key];
    return [...__touches];
  }, inputs);
  if (touched.length) fail('game touched host globals: ' + touched.join(', '));
  await checkHooks();
  if (errs.length) fail('page errors: ' + errs.slice(0, 3).join(' | '));
  await b.close();
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.log('  FAIL ' + e.message.split('\n')[0]); process.exit(1); });
