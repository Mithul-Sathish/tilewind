/* =========================================================
   THE MATCH: who acts when, how long it takes, and what happens around a
   hand. Dealing, claiming and scoring call the same rule functions as
   before; nothing here decides what a hand is worth.
   ========================================================= */
/* three paces. Normal is the default: an opponent's whole turn, from one discard to the next, takes about a second.
   Turns are timed by the clock: a slow machine never makes the others wait for a tile to finish landing. */
const PACE = {
  relaxed: { think: [350, 850], hold: 420, f: 1.15, window: 1700 },
  normal:  { think: [220, 480],  hold: 200, f: .9,   window: 1250 },
  fast:    { think: [170, 380],  hold: 110, f: .65,  window: 900 }
};
const pace = () => PACE[S && S.mode === 'net' ? S.netPace : settings.pace] || PACE.normal;
function speed(){ return autotest ? 0 : pace().f; }
function sleep(ms){
  const my = token;
  return new Promise((res, rej) => setTimeout(() => (my === token ? res() : rej(ABORT)), ms * speed()));
}
function shuffle(a){ for (let i = a.length - 1; i > 0; i--){ const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

function newMatch(opts = {}){
  handCard.cancel?.();
  token++;
  const mode = opts.mode || 'play', teaching = mode === 'play' && profile.intro >= 1 && profile.intro <= 2;
  const want = mode === 'daily' || mode === 'weekly' || mode === 'net' ? 1 : mode === 'tut' || teaching ? 0 : settings.difficulty, diff = Math.min(want, 2);
  if (mode !== 'net') V.resetTypes(); // solo tiles keep their fixed ids; a table with friends deals fresh ids every hand
  S = {
    mode, diff,
    players: [0,1,2,3].map(i => ({
      name: i && mode !== 'net' && typeof charOf === 'function' ? charOf(i).short : SEAT[i].name, style: i === 0 ? 'you' : want === 3 ? ['', 'careful', 'flush', 'quick'][i] : STYLES[diff].id,
      isHuman: i === 0 && !autotest, score: 1000, hand: [], melds: [], discards: [], flowers: [], drawnId: null
    })),
    dealer: 0, handNo: 0, totalHands: mode === 'play' ? settings.length : 1, wall: [], turn: 0,
    lastDiscard: null, ui: {}, selected: null, matchXp: 0, rank0: typeof rankInfo === 'function' && rankInfo().i, started: Date.now(), hintId: null,
    fed: [], fedBy: [], rs: null, wasReady: false, say: null, callout: null, recent: [], newest: null, order: null, claimWin: null
  };
}
function allTiles(){
  const w = []; let id = 0;
  for (let t = 0; t < 34; t++) for (let k = 0; k < 4; k++) w.push({ id: id++, t });
  for (let t = 34; t < 42; t++) w.push({ id: id++, t });
  return w;
}
/* the guided first hand: a real deal, arranged so the lesson comes out right */
function tutWall(){
  const all = allTiles(), take = t => all.splice(all.findIndex(x => x.t === t), 1)[0];
  const mine = [0,1,2,12,13,14,31,31,24,25,27,27,30].map(take);
  const script = [29, 31, 28, 33, 30, 23].map(take); // West for you, Red from the right, three quiet tiles, then 6 Bamboo
  const flowers = all.filter(x => x.t >= 34), rest = shuffle(all.filter(x => x.t < 34));
  const w = [];
  for (let i = 0; i < 52; i++) w.push(i % 4 === 0 ? mine[i / 4] : rest.pop());
  return w.concat(script, shuffle(rest.concat(flowers)));
}
/* a new player's table on Easy: of a few honest shuffles, deal the one that gives you the best start.
   Every tile is still dealt from a real shuffle; the rules and the other seats are untouched. */
function kinderWall(){
  // judged on your 13 starting tiles and on your next 6 draws, so the start is good and the first few turns help
  const tries = window.TW_kind != null ? window.TW_kind : 8, me = (4 - S.dealer) % 4;
  let best = null, bestSc = 1e9;
  for (let k = 0; k < tries; k++){
    const w = shuffle(allTiles()), c = new Array(34).fill(0);
    for (let r = 0; r < 13; r++){ const x = w[r * 4 + me]; if (x.t < 34) c[x.t]++; }
    const sh0 = shanten(c, 0);
    for (let d = 0; d < 6; d++){ const x = w[52 + me + 4 * d]; if (x && x.t < 34) c[x.t]++; }
    const sc = sh0 + shanten(c, 0) * .8;
    if (sc < bestSc){ bestSc = sc; best = w; }
  }
  return best || shuffle(allTiles());
}
function setupHand(){
  S.rs = S.mode === 'daily' ? hashStr('daily' + dayKey()) | 0 : S.mode === 'weekly' ? weeklySeed() : (Math.random() * 4294967296) | 0;
  S.wall = S.mode === 'tut' ? tutWall() : gentleTable() ? kinderWall() : shuffle(allTiles());
  if (S.mode === 'net'){ NET.shuffleIds(S.wall); S.dealId = crypto.getRandomValues(new Uint32Array(2)).join('-'); S.fedBy = []; }
  S.slot = new Map(S.wall.map((x, i) => [x.id, i])); S.slotKey = (S.slotKey || 0) + 1; S.reveal = null; S.groups = null; S.revealN = 0;
  for (const p of S.players){ p.hand = []; p.melds = []; p.discards = []; p.flowers = []; p.drawnId = null; }
  S.dealt = new Map(); let di = 0;
  for (let r = 0; r < 13; r++) for (let k = 0; k < 4; k++){ const x = S.wall.shift(); S.dealt.set(x.id, di++); S.players[(S.dealer + k) % 4].hand.push(x); }
  for (let k = 0; k < 4; k++){
    const p = S.players[(S.dealer + k) % 4];
    let f; while ((f = p.hand.findIndex(x => x.t >= 34)) >= 0){ p.flowers.push(p.hand.splice(f, 1)[0]); const r = drawTile(p, true); if (r){ S.dealt.set(r.id, di++); p.hand.push(r); } }
    sortTiles(p.hand);
  }
  S.roundWind = Math.floor(S.handNo / 4) % 4;
  S.lastDiscard = null; S.turn = S.dealer; S.ui = {}; S.selected = null; S.hintId = null;
  S.fed = []; S.wasReady = false; S.say = null; S.sayQ = []; S.react = {}; S.callout = null; S.warned = null; S.tutStep = 0; S.everReady = false; S.introShown = false;
  S.recent = []; S.newest = null; S.claimWin = null; S.order = sortedIds(S.players[0].hand); S.fresh = [];
}

/* ---------------- saving: a match is always exactly where you left it ---------------- */
function saveResume(loop){
  if (autotest || S.mode !== 'play') return;
  const o = { v:2, loop, dealer:S.dealer, handNo:S.handNo, totalHands:S.totalHands, diff:S.diff, matchXp:S.matchXp, rank0:S.rank0, wall:S.wall, roundWind:S.roundWind,
    slot:[...S.slot], rs:S.rs, fed:S.fed, lastDiscard:S.lastDiscard, newest:S.newest, wasReady:S.wasReady, everReady:S.everReady, introShown:S.introShown,
    dealt:loop.opening ? [...S.dealt] : undefined, elapsed: Date.now() - S.started, order:S.order, recent:S.recent,
    players: S.players.map(p => ({ name:p.name, style:p.style, score:p.score, hand:p.hand, melds:p.melds, discards:p.discards, flowers:p.flowers, drawnId:p.drawnId })) };
  try { localStorage.setItem(RKEY, JSON.stringify(o)); } catch(e){}
}
function saveBetween(){
  if (autotest || S.mode !== 'play') return;
  const o = { v:2, next:true, dealer:(S.dealer + 1) % 4, handNo:S.handNo + 1, totalHands:S.totalHands, diff:S.diff, matchXp:S.matchXp, rank0:S.rank0, elapsed: Date.now() - S.started,
    players: S.players.map(p => ({ name:p.name, style:p.style, score:p.score })) };
  try { localStorage.setItem(RKEY, JSON.stringify(o)); } catch(e){}
}
function clearResume(){ try { localStorage.removeItem(RKEY); } catch(e){} }
function peekResume(){
  const r = load(RKEY);
  if (!r || r.v !== 2 || !(r.handNo >= 0 && r.handNo < r.totalHands) || !Array.isArray(r.players) || r.players.length !== 4) return null;
  if (!r.next && (!r.loop || !r.players[r.loop.turn] || !Array.isArray(r.wall) || !Array.isArray(r.slot))) return null;
  return r;
}
function restore(r){
  newMatch({ mode:'play' });
  Object.assign(S, { dealer:r.dealer, handNo:r.handNo, totalHands:r.totalHands, diff:r.diff, matchXp:r.matchXp || 0, rank0:r.rank0 ?? S.rank0, started: Date.now() - (r.elapsed || 0) });
  r.players.forEach((q, i) => Object.assign(S.players[i], q, { isHuman: i === 0 }, i ? { name: charOf(i).short } : {})); // older saves said Left, Right, Across
  if (!r.next){
    // Each snapshot starts before a draw (or after a claim). The last discard
    // belongs to the preceding turn, so show it without asking for claims again.
    Object.assign(S, { turn:r.loop.turn, wall:r.wall, roundWind:r.roundWind, slot:new Map(r.slot), dealt:r.dealt && new Map(r.dealt), rs:r.rs, fed:r.fed || [],
      lastDiscard:r.lastDiscard || null, newest:r.newest || null, wasReady:!!r.wasReady, everReady:!!(r.everReady || r.wasReady), introShown:!!r.introShown,
      slotKey:1, reveal:null, groups:null, revealN:0, tutStep:0, order:r.order || null, recent:r.recent || [] });
  }
}
function startGame(mode = 'play'){
  // before the first real game, one question: how much help the player wants (it can be changed in Settings)
  if (mode === 'play' && !profile.kind && !autotest && typeof document !== 'undefined'){ token++; askKind().then(() => beginGame(mode)).catch(() => {}); return; }
  beginGame(mode);
}
function beginGame(mode){ if (mode === 'play') clearResume(); newMatch({ mode }); runMatch(); }
function playOrResume(){ const r = peekResume(); if (!r) return startGame('play'); restore(r); runMatch(r.next ? null : r.loop); }

/* a table for someone new: the same opponents, but three times in ten they throw back what they drew without thinking */
const gentleTable = () => S.mode === 'play' && S.diff === 0 && (profile.kind === 'new' || (profile.intro >= 1 && profile.intro <= 3));
/* on that table the computer players are careless in a way that helps you learn: when you are 1 tile from winning
   they sometimes throw the tile you need, and they take fewer thrown tiles, so a hand ends with a winner more often */
function gentleThrow(pi){
  if (!gentleTable() || pi === 0) return null;
  const me = S.players[0]; if (me.hand.length % 3 !== 1) return null;
  // The coach has already checked this same hand after the player's throw.
  const { waits } = coachHand();
  if (!waits.length) return null;
  const x = S.players[pi].hand.find(h => waits.includes(h.t));
  return x && rnd() < (window.TW_feed != null ? window.TW_feed : .4) ? x.id : null;
}
function gentleClaim(pi, t, o){
  const dec = aiClaim(pi, t, o);
  if (dec && dec.type !== 'ron' && gentleTable() && rnd() < (window.TW_shy != null ? window.TW_shy : 0)) return null;
  return dec;
}
async function runMatch(loop){
  const my = token;
  try {
    while (true){
      if (!loop || loop.opening){
        if (!loop){
          setupHand();
          // Save before the card. On reload replay the deal from the saved
          // packets, without shuffling or drawing a second time.
          saveResume({ turn:S.dealer, needDraw:true, kongDraw:false, opening:true });
        }
        loop = null;
        if (S.mode === 'net'){ await NET.newHand(); S.netDeal = true; NET.pushNow(); }
        showScreen('game');
        // Create the card after any between-hand ad has finished.
        fpsStart('deal'); await V.deal(handCard); if (my !== token) return;
        fpsStop('deal'); S.netDeal = false;
      } else { if (S.mode === 'net') await NET.newHand(); showScreen('game'); }
      render();
      const r = await playHand(loop); loop = null;
      if (my !== token) return;
      if (S.mode === 'net' && S.handNo + 1 >= S.totalHands){ NET.matchOver(); netLobbyBack(); return; }
      if (S.handNo + 1 >= S.totalHands){ if (r === 'again') startGame(S.mode === 'tut' ? 'play' : S.mode); else goHome(); return; }
      S.handNo++; S.dealer = (S.dealer + 1) % 4;
    }
  } catch(e){ if (e !== ABORT) console.error(e); }
}

/* between hands: which hand this is, and the seat wind you now have (it moves round one seat each hand) */
function handCard(){
  if (autotest || !S || !document || S.totalHands < 2 || (S.mode !== 'play' && S.mode !== 'net')) return;
  const el = document.getElementById('handcard'); if (!el) return;
  const w = seatWind(0), last = S.handNo + 1 === S.totalHands;
  const tip = S.handNo === 0 && !profile.seenSeat ? ` That's your seat wind. Three ${WIND_NAME[w]} Winds would double your points.` : '';
  if (tip){ profile.seenSeat = true; save(); }
  const txt = `${S.handNo === 0 ? `You start as ${WIND_NAME[w]} (${WIND_HAN[w]}), the wind on your name plate.` : `You're now in the ${WIND_NAME[w]} seat (${WIND_HAN[w]}): ${WIND_NAME[w]} Winds are worth extra for you.`}${tip}${last ? ' This is the last hand!' : ''}`;
  const meet = S.handNo === 0 && S.mode === 'play' && !profile.metChars;
  if (meet){ profile.metChars = true; save(); }
  el.innerHTML = `<h3>Hand ${S.handNo + 1} of ${S.totalHands}</h3><p>${txt}</p>${meet ? `<div class="meet"><b>Your opponents</b>${[1, 2, 3].map(q => `<div>${faceHTML(q, 'happy')}<span><b>${charOf(q).name}</b><small>${charOf(q).line}</small></span></div>`).join('')}</div>` : ''}`;
  fadeShow(el);
  return new Promise(resolve => {
    handCard.cancel = () => {
      clearTimeout(timer); el.hidden = true; handCard.cancel = null; resolve();
    };
    const finish = () => {
      clearTimeout(timer); handCard.cancel = null;
      fadeHide(el, 220);
      setTimeout(resolve, 220);
    };
    const timer = setTimeout(finish, readMs(txt) + 600 + (meet ? 3500 : 0));
    if (S.mode === 'play'){
      el.insertAdjacentHTML('beforeend', '<button class="tbtn prime" style="margin-top:14px">Deal the tiles</button>');
      const button = el.querySelector('button');
      button.addEventListener('click', finish, { once: true });
      button.focus({ preventScroll: true });
    }
  });
}
async function playHand(st){
  const my = token;
  let turn = st ? st.turn : S.dealer, needDraw = st ? st.needDraw : true, kongDraw = st ? st.kongDraw : false;
  if (!st && !autotest && !profile.viewTip && S.mode === 'play' && !(profile.intro >= 1 && profile.intro <= 3)){ profile.viewTip = true; save(); say('Tip: press and hold any tile to see what it is.', 0, { keep: true }); }
  if (!st && !autotest) await introIdea(); // hands two to four open with one new idea, before anyone moves
  while (true){
    if (my !== token) throw ABORT;
    const p = S.players[turn];
    S.turn = turn;
    S.resumeAt = { turn, needDraw, kongDraw }; saveResume(S.resumeAt); if (S.mode === 'net') NET.saveBackup(S.resumeAt);
    const pc = pace(), think = (pc.think[0] + Math.random() * (pc.think[1] - pc.think[0])) / pc.f; // sleep() scales it back by the pace
    // waitHuman draws a solo player's updated rack and controls together.
    // Only render ahead of it when a turn can pause first (a bot, network
    // play or the opening guided explanation).
    const showEarly = !p.isHuman || S.mode === 'net' || (S.mode === 'tut' && !S.tutStep);
    if (needDraw){
      const tile = drawTile(p, kongDraw);
      if (!tile) return endDraw();
      p.hand.push(tile); p.drawnId = tile.id; // the enlarged copy of the last discard stays until the next one replaces it
      if (p.isHuman) noteNew(tile.id);
      if (p.isHuman) snd('draw'); else if (S.mode === 'net') NET.fx('snd', { sk: 'draw' }, turn);
      if (showEarly) render();
      if (!p.isHuman && !NET.live(turn)){ await sleep(think * .45); await V.whenLanded(tile.id, 700); if (my !== token) throw ABORT; } // the drawn tile is in the hand before it can be thrown
    } else if (showEarly) render();
    const so = selfOptions(turn, needDraw);
    let action;
    if (p.isHuman && p.flowers.length && !profile.seenFlower && !autotest){ profile.seenFlower = true; save(); const f = p.flowers[p.flowers.length - 1]; say(`You got a bonus tile: ${tileHTML(f.t)} ${tName(f.t)}. Bonus tiles are set aside, and you get a new tile instead. If its number matches your seat, it doubles your points.`, 0, { keep: true }); }
    if (p.isHuman){ if (S.mode === 'tut') await tutIntro(); action = await (S.mode === 'net' ? netLocalTurn(so) : humanTurn(so)); }
    else if (NET.live(turn)) action = await NET.askTurn(turn, so);
    else {
      if (S.mode === 'tut') action = { type:'discard', id: p.drawnId != null ? p.drawnId : p.hand[0].id };
      else if (so.win) action = { type:'win' };
      else if (so.kongs.length) action = { type:'kong', t:so.kongs[0] };
      else if (turn === 0 && window.TW_coached) action = (c => ({ type:'discard', id: pickDiscardTile(0, (Math.random() < window.TW_coached ? c[0] : c[Math.min(c.length - 1, 1 + Math.floor(Math.random() * 2))]).t) }))(analyzeDiscards(0, { defend: S.diff >= 1 })); // test: a new player who follows the coach some of the time
      else {
        action = { type:'discard' };
        action.id = turn !== 0 && gentleTable() && p.drawnId != null && p.hand.some(x => x.id === p.drawnId) && rnd() < .3 ? p.drawnId : botDiscard(turn, action);
      }
      await sleep((needDraw ? think * .55 : think) * botTempo(turn, action));
    }
    if (action.type === 'win') return endWin(turn, true, { kongDraw, lastTile: S.wall.length === 0, winId: p.drawnId });
    if (action.type === 'kong'){
      doSelfKong(turn, action.t); haptic([14, 40, 14, 40, 20]); callStroke(turn, 'kong'); render();
      if (turn === 0){ questEvent({ kind:'kong' }); save(); }
      await sleep(620); needDraw = true; kongDraw = true; continue;
    }
    const d = removeById(p, action.id);
    if (S.mode === 'daily' && turn === 0 && S.firstThrow == null) S.firstThrow = d.t;
    p.drawnId = null; sortTiles(p.hand);
    p.discards.push(d); S.lastDiscard = { id:d.id, from:turn }; S.newest = { id:d.id, t:d.t, from:turn };
    S.recent.push({ id:d.id, t:d.t, from:turn }); if (S.recent.length > 4) S.recent.shift();
    S.selected = null; S.hintId = null; S.warned = null; kongDraw = false;
    if (p.isHuman){ haptic(10); readyCheck(); }
    render();
    if (autotest) for (const q of S.players){ if (q.hand.length + 3 * q.melds.length !== 13) (window.TW_bad = window.TW_bad || []).push([q.name, q.hand.length, q.melds.length]); }
    if (S.mode === 'tut' && p.isHuman && S.wasReady) await tutSay('You need the 6 or 9 of Bamboo to make a run with your 7 and 8. The red numbers show how many copies could still turn up.', 'ghosts', [24, 25]);
    // nothing moves while the tile is in the air; then it is held still long enough to read
    await Promise.race([V.whenLanded(d.id), new Promise(r => setTimeout(r, autotest ? 0 : 650))]);
    if (my !== token) throw ABORT; // a new match can start while this tile is in flight
    let mine = undefined;
    if (S.mode === 'net') await sleep((p.isHuman || NET.live(turn) ? 200 : pace().hold) / pace().f);
    else if (!p.isHuman && callLevel() === 'expert' && !autotest && S.players[0].isHuman && S.mode !== 'tut' && S.mode !== 'lesson') mine = await expertWindow(turn, d);
    else await sleep(p.isHuman ? 240 : pace().hold / pace().f);
    const claim = S.mode === 'net' ? await netClaims(turn, d) : await resolveClaims(turn, d, mine);
    if (!claim){ turn = (turn + 1) % 4; needDraw = true; continue; }
    p.discards.pop(); S.lastDiscard = null; S.newest = null; S.recent = S.recent.filter(r => r.id !== d.id);
    if (claim.type === 'ron'){
      S.players[claim.pi].hand.push(d);
      return endWin(claim.pi, false, { from:turn, lastTile: S.wall.length === 0, winId:d.id });
    }
    makeMeld(claim.pi, claim, d);
    if (turn === 0) S.fed.push({ by:claim.pi, t:d.t, type:claim.type });
    S.fedBy.push({ from:turn, by:claim.pi, t:d.t });
    haptic(claim.type === 'chow' ? [12, 50, 12] : [16, 50, 22]); callStroke(claim.pi, claim.type);
    if (claim.pi === 0){ questEvent({ kind:'claim', type:claim.type }); if (claim.type === 'kong') questEvent({ kind:'kong' }); save(); }
    turn = claim.pi; needDraw = claim.type === 'kong'; kongDraw = needDraw;
    render(); await sleep(claim.pi === 0 ? 420 : 640);
  }
}

async function resolveClaims(from, d, mine){
  const entries = [];
  for (let k = 1; k < 4; k++){
    const pi = (from + k) % 4, o = claimOptions(pi, d.t, from);
    if (anyOpt(o)) entries.push({ pi, o, k });
  }
  if (!entries.length) return null;
  const decisions = [];
  for (const e of entries){
    const human = S.players[e.pi].isHuman;
    if (S.mode === 'tut' && !human) continue; // the guided hand keeps the other seats quiet
    const dec = human ? (mine !== undefined ? mine : await humanClaim(e.o, d, from)) : e.pi === 0 && window.TW_coached ? (e.o.ron ? { type:'ron' } : Math.random() < window.TW_coached ? aiRecommend(e.o, d.t) : null) : gentleClaim(e.pi, d.t, e.o);
    if (dec) decisions.push(Object.assign({ pi:e.pi, k:e.k }, dec));
  }
  if (!decisions.length) return null;
  const rank = x => x.type === 'ron' ? 0 : (x.type === 'pung' || x.type === 'kong') ? 1 : 2;
  decisions.sort((a, b) => rank(a) - rank(b) || a.k - b.k);
  return decisions[0];
}

/* ---------------- the computer players: same rules, different temper ----------------
   Bold players push for the win when close even if someone looks dangerous; careful ones fold.
   They take a beat longer on hard choices and throw a fresh useless tile almost at once, the way people do. */
function botDiscard(pi, action){
  const p = S.players[pi], g = gentleThrow(pi); if (g != null) return g;
  if (S.diff === 0 || S.mode === 'tut' || S.mode === 'lesson' || window.TW_v8ai) return aiDiscard(pi); // TW_v8ai: test switch for the rules check against v8
  const greedy = analyzeDiscards(pi, { flush: p.style === 'flush' });
  // The tempo check uses plain scores, so reuse only an unweighted analysis.
  if (p.style !== 'flush') action.choices = greedy;
  const threatened = threatSeats(pi).length > 0;
  if (greedy[0] && greedy[0].sh === 0 && threatened){
    const push = p.style === 'quick' ? .7 : p.style === 'flush' ? .45 : .12;
    if (rnd() < push) return pickDiscardTile(pi, greedy[0].t);
  }
  // Without threats the defensive scores equal the greedy scores. Easy seats
  // still need aiDiscard's random pick, including on mixed-difficulty tables.
  if (!threatened && (p.diff ?? S.diff) !== 0) return pickDiscardTile(pi, greedy[0].t);
  return aiDiscard(pi);
}
function botTempo(pi, action){
  if (autotest) return 1;
  const p = S.players[pi], st = p.style === 'quick' ? .8 : p.style === 'careful' ? 1.12 : 1;
  if (action.type === 'win') return 1.5 * st;
  if (action.type === 'kong') return 1.2 * st;
  const x = p.hand.find(h => h.id === action.id);
  if (x && x.id === p.drawnId && (x.t >= 27 || countsOf(p.hand)[x.t] === 1)) return .65 * st; // drew it, does not want it
  const c = action.choices || analyzeDiscards(pi, {}), close = c.length > 1 && c[0].sh === c[1].sh && Math.abs(c[0].score - c[1].score) < 12;
  return (close ? 1.45 : 1) * st * (.85 + Math.random() * .3);
}

/* ---------------- a table with friends: every person decides at once, on a clock ---------------- */
async function netLocalTurn(so){
  const stop = NET.localClock('turn', NET.turnMs(), () => { say('Time\'s up! A tile was thrown away for you.', 3000); if (S.ui && S.ui.resolve) S.ui.resolve(NET.defaultDiscard(0)); });
  try { return await humanTurn(so); } finally { stop(); }
}
async function netLocalClaim(fn, ms){
  S.netOut = false;
  const stop = NET.localClock('claim', ms, () => { S.netOut = true; if (S.ui && S.ui.resolve) S.ui.resolve(null); });
  try { return await fn(); } finally { stop(); S.netOut = false; }
}
async function netClaims(from, d){
  const lvl = callLevel(), jobs = [], tag = (pi, k) => v => v ? Object.assign({ pi, k }, v) : null;
  for (let k = 1; k < 4; k++){
    const pi = (from + k) % 4, o = claimOptions(pi, d.t, from), has = anyOpt(o);
    if (pi === 0 && S.players[0].isHuman){
      if (lvl === 'expert') jobs.push(netLocalClaim(() => expertWindow(from, d), pace().window + NET.callMs()).then(tag(pi, k)));
      else if (has) jobs.push(netLocalClaim(() => humanClaim(o, d, from), NET.callMs()).then(tag(pi, k)));
    } else if (NET.live(pi)){
      if (lvl === 'expert') jobs.push(NET.askExpert(pi, d, from).then(tag(pi, k)));
      else if (has) jobs.push(NET.askClaim(pi, o, d, from).then(tag(pi, k)));
    } else if (has) jobs.push(Promise.resolve(tag(pi, k)(aiClaim(pi, d.t, o))));
  }
  const decisions = (await Promise.all(jobs)).filter(Boolean);
  if (!decisions.length) return null;
  const rank = x => x.type === 'ron' ? 0 : (x.type === 'pung' || x.type === 'kong') ? 1 : 2;
  decisions.sort((a, b) => rank(a) - rank(b) || a.k - b.k);
  const win = decisions[0];
  if (decisions.length > 1) (window.TW_fights = window.TW_fights || []).push(decisions.map(x => NET.seatName(x.pi) + ' ' + x.type).join(', ') + ' -> ' + NET.seatName(win.pi));
  for (const x of decisions.slice(1)){
    const why = rank(win) < rank(x) ? (win.type === 'ron' ? 'a win beats every other button' : `a ${win.type === 'kong' ? 'Kong' : 'Pung'} beats a Chow`) : 'they were next in turn';
    const text = `${NET.seatName(win.pi)} took it: ${why}.`;
    if (x.pi === 0) say(text, 3600); else NET.fx('note', { text }, x.pi);
  }
  return win;
}

/* ---------------- your decisions ---------------- */
function waitHuman(ui){
  return new Promise((res, rej) => {
    const my = token;
    // on your own turn, the hint button gives one gentle nudge after 8 quiet seconds (three pulses, then it rests)
    const hb = typeof document !== 'undefined' && document ? document.getElementById('bHint') : null, nudge = ui.mode === 'discard' && hb && settings.coach > 0 && S.mode !== 'lesson' ? setTimeout(() => hb.classList.add('nudge'), 8000) : 0;
    S.ui = Object.assign({}, ui, { resolve: v => { clearTimeout(nudge); if (hb) hb.classList.remove('nudge'); S.ui = {}; S.callout = null; S.whyOn = null; if (my !== token) rej(ABORT); else res(v); } });
    S.callout = ui.callout || null;
    render();
    if (ui.mode === 'discard') setTimeout(() => { const f = document.querySelector('#hand .tile.drawn') || document.querySelector('#hand .tile:last-child'); if (f && document.activeElement && document.activeElement.closest && document.activeElement.closest('#hand')) f.focus(); }, 0);
  });
}
function humanTurn(so){
  const actions = [];
  if (so.win) actions.push({ label:'Win!', kind:'win', key:'w', value:{ type:'win' }, sub:['Finish your hand!'] });
  for (const t of so.kongs) actions.push({ label:'Kong', kind:'kong', key:'k', tiles:[t,t,t,t], value:{ type:'kong', t }, sub:['Or throw a tile to skip'] });
  // The hand and visible tiles stay fixed until this decision resolves. Share the
  // analysis between the suggested throw, the preview, hints and mistake checks.
  const choices = !so.win && settings.coach ? analyzeDiscards(0, { defend: S.diff >= 1 }) : null;
  S.ui_tip = choices?.[0]?.t ?? null;
  const ui = { mode:'discard', choices, actions, coach: coachForTurn(so, choices), moment: so.win && callLevel() === 'guided' };
  if (S.mode !== 'tut' && callLevel() !== 'expert' && settings.coach > 0) ui.callout = firstButtons(actions, true);
  if (so.win && callLevel() !== 'expert') snd('canwin'); else snd('turn');
  if (S.mode === 'tut') Object.assign(ui, tutTurn(so));
  return waitHuman(ui);
}
/* Call prompts. Guided explains what a call does and costs; Standard is a small, even prompt with nothing suggested;
   Expert shows nothing at all: you tap the discard yourself while it can still be claimed. A prompt only ever offers legal calls. */
const callLevel = () => S && S.mode === 'tut' ? 'guided' : S && S.mode === 'net' ? (S.online ? (settings.calls === 'guided' ? 'guided' : 'standard') : S.netCalls) : (settings.calls || 'guided');
function claimActions(o, d){
  const a = [];
  // each button shows the set it would make, so a new player sees what taking the tile does
  const t = d.t, run = s => [s, s + 1, s + 2];
  if (o.ron) a.push({ label:'Win!', kind:'win', key:'w', value:{ type:'ron' }, tiles:[t], sub:['Finish your hand!'] });
  if (o.kong) a.push({ label:'Kong', kind:'kong', key:'k', value:{ type:'kong' }, tiles:[t,t,t,t] });
  if (o.pung) a.push({ label:'Pung', kind:'pung', key:'p', value:{ type:'pung' }, tiles:[t,t,t] });
  if (o.chows.length) a.push({ label:'Chow', kind:'chow', key:'c', value:{ type:'chow', start:o.chows[0] }, starts:o.chows.slice(), tiles: o.chows.length === 1 ? run(o.chows[0]) : null, sub: o.chows.length > 1 ? ['Then pick which run'] : null });
  a.push({ label:'Pass', kind:'pass', key:' ', value:null, sub:['Skip it'] });
  return a;
}
/* what taking it does and costs, in plain words, from the hand as it stands. Nothing here changes how a hand scores. */
// Each offer has one fixed hand and thrown tile. The recommendation and
// button text can share the same search for each way to take the tile.
function claimAnalysis(tile){
  const me = S.players[0], counts = countsOf(me.hand), scores = new Map();
  let current, sets;
  return {
    counts,
    get current(){ return current ??= shanten(counts, me.melds.length); },
    get sets(){ return sets ??= groupSort(me.hand).sets; },
    after(start){
      // A Pung uses two matching tiles. A Chow is keyed by its first number.
      if (!scores.has(start)){
        const need = start == null ? [tile, tile] : [start, start + 1, start + 2].filter(t => t !== tile);
        scores.set(start, bestAfterClaim(0, need, 1));
      }
      return scores.get(start);
    }
  };
}
function callParts(kind, o, d, full, analysis){
  const me = S.players[0], costs = [], open = me.melds.every(m => m.concealed);
  if (kind === 'ron') return { take: 'take it and win the hand!', costs: [], effect: '' };
  const take = kind === 'pung' ? 'take it to make 3 of a kind.' : kind === 'kong' ? 'take it to make 4 of a kind, then draw an extra tile.' : 'take it to make a run.';
  if (open) costs.push('the ×2 bonus for using only tiles you drew');
  const pairs = analysis.counts.filter(v => v >= 2).length;
  if (!me.melds.length && pairs >= 5) costs.push('the chance of Seven Pairs');
  const ts = me.hand.concat(me.melds.flatMap(m => m.tiles)).map(x => x.t), su = [0,0,0]; ts.forEach(t => { if (t < 27) su[suitOf(t)]++; });
  const dom = su.indexOf(Math.max(...su)), other = su.reduce((a, v, i) => a + (i === dom ? 0 : v), 0);
  if (d.t < 27 && suitOf(d.t) !== dom && su[dom] >= 8 && other <= 3) costs.push(`your all-${SUIT_NAME[dom]} hand (a ×8 bonus)`);
  if ((kind === 'pung' || kind === 'kong') && !me.melds.some(m => m.type !== 'chow') && analysis.sets.filter(g => g.kind === 'chow').length >= 2 && !analysis.sets.some(g => g.kind === 'pung')) costs.push('the All Chows bonus');
  let effect = '', short = '';
  if (full && kind !== 'kong'){
    const cur = analysis.current;
    const after = kind === 'chow' ? Math.min(99, ...o.chows.map(st => analysis.after(st))) : analysis.after();
    effect = after <= 0 ? 'Then you\'re 1 tile from winning!' : after < cur ? `Then you\'re ${after + 1} tiles from winning.` : 'It won\'t bring you closer to winning.';
    short = after <= 0 ? '1 tile from winning!' : after < cur ? `${after + 1} tiles from winning` : 'Won\'t get you closer to winning';
  }
  return { take, costs, effect, short };
}
const costLine = c => c.costs.length ? 'But you lose ' + c.costs.join(' and ') + '.' : '';
function callCost(kind, o, d, full){
  return callText(kind, callParts(kind, o, d, full, claimAnalysis(d.t)));
}
function callText(kind, c){
  const name = { ron: 'Win', pung: 'Pung', kong: 'Kong', chow: 'Chow' }[kind];
  return [name + ': ' + c.take, c.effect, costLine(c)].filter(Boolean).join(' ');
}
function describeClaims(actions, o, d, full, analysis){
  for (const a of actions){
    if (a.kind === 'pass') continue;
    const c = callParts(a.value.type, o, d, full, analysis);
    a.why = full ? callText(a.value.type, c) : costLine(c);
    a.sub = buttonSub(c, a.sub);
  }
}
function humanClaim(o, d, from){
  let actions = claimActions(o, d);
  const analysis = claimAnalysis(d.t);
  const who = S.players[from].name, lvl = callLevel(), rec = aiRecommend(o, d.t, analysis);
  const coachRec = lvl === 'guided' && settings.coach === 2;
  if (coachRec){
    // The action bar hides the coach line, so explain Pass on the button itself.
    const hidden = S.players[0].melds.every(m => m.concealed);
    for (const a of actions){
      if (rec) a.rec = a.value?.type === rec.type;
      else if (a.kind === 'pass' && (hidden || !o.kong)){
        // A Kong gives an extra draw that aiRecommend cannot predict.
        a.rec = true;
        a.sub = hidden ? ['Keep your hand hidden.', 'It can double your points.'] : ['This tile won’t get you closer.'];
      }
    }
  }
  let msg, callout = null;
  describeClaims(actions, o, d, lvl === 'guided', analysis);
  if (lvl === 'guided'){
    msg = o.ron ? `${who} threw away <em>${aName(d.t)}</em>. It finishes your hand!` : `${who} threw away <em>${aName(d.t)}</em>.` + (coachRec ? (rec ? ' Tip: take it!' : ' Tip: press Pass.') : '');
  } else {
    msg = `${who} threw away <em>${aName(d.t)}</em>.`;
  }
  const head = { t: d.t, seat: from, text: `${who} threw away`, name: tName(d.t) };
  // the first time each button appears, a note says what it does, and that Pass skips
  if (S.mode !== 'tut' && lvl !== 'expert' && settings.coach > 0) callout = firstButtons(actions);
  if (S.mode === 'tut'){
    actions = actions.filter(a => a.kind === 'pung'); actions.forEach(a => { a.rec = true; a.sub = (a.sub || []).slice(0, 1); }); // the first hand keeps bonus talk out of the way
    profile.seenBtn = Object.assign(profile.seenBtn || {}, { pung: true, win: true });
    msg = `${who} threw away <em>${aName(d.t)}</em>.`;
    callout = { at:'actions', text:`${who} threw away a Red Dragon. You have 2 already. Tap <b>Pung</b> to take it and make a set of 3 matching tiles.` };
    if (!actions.length) return Promise.resolve(null);
  }
  if (lvl !== 'expert') snd('offer');
  haptic(6);
  return askClaim({ mode:'claim', level:lvl, actions, coach: msg, head, rec, moment: lvl === 'guided', callout, examples: S.mode === 'tut' ? [d.t] : null }, o, d);
}
/* the small lines inside a take button: how close it brings you, and any bonus it costs */
function buttonSub(c, base){
  const out = (base || []).slice();
  if (c.short) out.push(c.short);
  // new players haven't met these bonuses yet; the button stays about the tile, and Hidden hand is taught in hand 3's note
  if (c.costs.length && settings.coach < 2) out.push('Loses ' + c.costs.map(x => x.replace(/^the /, '').replace(/^your (all-\w+) hand$/, '$1 hand')).join(', '));
  return out;
}
/* the first time a button appears, one note says what it does and how to skip it. Shown once per button, ever. */
const BTN_NOTE = {
  win: 'Tap <b>Win!</b> to take this tile and finish your hand.', pung: 'Tap <b>Pung</b> to take this tile and make a set of 3 matching tiles.',
  kong: 'Tap <b>Kong</b> to make a set of 4 matching tiles and draw an extra tile.', chow: 'Tap <b>Chow</b> to take this tile from the player on your left. It makes a run of 3 numbers in a row in the same suit.'
};
const BTN_NOTE_OWN = { win: 'The tile you drew finishes your hand. Tap <b>Win!</b>', kong: 'Tap <b>Kong</b> to make a set of 4 matching tiles. You then draw an extra tile.' };
function firstButtons(actions, own){
  if (autotest) return null;
  const seen = profile.seenBtn = profile.seenBtn || {}, notes = own ? BTN_NOTE_OWN : BTN_NOTE;
  const fresh = actions.filter(a => notes[a.kind] && !seen[a.kind]);
  if (!fresh.length) return null;
  fresh.forEach(a => seen[a.kind] = true); save();
  const skip = own ? 'Throw away 1 tile to skip this choice.' : 'Tap <b>Pass</b> to skip this tile.';
  return { at:'actions', text: `${fresh.length > 1 ? 'New buttons!' : 'New button!'} ${fresh.map(a => notes[a.kind]).join(' ')} ${skip}` };
}
/* a claim prompt; choosing Chow when there is more than one way asks you to touch the tiles you would use */
async function askClaim(ui, o, d){
  while (true){
    const v = await waitHuman(ui);
    if (!v || v.type !== 'chow' || o.chows.length < 2) return v;
    if (S.netOut) return null;
    const st = await pickChow(o.chows, d);
    if (st != null) return { type:'chow', start:st };
    if (S.netOut) return null;
  }
}
function pickChow(starts, d){
  const me = S.players[0], need = new Set(); starts.forEach(s => [s, s + 1, s + 2].forEach(t => { if (t !== d.t) need.add(t); }));
  return waitHuman({ mode:'chowpick', starts: starts.slice(), picked: [], tile: d.t, need,
    head: { t: d.t, text: 'Make which run?', name: tName(d.t) },
    actions: starts.map(st => ({ label: `${st % 9 + 1}-${st % 9 + 2}-${st % 9 + 3}`, kind:'chow', value: st, tiles: [st, st + 1, st + 2] })).concat([{ label:'Back', kind:'pass', key:'escape', value:null }]),
    coach: `You can make more than one run. Pick one below, or tap the two tiles you want to use.` });
}
function chowTap(id){
  const ui = S.ui; if (!ui || ui.mode !== 'chowpick') return false;
  const x = S.players[0].hand.find(h => h.id === id); if (!x) return false;
  if (!ui.need.has(x.t) || ui.picked.includes(x.t)){ V.nudge(id); snd('nope'); return true; }
  const left = ui.starts.filter(s => [s, s + 1, s + 2].includes(x.t) && x.t !== ui.tile && ui.picked.every(t => [s, s + 1, s + 2].includes(t)));
  if (!left.length){ V.nudge(id); snd('nope'); return true; }
  ui.picked.push(x.t); ui.starts = left; snd('pick');
  if (left.length === 1 || ui.picked.length >= 2){ ui.resolve(left[0]); return true; }
  ui.need = new Set(); left.forEach(s => [s, s + 1, s + 2].forEach(t => { if (t !== ui.tile && !ui.picked.includes(t)) ui.need.add(t); }));
  render(); return true;
}
/* Expert: every opponent's discard can be claimed for the same short window, whether or not you could use it,
   so the pause itself gives nothing away. Tap the discard to call; let it pass and the chance is gone. */
function expertWindow(from, d){
  return new Promise((res, rej) => {
    const my = token, o = claimOptions(0, d.t, from), legal = anyOpt(o) && S.mode !== 'tut';
    let done = false, timer = null;
    const finish = v => { if (done) return; done = true; clearTimeout(timer); S.claimWin = null; render(); if (my !== token) rej(ABORT); else res(v); };
    S.claimWin = { id: d.id, until: Date.now() + pace().window, tap: async () => {
      if (done) return;
      if (!legal){ say(`You can't use the ${tName(d.t)} right now.`, 1600); return; }
      clearTimeout(timer); S.claimWin = null;
      const actions = claimActions(o, d);
      describeClaims(actions, o, d, false, claimAnalysis(d.t));
      try { const v = await askClaim({ mode:'claim', level:'standard', actions, head: { t: d.t, seat: from, text: `${S.players[from].name} threw away`, name: tName(d.t) }, coach:`${S.players[from].name} threw away <em>${aName(d.t)}</em>.` }, o, d); finish(v || null); } catch(e){ if (e === ABORT) rej(ABORT); }
    } };
    render();
    timer = setTimeout(() => finish(null), pace().window);
  });
}
function aiRecommend(o, tile, analysis = claimAnalysis(tile)){
  if (o.ron) return { type:'ron' };
  const cur = analysis.current;
  const valueTile = tile >= 31 || tile === 27 + seatWind(0) || tile === 27 + S.roundWind;
  if (o.pung){ const a = analysis.after(); if (a < cur || (valueTile && a <= cur)) return { type:'pung' }; }
  for (const s of o.chows) if (analysis.after(s) < cur) return { type:'chow', start:s };
  return null;
}
/* v10: the suggestion says why, in a few words, so a new player learns the idea and not only the tile */
function tipWhy(t){
  const hs = S.players[0].hand.map(x => x.t).filter(x => x >= 0 && x < 34), n = k => hs.filter(x => x === k).length;
  if (n(t) >= 2) return '';
  if (t >= 27) return '. Nothing matches it';
  const r = t % 9, near = d => r + d >= 0 && r + d <= 8 && n(t + d) > 0;
  if (!near(-2) && !near(-1) && !near(1) && !near(2)) return '. You have no nearby numbers in its suit';
  if ((r === 0 || r === 8) && !near(r === 0 ? 1 : -1)) return '. A 1 or 9 is hard to fit in a run';
  return '';
}
function coachForTurn(so, cands){
  if (so.win) return 'Your hand is finished. Press <em>Win!</em>';
  if (settings.coach < 2 || !cands?.[0]) return 'Throw away 1 tile to end your turn.';
  if (cands[0].sh === 0) return `Tip: throw away ${tileHTML(cands[0].t)} to be 1 tile from winning.`;
  return `Tip: throw away ${tileHTML(cands[0].t)}${tipWhy(cands[0].t)}.`;
}
// Pointer selections, sorting and opponents' turns redraw the coach without changing
// your hand. Reuse just its last analysis. Visible tiles still change on every throw.
let lastCoachHand;
function coachHand(){
  const me = S.players[0], c = countsOf(me.hand), mc = me.melds.length;
  const key = [mc, me.hand.length, ...c].join(',');
  if (lastCoachHand?.key === key) return lastCoachHand;
  const steps = countSteps(c, mc, me.hand.length);
  const waits = steps === 0 && me.hand.length % 3 === 1 ? waitsOf(c, mc) : [];
  return lastCoachHand = { key, steps, waits };
}
function countSteps(c, mc, size){
  if (size % 3 !== 2) return shanten(c, mc);
  if (isWin(c, mc)) return -1;
  let best = 99;
  for (let t = 0; t < 34; t++){
    if (!c[t]) continue;
    c[t]--;
    best = Math.min(best, shanten(c, mc));
    c[t]++;
  }
  return best;
}
function stepsToWin(){ return coachHand().steps; }
function myWaits(){
  if (S.players[0].hand.length % 3 !== 1) return [];
  const { waits } = coachHand();
  if (!waits.length) return [];
  const u = unseenFor(0);
  return waits.map(t => ({ t, left:u[t] }));
}
// A preview belongs only to this choice. Never change the real hand or its ready state.
function previewThrow(tile){
  const ui = S.ui;
  if (!tile || settings.coach !== 2 || ui.mode !== 'discard' || ui.actions?.length ||
      S.mode === 'lesson' || S.mode === 'tut') return null;
  const choice = ui.choices?.find(x => x.t === tile.t);
  if (!choice) return null;
  if (choice.sh === 0 && !choice.waits){
    const me = S.players[0], counts = countsOf(me.hand), left = unseenFor(0);
    counts[tile.t]--;
    choice.waits = waitsOf(counts, me.melds.length).map(t => ({ t, left: left[t] }));
  }
  return choice;
}
function throwAdvice(choice){
  const name = tName(choice.t);
  if (choice.waits?.length){
    if (!choice.waits.some(w => w.left)) return 'Every tile you would need is already showing. Try another throw.';
    return `You picked the ${name}. Tap it again to throw it away.`;
  }
  const better = S.ui.choices.find(c => c.sh < choice.sh);
  if (better) return `Keep the ${name}. Try the ${tName(better.t)} to get closer to winning.`;
  const copies = S.players[0].hand.filter(x => x.t === choice.t).length;
  const why = copies === 2 ? 'You have a pair.' : copies >= 3 ? 'You have 3 matching tiles.'
    : choice.t >= 27 ? 'You have no match for it.' : '';
  return why ? `You picked the ${name}. ${why} Tap it again to throw it away.` : explainTile(choice.t) + ' Tap it again to throw it away.';
}
function readyCheck(){
  const ready = myWaits().length > 0;
  const first = ready && !S.everReady; // the shimmer plays the first time in a hand you get 1 tile from winning
  if (ready) S.everReady = true;
  if (ready && !S.wasReady){ snd(first ? 'shimmer' : 'ready'); haptic(8); if (!autotest){ questEvent({ kind:'ready' }); save(); } }
  S.wasReady = ready;
}
/* the one clear mistake the middle coach level speaks up about */
function mistake(id){
  const me = S.players[0], x = me.hand.find(h => h.id === id); if (!x) return null;
  const c = S.ui.choices || analyzeDiscards(0, { defend: S.diff >= 1 }), best = c[0], mine = c.find(k => k.t === x.t);
  if (!best || !mine) return null;
  if (best.sh === 0 && mine.sh > 0) return `Keep that tile. You need it to win soon.`;
  if (mine.sh > best.sh) return `That tile helps you make a set.`;
  return null;
}
function tryDiscard(id){
  const ui = S && S.ui; if (!ui || ui.mode !== 'discard') return false;
  if (ui.only != null && ui.only !== id){ V.nudge(id); snd('nope'); if (ui.onlyFn) ui.onlyFn(); else say(ui.onlyMsg || 'Not that one yet. Throw away the tile the note points to.'); return false; }
  if (settings.coach === 1 && S.mode !== 'tut' && S.mode !== 'lesson' && S.warned !== id){
    const w = mistake(id);
    if (w){ S.warned = id; S.selected = id; V.nudge(id); snd('nope'); say(w + ' Tap it again if you still want to throw it.', 0, { alive: () => S.selected === id }); return false; }
  }
  ui.resolve({ type:'discard', id }); return true;
}
/* the one-line message above the rack. Every message stays up long enough to read (about 1 s for every 4 words,
   never under 1.5 s), and goes away as soon as it stops being true (opt.alive). An important note (opt.keep)
   is never lost: if something else has to be said first, the note waits and comes back after it. */
const readMs = text => Math.max(1500, String(text).replace(/<[^>]*>/g, ' ').split(/\s+/).filter(Boolean).length * 250 + 700);
function say(text, ms = 0, opt = {}){
  if (!S || autotest) return;
  const now = Date.now(), cur = S.say && S.say.until > now ? S.say : null, q = S.sayQ = S.sayQ || [];
  ms = Math.max(ms, readMs(text));
  if (cur && cur.text === text && (!cur.alive || cur.alive())){
    cur.until = Math.max(cur.until, now + ms);
    if (opt.rackOnly != null) render({ rackOnly: opt.rackOnly });
    return;
  }
  if (opt.keep && cur){ q.push({ text, ms, opt }); return; } // a note waits its turn
  if (cur && cur.keep && cur.until - now > 700) q.unshift({ text: cur.text, ms: cur.until - now, opt: { keep: true } }); // and comes back after an answer to a tap
  showSay({ text, until: now + ms, keep: !!opt.keep, alive: opt.alive || null }, opt.rackOnly);
}
function showSay(o, rackOnly){
  S.say = o; render({ rackOnly });
  setTimeout(() => { if (S && S.say === o) sayNext(); }, o.until - Date.now() + 30);
}
function sayNext(){
  if (!S) return;
  const n = S.sayQ && S.sayQ.shift();
  // A queued message can expire while the rack is moving. Changing the
  // words alone doesn't affect the discards or the other three seats.
  if (n) showSay({ text: n.text, until: Date.now() + n.ms, keep: !!n.opt.keep, alive: n.opt.alive || null }, true);
  else { S.say = null; render({ rackOnly:true }); }
}
function hint(){
  if (!S || !S.ui) return;
  if (S.ui.mode === 'discard'){
    const c = (S.ui.choices || analyzeDiscards(0, { defend: S.diff >= 1 }))[0]; if (!c) return;
    S.hintId = pickDiscardTile(0, c.t); say(`Tip: throw away ${tileHTML(c.t)}${tipWhy(c.t)}.`, 0, { rackOnly:true, alive: () => S.ui && S.ui.mode === 'discard' });
    const ui = S.ui;
    setTimeout(() => { if (S?.ui === ui && S.hintId != null){ S.hintId = null; render({ rackOnly:true }); } }, 2600);
  } else if (S.ui.mode === 'claim'){ S.showRec = true; render({ rackOnly:true }); }
}

/* ---------------- the guided first hand ---------------- */
/* the guided popups wait until every tile of the deal has landed, so nothing is explained while tiles are still flying */
async function settled(max = 6000){
  const my = token, t0 = Date.now();
  while (Date.now() - t0 < max){
    if (my !== token) throw ABORT;
    if (!S || autotest) return;
    const busy = (V.dealing && V.dealing()) || (V.flying && S.players[0].hand.some(x => V.flying(x.id)));
    if (!busy) return;
    await new Promise(r => setTimeout(r, 120));
  }
}
function tutSay(text, at, examples){
  return new Promise((res, rej) => {
    const my = token;
    S.ui = { mode:'read', examples, actions:[], coach:'', resolve: () => { S.ui = {}; S.callout = null; if (my !== token) rej(ABORT); else res(); } };
    S.callout = { text, at, more:true }; render();
  });
}
async function tutIntro(){
  if (S.tutStep) return; S.tutStep = 1;
  await settled();
  await tutSay('You started with 13 tiles and drew the tile on the right. After you draw, throw away 1 tile unless you can win.', 'rack');
  await tutSay('You need 4 sets and 1 pair to win. Look at the 2 raised sets: 1-2-3 of Characters and 4-5-6 of Dots.', 'rack', [0, 1, 2, 12, 13, 14]);
}
/* a wrong tap during a tip is answered inside the same bubble, so the answer can never hide under it */
function tipSays(text){ if (S && S.callout){ S.callout = Object.assign({}, S.callout, { text }); render(); } else say(text); }
function tutTurn(so){
  const me = S.players[0];
  if (so.win) return { callout:{ at:'actions', text:'You drew the 6 of Bamboo to finish your last run! You have 4 sets and 1 pair. Tap <b>Win!</b>' } };
  if (!me.melds.length){ const w = me.hand.find(x => x.t === 29); return { only: w.id, onlyFn: () => tipSays(`Look for 西 on the West Wind under the arrow. Tap it twice to throw it away.`), coach:'Throw away 1 tile to end your turn.', callout:{ at:'tile', id:w.id, text:'The West Wind (西) has no match in your hand. Tap it twice to throw it away.' } }; }
  const n = me.hand.find(x => x.t === 30);
  return { only: n.id, onlyFn: () => tipSays(`Keep your 2 East Winds as a pair. Tap the North Wind (北) twice to throw it away.`), coach:'Throw away 1 tile to end your turn.', callout:{ at:'tile', id:n.id, text:'Your 3 Red Dragons make a set! You took a tile instead of drawing one. Tap the North Wind (北) twice to throw it away.' } };
}

/* ---------------- the end of a hand ---------------- */
const setLabel = (type, t) => {
  const plural = t >= 27 ? tName(t) + 's' : tName(t).replace(/^(\d) of /, '$1s of ');
  if (type === 'chow') return `Chow: ${numOf(t)}-${numOf(t) + 1}-${numOf(t) + 2} of ${SUIT_NAME[suitOf(t)]}`;
  if (type === 'pair') return 'Pair: two ' + plural;
  return (type === 'kong' ? 'Kong: four ' : 'Pung: three ') + plural;
};
/* split the winner's tiles into the sets the scorer chose, and hang each set's fan on it */
function revealGroups(pi, res){
  const p = S.players[pi], items = res.items.map(i => ({ name:i.name, fan:i.fan })), groups = [];
  const takeFan = re => { let f = 0; for (const it of items){ if (it.fan > 0 && re.test(it.name)){ if (/Kong/.test(it.name) && !/replacement/.test(it.name)){ it.fan--; f++; } else { f += it.fan; it.fan = 0; } break; } } return f; };
  const setFan = (type, t) => {
    let f = 0; if (type === 'chow' || type === 'pair') return 0;
    if (t >= 31) f += takeFan(new RegExp('^' + ['Red','Green','White'][t - 31] + ' Dragon pung'));
    if (t === 27 + seatWind(pi)) f += takeFan(/^Seat wind pung/);
    if (t === 27 + S.roundWind) f += takeFan(/^Round wind pung/);
    if (type === 'kong') f += takeFan(/^(\d+ )?Kongs?$/);
    return f;
  };
  const pool = sortTiles(p.hand.slice()), pull = t => pool.splice(pool.findIndex(x => x.t === t), 1)[0];
  if (res.seven){ while (pool.length){ const a = pool.shift(), b = pull(a.t); groups.push({ ids:[a.id, b.id], label:setLabel('pair', a.t), fan:0, hidden:true }); } }
  else if (res.decomp){
    for (const s of res.decomp.sets){ const ts = s.type === 'chow' ? [s.t, s.t + 1, s.t + 2] : [s.t, s.t, s.t]; groups.push({ ids: ts.map(t => pull(t).id), label:setLabel(s.type, s.t), fan:setFan(s.type, s.t), hidden:true }); }
    if (pool.length){ const t = pool[0].t; groups.push({ ids: pool.splice(0).map(x => x.id), label:setLabel('pair', t), fan:0, hidden:true }); }
  }
  for (const m of p.melds){ const t = Math.min(...m.tiles.map(x => x.t)); groups.push({ ids:m.tiles.map(x => x.id), label:setLabel(m.type, t) + (m.concealed ? ', hidden' : ''), fan:setFan(m.type, t), hidden:false }); }
  return { groups, rest: items.filter(i => i.fan > 0) };
}

async function endWin(pi, selfDrawn, ctx){
  const p = S.players[pi];
  const res = scoreHand(pi, selfDrawn, ctx);
  const val = handValue(res.fan);
  const pay = [0,0,0,0];
  if (selfDrawn){ for (let q = 0; q < 4; q++) if (q !== pi){ pay[q] -= val; pay[pi] += val; } }
  else { pay[ctx.from] -= val * 2; pay[pi] += val * 2; }
  S.players.forEach((pl, q) => pl.score += pay[q]);
  S.turn = -1;
  const names = res.items.map(i => i.name), news = [];
  let gain = 10;
  if (autotest) (window.TW_log = window.TW_log || []).push({ w:pi, fan:res.fan, items:names, self:selfDrawn });
  else if (S.mode === 'net'){ /* a table with friends keeps no records */ }
  else if (pi === 0){
    profile.wins++; profile.winRun++; profile.bestFan = Math.max(profile.bestFan, res.fan);
    gain += 30 + res.fan * 10;
    const had = Object.assign({}, profile.stamps);
    news.push(...stampWin(names), ...questEvent({ kind:'win', self:selfDrawn, concealed:res.concealed, fan:res.fan, names }));
    S.rare = COLLECTION.filter(c => c.fan >= 3 && profile.stamps[c.id] && !had[c.id]);
  } else if (S.mode !== 'net') profile.winRun = 0;
  return finishHand({ pi, selfDrawn, ctx, res, val, pay, news, gain });
}
function endDraw(){
  S.turn = -1;
  if (autotest) (window.TW_log = window.TW_log || []).push({ draw:true });
  return finishHand({ pi:-1, news:[], gain:10, pay:[0,0,0,0] });
}
function dailyResultLine(got, previous){
  const points = n => n > 0 ? '+' + n : String(n);
  if (previous === undefined) return `Your first score today is ${points(got)} points.`;
  if (got > previous) return `Your best today went from ${points(previous)} to ${points(got)} points!`;
  if (got === previous) return `You matched your best today with ${points(got)} points!`;
  return `Your best today is still ${points(previous)} points.`;
}
async function finishHand(w){
  const last = S.handNo + 1 >= S.totalHands, news = w.news, me = S.players[0];
  let place = 0, order = null, dailyLine = '';
  setTension(0);
  if (!autotest && S.mode !== 'net'){
    profile.hands++; todaysQuests(); profile.quests.hands++;
    news.push(...questEvent({ kind:'hand', count: profile.quests.hands, paid: Math.max(0, -w.pay[0]) }));
    if (S.mode === 'tut'){ profile.tut = true; if (!profile.intro) profile.intro = 1; }
    else if (S.mode === 'play' && profile.intro >= 1 && profile.intro <= 3 && S.introShown) profile.intro++;
    if (S.mode === 'weekly') news.push(...weeklyResult(w));
    if (S.mode !== 'tut') news.push(...sitting());
    { const dl = dayPlayed(); if (dl) news.push(dl); }
    if (S.mode === 'daily'){
      const k = dayKey(), got = w.pay[0], had = Number.isFinite(profile.daily[k]) ? profile.daily[k] : undefined;
      if (profile.dailyLast !== k){ profile.dailyLast = k; profile.dailyDays++; }
      if (had === undefined || got > had) profile.daily[k] = got;
      dailyLine = dailyResultLine(got, had);
      news.push(...questEvent({ kind:'daily' }));
    }
    if (last){
      order = S.players.map((p, i) => ({ p, i })).sort((a, b) => b.p.score - a.p.score);
      place = order.findIndex(o => o.i === 0) + 1;
      if (S.mode === 'play' && S.totalHands > 1){
        profile.games++; w.gain += place === 1 ? 60 : place === 2 ? 30 : 10;
        const before = THEMES.filter(themeOpen).length; profile.themePts++;
        news.push(...questEvent({ kind:'match', place }));
        profile.places = (profile.places || []).concat(place).slice(-50);
        const open = THEMES.filter(themeOpen); if (open.length > before && !news.some(n => /^New table/.test(n))) news.push('New table: ' + open[open.length - 1].name + '. Find it in the Collection.');
      }
      if (S.mode === 'play') clearResume();
    }
    const r0 = rankInfo().i; profile.xp += w.gain; S.matchXp += w.gain;
    if (!last) saveBetween();
    if (rankInfo().i > r0) news.push('New rank: ' + rankInfo().name + '.');
    save();
  }
  if (autotest) return 'next';
  // what the table shows
  const win = w.pi >= 0, mine = w.pi === 0, big = win && w.res.fan >= 3;
  let parts = { groups:[], rest:[] };
  if (win){ parts = revealGroups(w.pi, w.res); S.reveal = w.pi; S.groups = parts.groups; S.revealN = 0; S.revealFast = false; }
  if (S.mode !== 'tut' && S.mode !== 'net'){ recordHand(w, parts); save(); }
  if (S.mode === 'net' && last){ order = S.players.map((p, i) => ({ p, i })).sort((a, b) => b.p.score - a.p.score); place = order.findIndex(o => o.i === 0) + 1; }
  render();
  if (win && !autotest){ for (let q = 1; q < 4; q++) react(q, q === w.pi ? 'won' : (q === (w.ctx && w.ctx.from) && !w.selfDrawn) || (w.pi === 0 && w.selfDrawn) ? 'lost' : 'idle', Infinity); }
  if (win){ fpsStart('win'); setTimeout(() => fpsStop('win'), 5200); V.pushTo(w.pi, big ? 1 : .55); if (mine) setTimeout(() => V.thump(0, true), 120); snd(mine ? (big ? 'bigwin' : 'win') : 'otherwin'); haptic(mine ? [20, 60, 20, 60, 40] : 12); callStroke(w.pi, 'win', big ? 1500 : 1000); } else snd('drawgame'); // v10: the lamp swells once for your win
  await (win ? V.winBeat() : sleep(400)); // the table's win beat (the hand laid out in the middle) runs before the results open
  if (mine && S.rare && S.rare.length){ const rr = S.rare; S.rare = null; for (const c of rr) await rareReveal(c); }
  const x = { last, big, place, order, dailyLine };
  if (S.mode === 'net'){
    NET.result(w, parts, x);
    resultSlip(w, parts, Object.assign(x, { net: true })).catch(() => {});
    await NET.waitNext();
    closeOverlay();
    return 'next';
  }
  let r = await resultSlip(w, parts, x);
  if (r === 'final') r = await finalStandings(x);
  return r;
}
function askKind(){
  return new Promise((res, rej) => {
    const my = token;
    const root = setOverlay(`<div class="first"><div class="paper" role="dialog" aria-label="How much help do you want?">
      <h2>How much help do you want?</h2><p>You can change this any time in Settings.</p>
      <div class="fb">${KINDS.map((k, i) => `<button class="tbtn ${i === 0 ? 'prime' : ''}" data-kind="${k.id}"><b>${k.name}</b><small>${k.line}</small></button>`).join('')}</div></div></div>`);
    root.querySelectorAll('[data-kind]').forEach(b => b.onclick = () => { snd('pick'); setKind(b.dataset.kind); closeOverlay(); if (my !== token) rej(ABORT); else res(); });
    setTimeout(() => { const b = root.querySelector('.prime'); if (b) b.focus({ preventScroll: true }); }, 0);
  });
}
/* the end of a game: the places on a podium, the rank you are working toward, today's quests, and what next */
function finalStandings(x){
  return new Promise((res, rej) => {
    const my = token, order = x.order, place = x.place, ri = rankInfo(), up = S.rank0 != null && ri.i > S.rank0;
    const headline = ['', 'You won the game!', '2nd place. So close!', '3rd place. Good game!', '4th place. You\'ll get them next time!'][place];
    const sub = place === 1 ? 'You finished with the most points.' : `${S.players[order[0].i].name} finished with the most points.`;
    const score = o => o.score != null ? o.score : o.p.score;
    const pod = [1, 0, 2].map(k => { const o = order[k]; return `<div class="pd p${k + 1} ${o.i === 0 ? 'me' : ''}">${faceHTML(o.i, k === 0 ? 'won' : 'happy', 'pod')}<span class="pn">${S.players[o.i].name}</span><b>${score(o)}</b><div class="pb">${k + 1}</div></div>`; }).join('');
    const o4 = order[3], qs = todaysQuests();
    const html = `<div class="overlay finalwrap"><div class="final paper" role="dialog" aria-label="Final results">
      <p class="eyebrow">Final results · ${S.totalHands} hands</p><h2>${headline}</h2><p class="fsub">${sub}</p>
      <div class="podium">${pod}</div>
      <div class="p4 ${o4.i === 0 ? 'me' : ''}">4th place: ${faceHTML(o4.i, 'lost', 'xs')}${S.players[o4.i].name}, ${score(o4)} points</div>
      <div class="frank"><span class="rseal">${ri.seal}</span><div><div class="rname">Rank: ${ri.name}<em>+${S.matchXp} XP this game</em></div><div class="bar"><i style="width:${Math.round(ri.frac * 100)}%"></i></div><small>${ri.next ? `${ri.into} of ${ri.need} XP to ${ri.next}` : 'You reached the top rank.'}</small></div></div>
      ${up ? `<div class="rankup"><span>${ri.seal}</span>New rank: ${ri.name}!</div>` : ''}
      <div class="fq"><b>Today's quests</b>${qs.map(q => `<span class="${profile.quests.done[q.id] ? 'done' : ''}"><i></i>${q.text}</span>`).join('')}</div>
      <div class="fbtns"><button class="tbtn" data-r="home">Home</button><button class="tbtn prime big" data-r="again">Play again</button></div>
    </div></div>`;
    const root = setOverlay(html);
    snd(place === 1 ? 'final1' : 'final'); if (place === 1) paintWin(1400);
    if (up) setTimeout(() => { if (my === token) snd('stamp'); }, 420); // in time with the rank stamp coming down
    root.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { snd('pick'); const v = b.dataset.r; leave(root, 200); if (my !== token) rej(ABORT); else res(v); });
    setTimeout(() => { const b = root.querySelector('.prime'); if (b) b.focus({ preventScroll: true }); }, 0);
  });
}

/* "a 6 of Dots", "an 8 of Bamboo", "an East Wind" */
const aName = t => ((t < 27 ? numOf(t) === 8 : t === 27) ? 'an ' : 'a ') + tName(t);
/* the scorer counts faan; the player reads "every win is 10 points, and each bonus doubles it": 1 faan reads ×2, 3 faan ×8 */
const dblText = f => '×' + Math.pow(2, f);
/* the names the scorer uses stay as they are; this is only what the player reads */
const ITEM_TEXT = [
  [/^Mahjong$/, () => 'Winning hand', 'Every win starts at 10 points'],
  [/^Self-drawn$/, () => 'Own draw', 'You drew the winning tile yourself'],
  [/^Concealed hand$/, () => 'Hidden hand', 'Your sets used only tiles you drew'],
  [/^Seven Pairs$/, () => 'Seven Pairs', 'Seven different pairs'],
  [/^All Chows$/, () => 'All Chows', 'Every set is a run'],
  [/^All Pungs$/, () => 'All Pungs', 'No runs, only Pungs and Kongs'],
  [/Dragon pung$/, n => 'Three ' + n.split(' ')[0] + ' Dragons', 'Three of the same Dragon doubles your points'],
  [/^Seat wind pung/, n => 'Three ' + n.match(/\((\w+)\)/)[1] + ' Winds', 'Your seat wind'],
  [/^Round wind pung/, n => 'Three ' + n.match(/\((\w+)\)/)[1] + ' Winds', 'The round wind'],
  [/Kongs?$/, n => n, 'Each Kong doubles your points'],
  [/^Own (flower|season): /, n => (/flower/.test(n) ? 'Flower bonus' : 'Season bonus'), n => n.split(': ')[1] + ' is a bonus tile that matches your seat'],
  [/^All Honors$/, () => 'Only Winds and Dragons', 'No number tiles at all'],
  [/^Full Flush$/, () => 'Full Flush', 'Every tile is from one suit'],
  [/^Half Flush$/, () => 'Half Flush', 'One suit, plus Winds or Dragons'],
  [/^Last tile of the wall$/, () => 'Last tile', 'You won on the very last tile'],
  [/^Win on a Kong replacement$/, () => 'Win after a Kong', 'You won with the extra tile after a Kong']
];
const itemText = name => { const e = ITEM_TEXT.find(e => e[0].test(name)); return e ? { label: e[1](name), why: typeof e[2] === 'function' ? e[2](name) : e[2] } : { label: name, why: '' }; };
const setWhyText = label => /Dragons/.test(label) ? 'Three of the same Dragon doubles your points' : /Wind/.test(label) ? 'Your seat wind or the round wind' : /^Kong/.test(label) ? 'Each Kong doubles your points' : '';
function typeById(id){
  for (const p of S.players) for (const x of p.hand.concat(p.melds.flatMap(m => m.tiles), p.flowers)) if (x.id === id && x.t >= 0) return x.t;
  return null;
}
// On a loss or draw, show a set the player actually made instead of just a distance.
// Keep the detailed winning tiles when the player was 1 tile from winning.
function setHighlight(w){
  if (w.pi === 0 || S.mode === 'tut' || S.mode === 'lesson' || S.mode === 'net') return '';
  const me = S.players[0], set = me.melds.at(-1);
  if (!set || me.hand.length % 3 !== 1 || stepsToWin() <= 0) return '';
  const t = set.tiles[0].t, n = numOf(t);
  const text = set.type === 'chow'
    ? `You made a Chow by lining up ${n}, ${n + 1} and ${n + 2} of ${SUIT_NAME[suitOf(t)]}!`
    : `You made a ${set.type === 'kong' ? 'Kong' : 'Pung'} by matching ${set.tiles.length} ${t >= 27 ? tName(t) + 's' : 'copies of the ' + tName(t)}!`;
  return `<div class="set-highlight"><span aria-hidden="true">${set.tiles.map(x => tileHTML(x.t)).join('')}</span>${text}</div>`;
}
function resultSlip(w, parts, x){
  const win = w.pi >= 0, mine = w.pi === 0, name = win ? S.players[w.pi].name : '', net = !!x.net;
  const winT = () => { const h = win && w.ctx && w.ctx.winId != null ? typeById(w.ctx.winId) : null; return h == null ? 'tile' : tName(h); };
  let title, lead, fed = '';
  const thrower = win && !w.selfDrawn ? S.players[w.ctx.from].name : '';
  if (!win){ title = 'No winner'; lead = 'The wall ran out of tiles before anyone won. Nobody wins or loses points.'; }
  else if (mine){ title = 'You win!'; lead = w.selfDrawn ? `You drew the winning tile yourself, so you win ${w.val} points from each player.` : `${thrower} threw away your winning tile, so you win double points from ${thrower}: ${w.val * 2}.`; }
  else {
    title = name + ' wins';
    lead = w.selfDrawn ? `${name} drew the winning tile, so each player loses ${w.val} points.` : w.ctx.from === 0 ? `You threw away the ${winT()}, the tile ${name} needed, so you lose double: ${w.val * 2} points.` : `${thrower} threw away the tile ${name} needed, so ${thrower} loses double: ${w.val * 2} points.`;
    const fedTs = x.fedTs || S.fed.filter(f => f.by === w.pi).map(f => f.t);
    if (!x.fedTs && !w.selfDrawn && w.ctx.from === 0){ const t = typeById(w.ctx.winId); if (t != null) fedTs.push(t); }
    fed = `<div class="fed"><span>${fedTs.length ? `${name} used ${fedTs.length > 1 ? 'these tiles' : 'this tile'} you threw away:` : `${name} didn't need any tile you threw away.`}</span>${fedTs.map(t => tileHTML(t)).join('')}</div>`;
  }
  // the hand itself, set by set, then each thing that scored, each with its reason in plain words
  const tilesOf = ids => ids.map(id => typeById(id)).filter(t => t != null).map(t => tileHTML(t)).join('');
  const handRow = win ? `<div class="ln hand wait"><div class="htiles">${parts.groups.map(g => `<span class="hg">${tilesOf(g.ids)}</span>`).join('')}</div><small>${parts.groups.length === 7 ? 'Seven pairs' : '4 sets + 1 pair'}</small></div>` : '';
  // the win itself is 10 points; every other line doubles it (the scorer's faan, shown as doublings)
  const line = (label, worth, why, tiles) => `<div class="ln wait"><div class="lt"><span>${label}</span>${tiles ? `<span class="lts">${tiles}</span>` : ''}${why ? `<small>${why}</small>` : ''}</div><b>${worth}</b></div>`;
  const rest = win ? parts.rest.slice().sort((a, b) => (b.name === 'Mahjong') - (a.name === 'Mahjong')) : [];
  const scoring = win ? rest.filter(i => i.name === 'Mahjong').map(i => ({ fan: i.fan, html: line('Winning hand', i.fan === 1 ? '10 points' : dblText(i.fan - 1), 'Every win starts at 10 points') }))
    .concat(parts.groups.filter(g => g.fan).map(g => ({ fan: g.fan, html: line(g.label.replace(/, hidden$/, ''), dblText(g.fan), setWhyText(g.label), tilesOf(g.ids)) })))
    .concat(rest.filter(i => i.name !== 'Mahjong').map(i => { const it = itemText(i.name), bt = /^Own (flower|season): /.test(i.name) ? BONUS_NAME.indexOf(i.name.split(': ')[1]) : -1; return { fan: i.fan, html: line(it.label, dblText(i.fan), it.why, bt >= 0 ? tileHTML(34 + bt) : '') }; })) : [];
  const dbl = win ? Math.min(w.res.fan, 8) - 1 : 0;
  const tot = win ? `<div class="ln tot wait"><div class="lt"><span>Hand value</span><small>${w.res.fan > 8 ? 'The most a hand can score' : dbl ? `10 points, doubled ${dbl === 1 ? 'once' : dbl + ' times'}` : 'A plain win, with no bonuses'}</small></div><b><i id="rPts">${w.val}</i> points</b></div>` : '';
  const pays = `<div class="payh">Points this hand</div><div class="pays">${S.players.map((pl, q) => `<div class="${w.pay[q] > 0 ? 'up' : w.pay[q] < 0 ? 'down' : ''}"><span>${q ? faceHTML(q, w.pi === q ? 'won' : w.pay[q] < 0 ? 'lost' : 'idle', 'xs') : `<i style="background:${SEAT[q].lac}"></i>`}${pl.name}</span><b>${w.pay[q] > 0 ? '+' : ''}${w.pay[q] || '0'}</b><small>Total ${pl.score}</small></div>`).join('')}</div>`;
  const ri = rankInfo();
  const rank = net ? '' : `<div class="rank"><span class="rseal">${ri.seal}</span><div><div class="rname">Rank: ${ri.name}<small>${ri.next ? `${ri.into} of ${ri.need} XP to ${ri.next}` : 'Top rank'}</small></div><div class="bar"><i style="width:${Math.round(ri.frac * 100)}%"></i></div></div><span class="rgain">+${w.gain} XP</span></div>`;
  let stand = '';
  if (net && x.last && S.totalHands > 1) stand = `<div class="stand"><div class="sth">${['', '1st place', '2nd place', '3rd place', '4th place'][x.place]}</div>${x.order.map((o, k) => { const i = o.i, sc = o.score != null ? o.score : o.p.score; return `<div class="${i === 0 ? 'me' : ''}"><span>${k + 1}</span><span><i style="background:${SEAT[i].lac}"></i>${S.players[i].name}</span><b>${sc}</b></div>`; }).join('')}</div>`;
  const opening = S.firstThrow == null ? '' : `You threw away the ${tName(S.firstThrow)} first. What if you try a different tile?`;
  const daily = x.dailyLine ? `<div class="daily-result"><strong>${x.dailyLine}</strong>${opening}</div>` : '';
  const allNews = w.news, stampN = allNews.filter(n => /^New stamp in your Collection/.test(n)).length;
  // several stamps at once read as one card, and there are never more than three cards
  const newsL = stampN > 1 ? [`${stampN} new stamps in your Collection.`].concat(allNews.filter(n => !/^New stamp in your Collection/.test(n))) : allNews;
  const icon = n => /stamp/i.test(n) ? '印' : /^Quest|goal|challenge/i.test(n) ? '✓' : /rank/i.test(n) ? '★' : /table|tile backs|rack|lamp/i.test(n) ? '◆' : /days in a row/.test(n) ? '日' : '•';
  const news = newsL.slice(0, 3).map((n, k) => `<div class="rw" style="--i:${k}"><i>${icon(n)}</i><span>${n}</span></div>`).join('') + (newsL.length > 3 ? `<div class="more">And ${newsL.length - 3} more in your Collection.</div>` : '');
  let btns;
  const onl = net && NET.online, toFinal = !net && x.last && S.totalHands > 1 && S.mode === 'play';
  if (onl && x.last) btns = `<button class="tbtn" data-r="home">Home</button><button class="tbtn prime big" data-r="online">Play again</button>`;
  else if (net) btns = `<span class="nwait" id="nWait"></span><button class="tbtn prime big" data-r="next">${x.last ? 'Back to the table' : 'Next hand'}</button>`;
  else if (S.mode === 'tut') btns = `<button class="tbtn prime big" data-r="again">Play a real game</button>`;
  else if (toFinal) btns = `<button class="tbtn prime big" data-r="final">See final results</button>`;
  else if (!x.last) btns = `<button class="tbtn prime big" data-r="next">Next hand</button>`;
  else btns = `<button class="tbtn" data-r="home">Home</button><button class="tbtn prime big" data-r="again">${S.mode === 'daily' ? 'Try the same tiles' : S.mode === 'weekly' ? 'Play again' : 'Another hand'}</button>`;
  if (S.mode === 'daily') btns = `<button class="tbtn" data-share>Share card</button>` + btns;
  const tutLine = S.mode === 'tut' && mine ? '<div class="rw"><i>★</i><span>You won your first hand! Next, play a real game against three computer players.</span></div>' : '';
  const near = x.near != null ? x.near : setHighlight(w) || nearMiss(w);
  const my = w.pay[0], payTxt = (my > 0 ? '+' : '') + my;
  // the outcome comes first: the title, one plain sentence, and your points in big type.
  // Left: your hand and how it scored. Right: the hand's value, everyone's points, and what you earned.
  const colA = win ? `<div class="sca">${handRow}<div class="lines">${scoring.map(l => l.html).join('')}</div></div>` : '';
  const colB = `<div class="scb">${daily}${tutLine ? `<div class="news">${tutLine}</div>` : ''}${tot}${pays}${fed}${near}${stand}${news ? `<div class="news">${news}</div>` : ''}</div>`; // the first win's message comes first, where it can't be cut off
  const html = `<div class="slipwrap"><div class="slip paper ${mine ? 'mine' : ''}" role="dialog" aria-label="${title}">
    <div class="shead">${win && w.pi > 0 ? faceHTML(w.pi, 'won', 'seal') : `<span class="seal" style="background:${win ? SEAT[w.pi].lac : '#5c4c37'}">${win ? '和' : '日'}</span>`}<div class="sht"><h2>${title}</h2><p class="lead">${lead}</p></div><div class="bigpay ${mine ? '' : 'land'} ${my < 0 ? 'neg' : my === 0 ? 'zero' : ''}"><b id="rPay"${mine ? ' style="visibility:hidden"' : ''}>${mine ? '+' + w.pay[0] : payTxt}</b><small>your points</small></div></div>
    <div class="sbody ${colA ? '' : 'one'}">${colA}${colB}</div>
    <div class="sfoot">${onl && x.last ? '<div class="nrated" id="nRated" hidden></div>' : ''}${rank}<div class="sbtns">${btns}</div></div></div></div>`;
  return new Promise((res, rej) => {
    const my = token, root = setOverlay(html);
    const slip = root.querySelector('.slip');
    if (onl && x.last && S.rated){ const el = slip.querySelector('#nRated'); if (el) paintRated(el, S.rated); }
    // each reward card makes a small sound as it pops in (a new rank gets the stamp), in time with its CSS delay
    slip.querySelectorAll('.news .rw').forEach((c, k) => setTimeout(() => { if (my === token && c.isConnected) snd(/rank/i.test(c.textContent) ? 'stamp' : 'pop'); }, (reducedUI() ? 0 : 600) + k * 160));
    let alive = true, done = !win;
    const finish = () => {
      if (done) return; done = true;
      slip.querySelectorAll('.wait').forEach(e => e.classList.remove('wait'));
      if (win){ const bp = slip.querySelector('#rPay'); if (bp && mine){ bp.style.visibility = ''; bp.textContent = '+' + w.pay[0]; bp.parentNode.classList.add('land'); } S.revealN = parts.groups.length; S.revealFast = true; render(); }
    };
    const go = v => { alive = false; leave(root, 200); if (my !== token) rej(ABORT); else res(v); };
    slip.addEventListener('click', e => {
      const kb = e.target.closest('[data-kind]'); if (kb){ setKind(kb.dataset.kind); go(S.mode === 'play' && !x.last ? 'next' : 'again'); return; }
      if (e.target.closest('[data-share]')){ shareCard(w); return; }
      const b = e.target.closest('[data-r]');
      if (b && onl && x.last){ finish(); go(b.dataset.r); if (b.dataset.r === 'online'){ goHome(); setTimeout(openOnline, 260); } else goHome(); return; }
      if (b && net){ finish(); b.disabled = true; b.textContent = x.last ? 'Going back to the table…' : 'Ready! Waiting for the others…'; NET.iAmNext(); return; }
      if (b){ finish(); go(b.dataset.r); return; }
      finish(); // a tap anywhere else on the slip shows the whole count at once
    });
    S.slipSkip = finish;
    const prime = slip.querySelector('.prime'); if (prime) prime.focus({ preventScroll:true });
    if (!win) return;
    // counted out line by line: the hand lays down set by set, then each thing that scored, then the total
    (async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms * (pace().f < 1 ? .6 : 1) * (reducedUI() ? .5 : 1)));
      const ok = () => alive && my === token && !done;
      const hr = slip.querySelector('.ln.hand');
      if (hr){ hr.classList.remove('wait'); const gs = [...hr.querySelectorAll(".hg")]; gs.forEach(g => g.classList.add('wait'));
        for (let k = 0; k < gs.length && ok(); k++){ gs[k].classList.remove('wait'); S.revealN = k + 1; render(); await wait(x.big ? 300 : 210); } }
      const els = [...slip.querySelectorAll('.lines .ln:not(.hand):not(.tot)')];
      const totEl = slip.querySelector('.ln.tot');
      for (let i = 0; i < els.length && ok(); i++){
        els[i].classList.remove('wait'); snd(i === els.length - 1 ? 'place' : 'tick');
        await wait(x.big ? 380 : 260);
      }
      if (!ok()) return;
      // the total appears only once every line is in, already showing its value: it never reads 0
      if (totEl) totEl.classList.remove('wait');
      const bp = mine ? slip.querySelector('#rPay') : null;
      if (bp){ bp.parentNode.classList.add('counting'); bp.style.visibility = ''; }
      for (let k = 1; k <= 12 && ok(); k++){ if (bp) bp.textContent = '+' + Math.round(w.pay[0] * k / 12 / 10) * 10; if (bp && k % 3 === 0) snd('tick'); await wait(36); }
      if (bp && ok()){ bp.parentNode.classList.add('land'); snd('place'); }
      if (ok()){ finish(); if (mine && x.big) paintWin(1700); }
    })();
  });
}

/* ---------------- your rack: the order you keep your tiles in ----------------
   Auto sort On keeps the rack sorted; Off keeps exactly the order you set for the whole hand, and a tile you have
   not placed yet waits apart on the right. The order is saved with the match, so it survives calls and a reload. */
// The keyboard rack, table layout and highlight all ask for the same
// grouped hand. Keep one result and return fresh arrays for the loose draw.
let groupedOrder;
function sortedIds(tiles){
  if (settings.sortStyle !== 'sets') return sortTiles(tiles.slice()).map(x => x.id);
  const key = tiles.map(x => x.id + ':' + x.t).join(',');
  if (groupedOrder?.key !== key) groupedOrder = { key, ids:groupSort(tiles).ids };
  return groupedOrder.ids.slice();
}
const manualRack = () => !!S && (S.manual || settings.autoSort === 'off');
function handOrder(){
  const me = S.players[0], drawn = me.hand.find(x => x.id === me.drawnId);
  if (!manualRack() || !S.order){
    const o = sortedIds(me.hand.filter(x => x.id !== me.drawnId)); if (drawn) o.push(drawn.id);
    return { ids: o, loose: drawn ? 1 : 0 };
  }
  const have = new Set(me.hand.map(x => x.id)), placed = S.order.filter(id => have.has(id)), ps = new Set(placed);
  const loose = me.hand.filter(x => !ps.has(x.id)).sort((a, b) => (a.id === me.drawnId) - (b.id === me.drawnId)).map(x => x.id);
  return { ids: placed.concat(loose), loose: loose.length };
}
function onReorder(id, ins){
  if (!S) return;
  const o = handOrder(), n = o.ids.length, placed = o.ids.slice(0, n - o.loose).filter(x => x !== id);
  placed.splice(Math.min(ins, placed.length), 0, id);
  if (!S.manual && settings.autoSort !== 'off'){ settings.autoSort = 'off'; save(); say('Auto sort off. Your order stays.', 3200); }
  S.order = placed; snd('place'); saveResumeNow(); render();
  if (typeof lessonEvent === 'function') lessonEvent('reorder');
}
function moveInRack(id, dir){
  const o = handOrder(), i = o.ids.indexOf(id); if (i < 0) return;
  const placedN = o.ids.length - o.loose, j = Math.max(0, Math.min(placedN - (i < placedN ? 1 : 0), (i < placedN ? i : placedN) + dir));
  onReorder(id, j);
}
function sortOnce(){ if (!S) return; S.order = sortedIds(S.players[0].hand); snd('place'); saveResumeNow(); render(); if (typeof lessonEvent === 'function') lessonEvent('reorder'); }
function setAutoSort(v){ if (S && v === 'off' && settings.autoSort !== 'off') S.order = handOrder().ids.filter(id => id !== S.players[0].drawnId); settings.autoSort = v; save(); if (S) render(); }
function saveResumeNow(){ if (!S || S.mode !== 'play' || autotest) return; const r = load(RKEY); if (!r || r.next) return; r.order = S.order; try { localStorage.setItem(RKEY, JSON.stringify(r)); } catch(e){} } // only the order changes: the saved turn stays exactly as it was
/* the tile type you are holding up: every visible copy of it on the table gets a cool rim */
function deadType(){
  if (!S || S.turn === -1) return null;
  if (S.holdT != null) return S.holdT;
  const id = S.selected; if (id == null) return null;
  const x = S.players[0].hand.find(h => h.id === id); return x ? x.t : null;
}
function onTable(t){ let n = 0; for (const p of S.players){ n += p.discards.filter(d => d.t === t).length; for (const m of p.melds) n += m.tiles.filter((x, i) => x.t === t && !(m.concealed && m.type === 'kong' && (i === 0 || i === 3))).length; } return n; }
function noteNew(){ /* a fresh tile waits apart on the right until you place it (manual rack) */ }
/* grouped by likely sets: finished sets first, then pairs, then two-tile starts, then loose tiles */
function groupSort(tiles){
  const c = countsOf(tiles), memo = new Map();
  const best = cc => {
    let t = 0; while (t < 34 && !cc[t]) t++;
    if (t >= 34) return { sc: 0, g: [] };
    const key = cc.join(''); if (memo.has(key)) return memo.get(key);
    let b = null;
    const tryIt = (ts, kind, pts) => { for (const x of ts) cc[x]--; const r = best(cc); for (const x of ts) cc[x]++; const sc = r.sc + pts; if (!b || sc > b.sc) b = { sc, g: [{ kind, ts }].concat(r.g) }; };
    const suit = t < 27, n = t % 9;
    if (cc[t] >= 3) tryIt([t, t, t], 'pung', 3);
    if (suit && n <= 6 && cc[t + 1] && cc[t + 2]) tryIt([t, t + 1, t + 2], 'chow', 3);
    if (cc[t] >= 2) tryIt([t, t], 'pair', 2.1);
    if (suit && n <= 7 && cc[t + 1]) tryIt([t, t + 1], 'two', 1);
    if (suit && n <= 6 && cc[t + 2]) tryIt([t, t + 2], 'two', .9);
    tryIt([t], 'one', 0);
    memo.set(key, b); return b;
  };
  const r = best(c.slice()), rank = { pung: 0, chow: 0, pair: 1, two: 2, one: 3 };
  const groups = r.g.slice().sort((a, b) => rank[a.kind] - rank[b.kind] || a.ts[0] - b.ts[0]);
  const pool = new Map(); for (const x of sortTiles(tiles.slice())){ if (!pool.has(x.t)) pool.set(x.t, []); pool.get(x.t).push(x.id); }
  return { ids: groups.flatMap(g => g.ts.map(t => pool.get(t).shift())), sets: groups };
}
