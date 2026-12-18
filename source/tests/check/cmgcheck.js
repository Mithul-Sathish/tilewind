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
  for (const w of ['github.io', 'peerjs.com', 'PeerJS', 'mailto:', '@gmail', '?room=']) if (src.includes(w)) fail('file contains ' + w);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await (await b.newContext({ viewport: { width: 800, height: 600 } })).newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' || (m.type() === 'warning' && /https?:\/\//.test(m.text()))) errs.push(m.text()); });
  await p.addInitScript(() => { window.__cmg = []; window.cmgGameEvent = (...a) => __cmg.push(a.join(':')); window.cmgAdBreak = () => __cmg.push('ad'); });
  await p.goto('file://' + FILE);
  await p.waitForFunction(() => document.querySelector('#hPlay') && !document.querySelector('#boot'), null, { timeout: 240000 });
  await p.waitForTimeout(1000);
  // 2. no test hooks
  const hooks = await p.evaluate(() => ['TW_api', 'TW_state', 'TW_test', 'TW_net', 'TW_autotest', 'TW_V', 'TW_themes', 'TW_lesson', 'TW_dragdbg', 'Peer'].filter(k => k in window));
  if (hooks.length) fail('test hooks on the page: ' + hooks.join(', '));
  // 3. what a player can see: no Friends or Online, no address
  const seen = await p.evaluate(() => ({ friends: [...document.querySelectorAll('#hFriends, #hOnline')].some(e => e.offsetParent), text: document.body.innerText }));
  if (seen.friends) fail('a Friends or Online button is showing');
  if (/https?:|www\.|\.com\b|\.io\b|@/.test(seen.text)) fail('the title screen shows an address');
  // 4. The first Play opens the lesson. Only starting an actual match counts as a level.
  await p.click('#hPlay');
  await p.waitForSelector('[data-lskip]');
  await p.click('[data-lskip]');
  await p.waitForSelector('[data-kind]');
  const before = await p.evaluate(() => __cmg.slice());
  if (before.join(',') !== 'start') fail('expected only the load event before the match, got ' + before.join(', '));
  await p.click('[data-kind="casual"]');
  await p.waitForFunction(() => __cmg.includes('start:1'));
  await p.waitForTimeout(1000);
  const ev = await p.evaluate(() => __cmg.slice());
  if (ev.join(',') !== 'start,start:1') fail('wrong first match events: ' + ev.join(', '));
  note('events: ' + ev.join(', '));
  if (errs.length) fail('page errors: ' + errs.slice(0, 3).join(' | '));
  await b.close();
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.log('  FAIL ' + e.message.split('\n')[0]); process.exit(1); });
