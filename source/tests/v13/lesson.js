// Plays the lesson and the guided first hand as a human (real taps), screenshots each moment, logs all text.
const { chromium } = require('playwright');
const [,, FILE, OUT, W = '1366', H = '768', PHONE = '', MORE = ''] = process.argv;
const fs = require('fs'); fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: +W, height: +H }, deviceScaleFactor: 1, hasTouch: !!PHONE, isMobile: !!PHONE });
  const p = await ctx.newPage(); p.setDefaultTimeout(120000); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  const log = []; let shot = 0;
  const measure = label => p.evaluate(label => TW_api.V.prof.start(label, false), label);
  const report = async label => {
    const frames = await p.evaluate(() => TW_api.V.prof.stop().map(f => f.raw).slice(1));
    if (frames.length) {
      const sorted = frames.sort((a, b) => a - b);
      log.push(`[${label}] ${frames.length} frames, median ${Math.round(sorted[sorted.length >> 1])} ms, max ${Math.round(sorted.at(-1))} ms`);
    }
  };
  const snap = async name => { await p.screenshot({ path: `${OUT}/${String(++shot).padStart(2, '0')}-${name}.png` }); };
  const tap = async (x, y) => PHONE ? p.touchscreen.tap(x, y) : p.mouse.click(x, y);
  const text = () => p.evaluate(() => { const l = document.querySelector('#lesson .lbody:not(.leaving)'); const c = document.querySelector('#callout:not([hidden]) p'); const co = document.querySelector('#coach'); const w = document.querySelector('#actions .whyline');
    return { lesson: l ? [...l.querySelectorAll('.le,h2,p')].map(e => e.textContent.trim()).join(' | ') : '', callout: c ? c.textContent : '', coach: co ? co.textContent.trim() : '', why: w ? w.textContent : '' }; });
  const note = async tag => { const t = await text(); log.push(`[${tag}] ` + JSON.stringify(t)); };
  const checkOutline = async (area, expected) => {
    const actual = await p.evaluate(area => {
      const tiles = area === 'rack' ? [...TW_V.hand.values()] : TW_V.tiles;
      return tiles.filter(t => t.g.visible && t.rim.visible).map(t => t.t).sort((a,b) => a-b);
    }, area);
    if (actual.join() !== expected.join()) throw new Error(`${area} outlines: expected ${expected}, got ${actual}`);
  };
  const tapLay = async pred => { const xy = await p.evaluate(src => { const f = eval(src); const S = TW_state(); const L = S.lay.find(f); if (!L) return null; return TW_api.V.tileXY(L.id); }, pred); if (!xy) throw new Error('no lay tile ' + pred); await tap(xy.x, xy.y - 4); await p.waitForTimeout(700); };
  const tapHand = async (t, twice = true) => { const xy = await p.evaluate(t => { const S = TW_state(); const x = S.players[0].hand.find(h => h.t === t); return x ? TW_api.V.handXY(x.id) : null; }, t); if (!xy) throw new Error('no hand tile ' + t); await tap(xy.x, xy.y); await p.waitForTimeout(350); if (twice){ await tap(xy.x, xy.y); await p.waitForTimeout(600); } };
  const next = async () => { await p.waitForTimeout(400); const bt = await p.$('#lesson .lbody:not(.leaving) [data-lnext]'); const dis = await bt.isDisabled(); if (dis) throw new Error('Next disabled'); const r = await bt.boundingBox(); await tap(r.x + r.width / 2, r.y + r.height / 2); await p.waitForTimeout(1500); };
  const fit = async tag => { const r = await p.evaluate(() => { const S = TW_state(), c = document.querySelector('#lesson').getBoundingClientRect().bottom; const tops = (S.lay || []).map(L => { const q = TW_api.V.tileXY(L.id); return q ? q.y : 9999; }); return { card: Math.round(c), tileCentreMin: Math.round(Math.min(...tops, 9999)) }; }); log.push(`[fit ${tag}] ` + JSON.stringify(r)); if (r.tileCentreMin < r.card + 15) log.push('  !! OVERLAP ' + tag); };
  const step = async n => { await p.waitForFunction(n => window.TW_lesson && TW_lesson() && TW_lesson().def.n === n, n, { timeout: 20000 }); await p.waitForTimeout(1600); await note('step' + n); await fit('step' + n); };
  // Observe the SDK through the whole lesson, including the guided hand and its results.
  await p.addInitScript(() => {
    window.__events = [];
    window.cmgGameEvent = (...args) => __events.push(args.join(':'));
    window.cmgAdBreak = () => __events.push('ad');
  });
  await p.goto('file://' + FILE); await p.waitForFunction(() => window.TW_ready, null, { timeout: 240000 });
  await p.waitForTimeout(1200);
  const GAME = process.env.GAME;
  if (GAME) await p.evaluate(() => { const P = TW_api.profile; P.asked = true; P.tut = true; P.lessonDone = true; P.intro = 1; Object.assign(TW_api.settings, { coach: 2, helpers: true, calls: 'guided', difficulty: 0, big: true, length: 1 }); TW_api.save(); });
  const pb = await (await p.$('#hPlay')).boundingBox(); await tap(pb.x + pb.width / 2, pb.y + pb.height / 2);
  if (!GAME){
  await step(1); await snap('l1'); await tapLay('L => L.t === 0'); await note('l1-wrong'); await snap('l1-wrong'); await checkOutline('table', [0,1,2]); await tapLay('L => L.t === 27'); await note('l1-ok'); await fit('l1-ok'); await snap('l1-ok'); await checkOutline('table', [27,27]); await next();
  await step(2); await snap('l2'); await tapLay('L => L.t === 9'); await note('l2-wrong'); await tapLay('L => L.t === 13'); await note('l2-ok'); await next();
  await step(3); await snap('l3'); await tapLay('L => L.t === 21'); await note('l3-wrong'); await tapLay('L => L.t === 18'); await note('l3-mid'); await tapLay('L => L.t === 24'); await note('l3-ok'); await snap('l3-ok'); await next();
  await step(4); await snap('l4'); await tapLay('L => L.t === 5'); await note('l4-wrong'); await snap('l4-wrong'); await tapLay('L => L.t === 3'); await note('l4-mid'); await tapLay('L => L.t === 7'); await note('l4-ok'); await fit('l4-ok'); await snap('l4-ok'); await next();
  await step(5); await snap('l5'); await tapLay('L => L.t === 14'); await note('l5-1'); await tapLay('L => L.t === 23'); await tapLay('L => L.t === 5'); await note('l5-ok'); await snap('l5-ok'); await next();
  await step(6); await snap('l6'); await tapLay('L => L.t === 31 && !L.held'); await note('l6-wrong');
  await tapLay('L => !L.held && L.t === TW_lesson().def.targets[TW_lesson().def.k]'); await note('l6-mid'); await p.waitForTimeout(1200); await tapLay('L => !L.held && L.t === TW_lesson().def.targets[TW_lesson().def.k]'); await note('l6-ok'); await snap('l6-ok'); await next();
  await step(7); await snap('l7'); await tapLay('L => L.t === 8'); await note('l7-kong'); await tapLay('L => L.cand && L.t === 15'); await note('l7-wrong'); await tapLay('L => L.cand && L.t === 24'); await note('l7-ok'); await fit('l7-ok'); await snap('l7-ok'); await next();
  await step(8); await snap('l8'); await tapLay('L => L.wall'); await p.waitForTimeout(900); await note('l8-drew'); await fit('l8-drew'); await snap('l8-drew');
  await tapHand(0); await note('l8-wrongthrow'); await snap('l8-wrongthrow'); await tapHand(29); await p.waitForTimeout(1500); await note('l8-ok'); await snap('l8-ok'); await next();
  await step(9); await p.waitForFunction(() => document.querySelector('#actions .call.k-chow'), null, { timeout: 15000 }); await p.waitForTimeout(800); await note('l9-claim'); await snap('l9-claim'); await checkOutline('rack', [12,13]);
  let c = await (await p.$('#actions .call.k-chow')).boundingBox(); await tap(c.x + c.width / 2, c.y + c.height / 2); await p.waitForTimeout(1600); await note('l9-ok'); await snap('l9-ok'); await checkOutline('rack', []); await next();
  await step(10); await p.waitForFunction(() => document.querySelector('#actions .call.k-win'), null, { timeout: 15000 }); await p.waitForTimeout(800); await note('l10-claim'); await snap('l10-claim'); await checkOutline('rack', [31,31]);
  c = await (await p.$('#actions .call.k-win')).boundingBox(); await tap(c.x + c.width / 2, c.y + c.height / 2); await p.waitForTimeout(1600); await note('l10-ok'); await snap('l10-ok'); await measure('transition'); await next();
  await p.waitForFunction(() => TW_state()?.mode === 'tut' && TW_state().ui.mode === 'read', null, { timeout: 60000 });
  await report('transition');
  // the guided first hand
  for (let k = 0; k < 300; k++){
    const st = await p.evaluate(() => { const S = TW_state(); return { mode: S && S.ui && S.ui.mode, slip: !!document.querySelector('.slip'), tut: S && S.mode }; });
    if (st.slip){ await p.waitForFunction(() => document.querySelector('.slip .ln.tot:not(.wait)'), null, { timeout: 60000 }).catch(() => {}); await p.waitForTimeout(1500); await snap('slip-tut'); await note('slip'); log.push('[slip] ' + await p.evaluate(() => document.querySelector('.slip').innerText.replace(/\n+/g, ' | '))); break; }
    if (st.mode === 'read'){ await p.waitForTimeout(500); await note('tut-read'); await snap('tut-read'); const m = await p.$('#callout [data-more]'); const r = await m.boundingBox(); await tap(r.x + r.width / 2, r.y + r.height / 2); await p.waitForTimeout(700); continue; }
    if (st.mode === 'claim'){ await p.waitForTimeout(900); await note('tut-claim'); await snap('tut-claim'); const pung = await p.isVisible('#actions .call.k-pung'); if (pung){ await checkOutline('rack', [31,31]); await measure('pung'); } const m = await p.$('#actions .call'); const r = await m.boundingBox(); await tap(r.x + r.width / 2, r.y + r.height / 2); await p.waitForTimeout(900); if (pung) await report('pung'); continue; }
    if (st.mode === 'discard'){ await p.waitForTimeout(900); await note('tut-turn'); await snap('tut-turn');
      const w = await p.$('#actions .call.k-win'); if (w){ const r = await w.boundingBox(); await tap(r.x + r.width / 2, r.y + r.height / 2); await p.waitForTimeout(900); continue; }
      const t = await p.evaluate(() => { const S = TW_state(); return S.players[0].hand.find(h => h.id === S.ui.only).t; }); await tapHand(t); continue; }
    await p.waitForTimeout(400);
  }
    if (!await p.$('.slip')) throw new Error('Guided hand did not reach the result card');
    const events = await p.evaluate(() => __events);
    if (process.env.CHECK_CMG && events.join(',') !== 'start') throw new Error('Unexpected tutorial events: ' + events.join(', '));
    if (process.env.CHECK_CMG && !MORE){
      await p.click('.slip .prime');
      await p.click('[data-kind="new"]');
      await p.waitForSelector('#handcard button');
      const first = await p.evaluate(() => __events);
      if (first.join(',') !== 'start,start:1') throw new Error('Wrong events after guided hand: ' + first.join(', '));
    }
  }
  if (MORE){
    if (!GAME){
      await p.click('.slip .prime');
      await p.click('[data-kind="new"]');
      await p.click('#handcard button');
    }
    await p.waitForFunction(() => { const S = TW_state(); return S && S.ui && S.ui.mode === 'read'; }, null, { timeout: 60000 }); await p.waitForTimeout(800); await note('intro1'); await snap('intro1');
    const m = await p.$('#callout [data-more]'); const rr = await m.boundingBox(); await tap(rr.x + rr.width / 2, rr.y + rr.height / 2);
    let claims = 0;
    for (let k = 0; k < 900; k++){
      const st = await p.evaluate(() => { const S = TW_state(); return { mode: S && S.ui && S.ui.mode, slip: !!document.querySelector('.slip') }; });
      if (st.slip){ await p.waitForFunction(() => !document.querySelector('.slip .ln.tot.wait'), null, { timeout: 60000 }).catch(() => {}); await p.waitForTimeout(1500); await snap('slip-play'); log.push('[slip2] ' + await p.evaluate(() => document.querySelector('.slip').innerText.replace(/\n+/g, ' | '))); break; }
      if (st.mode === 'claim'){ claims++; await p.waitForTimeout(900); await note('claim'); if (claims <= 4) await snap('claim' + claims); const m = await p.$('#actions .call.k-pass'); const r = await m.boundingBox(); await tap(r.x + r.width / 2, r.y + r.height / 2); await p.waitForTimeout(700); continue; }
      if (st.mode === 'discard'){ await p.waitForTimeout(500); await note('turn'); if (k < 30 && claims === 0 && !fs.existsSync(`${OUT}/turnshot`)){ fs.writeFileSync(`${OUT}/turnshot`, ''); await snap('turn'); }
        const xy = await p.evaluate(() => { const c = TW_test.analyzeDiscards(0, {}); const id = TW_test.pickDiscardTile(0, c[0].t); return TW_api.V.handXY(id); }); if (!xy){ await p.waitForTimeout(500); continue; } await tap(xy.x, xy.y); await p.waitForTimeout(300); await tap(xy.x, xy.y); await p.waitForTimeout(600); continue; }
      await p.waitForTimeout(400);
    }
  }
  fs.writeFileSync(OUT + '/log.txt', log.join('\n') + '\nERRORS: ' + (errs.join(' | ') || 'none'));
  console.log('done; errors:', errs.join(' | ') || 'none');
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
