/* =========================================================
   LEARN THE TILES. A hands-on lesson of about two minutes, done on the real table: every idea is one screen,
   and every screen is finished by touching tiles, not by reading. Skippable, and it can be replayed from Settings.
   The guided first hand (a real hand with an easy deal) follows it. Nothing here touches the rules.
   ========================================================= */
let LS = null;
const LSTEPS = 10;
const lid = (t, k = 0) => t * 4 + k;                    // tile ids: four copies of every type
const lessonAllows = what => !S || S.mode !== 'lesson' || !LS ? true : !!(LS.def.allow && LS.def.allow[what]);
const LZ = 2.2;                                          // rows sit a little lower, so the lesson card never covers them
function lessonRow(types, z, s = 1.3, gapAfter = []){
  const step = 1.02 * s * 1.06, gaps = gapAfter.length * .5 * s, w = (types.length - 1) * step + gaps, out = [];
  let x = -w / 2, used = {};
  types.forEach((t, i) => { const k = used[t] = (used[t] || 0); used[t]++; out.push({ id: t < 34 ? lid(t, k) : t, t, x, z: z + LZ, s }); x += step + (gapAfter.includes(i) ? .5 * s : 0); });
  return out;
}
/* the lesson card: a new step fades in over the old one; within a step only the task line changes, with a fade */
function lessonCard(){
  const el = $('#lesson'); if (!LS){ fadeHide(el, 180); el._n = null; return; }
  const d = LS.def;
  fadeShow(el);
  if (el._n !== d.n){
    el._n = d.n;
    [...el.children].forEach(c => leave(c, 170));
    el.insertAdjacentHTML('beforeend', `<div class="lbody"><div class="le">Lesson ${d.n} of ${LSTEPS}</div><h2>${d.title}</h2><p>${d.text}</p>${d.key ? d.key : ''}<p class="lt" aria-live="polite"></p>
      <div class="lb"><button class="tbtn" data-lskip>Skip lesson</button><button class="tbtn prime" data-lnext>${d.n === LSTEPS ? 'Play with help' : 'Next'}</button></div></div>`);
    const b = el.lastElementChild;
    b.querySelector('[data-lskip]').onclick = () => endLesson(true);
    b.querySelector('[data-lnext]').onclick = () => { if (LS && (LS.done || LS.def.free)){ snd('pick'); const r = LS.res; r(); } };
  }
  const b = el.querySelector('.lbody:not(.leaving)'), lt = b.querySelector('.lt');
  lt.classList.toggle('ok', !!LS.done); swapFade(lt, LS.status || d.task || '');
  b.querySelector('[data-lnext]').disabled = !(LS.done || d.free);
}
function lessonStatus(text, done){ if (!LS) return; LS.status = text; if (done){ LS.done = true; snd('place'); } lessonCard(); fitLay(); }
/* the card must never cover a tile: if the lowest edge of the card reaches the far edge of any tile on the cloth,
   every tile (and the gap a tile will drop into) moves toward the player until there is room. Only ever down. */
/* on a screen with room, every lesson tile is laid out about a third bigger, so the dots and signs can be read */
const lessonK = () => innerWidth >= 700 && innerHeight >= 560 ? 1.35 : 1;
function scaleLay(){
  const k = lessonK(); if (k === 1 || !S || !S.lay) return;
  for (const L of S.lay.concat(LS && LS.def.hole ? [LS.def.hole] : [])){ if (L._k) continue; L._k = 1; L.x *= k; L.z = (L.z - LZ) * k + LZ; L.s = (L.s || 1) * k; }
}
function fitLay(){
  if (!LS || !S || !S.lay || !S.lay.length) return;
  const card = $('#lesson'); if (!card || card.hidden) return;
  const bottom = card.getBoundingClientRect().bottom + 24, all = S.lay.concat(LS.def.hole ? [LS.def.hole] : []);
  const top = dz => Math.min(...all.map(L => V.pointXY(L.x, L.z + dz - .75 * (L.s || 1), (L.lift || 0) + .3).y));
  let dz = 0; while (top(dz) < bottom && dz < 4) dz += .2;
  if (dz){ all.forEach(L => L.z += dz); LS.def.shift = (LS.def.shift || 0) + dz; render(); }
}
function lessonStep(def){
  return new Promise((res, rej) => {
    const my = token;
    LS = { def, done: false, status: '', res: () => { if (my !== token) rej(ABORT); else res(); }, my };
    S.lay = []; S.selected = null; S.lastDiscard = null; S.newest = null; S.ui = {};
    def.enter && def.enter(); scaleLay();
    lessonCard(); render(); setTimeout(() => { if (LS && LS.def === def) fitLay(); }, 900); // after the camera settles
  });
}
function lessonTap(hit){
  if (!LS || hit.kind !== 'tile') return !!LS;
  const L = (S.lay || []).find(x => x.id === hit.id), t = L ? L.t : null;
  if (LS.def.tap && t != null) LS.def.tap(L);
  else if (t != null) lessonStatus(lessonName(t) + '.');
  return true;
}
function lessonRackTap(id){
  if (!LS) return false;
  if (LS.def.rackTap){ LS.def.rackTap(id); return true; }
  return false;
}
function lessonEvent(name){ if (LS && LS.def.event) LS.def.event(name); }
const lessonName = t => `That's the ${tName(t)}`;
function raise(L, on = true){ L.lift = on ? .45 : 0; render(); }
const typeOfId = id => id < 136 ? Math.floor(id / 4) : 34 + (id - 136);
/* the Winds and Dragons, each with its sign; the White Dragon is the tile with an empty frame */
const HON_SIGN = ['東', '南', '西', '北', '中', '發', '▢'];
const KEY_HON = `<div class="key hon" aria-label="Key: Winds and Dragons">${['East', 'South', 'West', 'North', 'Red', 'Green', 'White'].map((n, i) => `<span>${HON_SIGN[i]}<small>${n}</small></span>`).join('')}</div>`;
const honName = t => t === 33 ? 'the White Dragon (just a blue frame)' : `the ${tName(t)} (${HON_SIGN[t - 27]})`;
const KEY_HAN = `<div class="key" aria-label="Key: Chinese numbers 1 to 9">${HAN_NUM.map((h, i) => `<span>${h}<small>${i + 1}</small></span>`).join('')}</div>`;
const pause = ms => new Promise(r => setTimeout(r, ms));
/* a tile thrown onto the table by another seat, as in a real game */
async function lessonThrow(from, t, k){
  const d = { id: lid(t, k), t }; S.players[from].discards.push(d); S.lastDiscard = { id: d.id, from }; S.newest = { id: d.id, t, from }; snd('place'); render();
  await V.whenLanded(d.id); return d;
}

function startLesson(first){
  newMatch({ mode: 'lesson' });
  Object.assign(S, { slot: new Map(), wall: [], lay: [], manual: true, order: [], turn: 0, lessonFirst: !!first });
  closeOverlay();
  showScreen('game'); V.setHelpers(settings.helpers); V.resize(); document.body.classList.add('inlesson');
  runLesson();
}
function endLesson(skipped){
  const first = S && S.lessonFirst;
  LS = null; lessonCard(); V.setHelpers(settings.helpers); document.body.classList.remove('inlesson');
  profile.lessonDone = true;
  if (skipped){ if (first){ profile.tut = true; save(); startGame('play'); } else { save(); goHome(); } return; }
  save(); startGame('tut');
}
async function runLesson(){
  const me = S.players[0];
  try {
    /* 1. the goal, shown before anything else: a finished winning hand */
    await lessonStep({ n: 1, title: 'How to win', text: 'You win by making 4 sets and 1 pair before the other players. Here, each set has 3 matching tiles or 3 numbers in a row.',
      task: 'Find the group of 2 matching tiles. That’s a pair. Tap either one.',
      enter(){ const r1 = lessonRow([0,1,2, 13,14,15, 24,24,24], 0, 1.1, [2, 5]), r2 = lessonRow([31,31,31, 27,27], 2.2, 1.1, [2]); S.lay = r1.concat(r2); },
      tap(L){
        if (LS.done) return;
        // Trace the whole group the player touched, so the difference between 3 and 2 is visible.
        const first = Math.floor(S.lay.indexOf(L) / 3) * 3;
        const group = S.lay.slice(first, first + 3);
        LS.group = new Set(group.map(x => x.id));
        S.lay.forEach(x => x.lift = LS.group.has(x.id) ? .45 : 0);
        render();
        if (group.length === 2) lessonStatus('You found the pair of East Winds! The other 4 groups are sets.', true);
        else if (group[0].t === group[1].t) lessonStatus('Those 3 tiles match. A pair has only 2 tiles. Tap the pair at the bottom right.');
        else lessonStatus('Those 3 numbers go in order. Tap the group of 2 matching tiles at the bottom right.');
      } });
    /* 2 to 5. the three suits, each just the numbers 1 to 9 */
    await lessonStep({ n: 2, title: 'Dots', text: 'Dots tiles go from 1 to 9. Count the circles to find the number.',
      task: 'Tap the tile with 5 circles.',
      enter(){ S.lay = lessonRow([9,10,11,12,13,14,15,16,17], 0); },
      tap(L){ if (LS.done) return; if (L.t === 13){ raise(L); lessonStatus('That\'s the 5 of Dots! Each circle counts, whatever its color.', true); } else lessonStatus(`That one has ${numOf(L.t)} circle${numOf(L.t) > 1 ? 's' : ''}. Tap the one with 5.`); } });
    await lessonStep({ n: 3, title: 'Bamboo', text: 'Count the sticks on each Bamboo tile. The 1 of Bamboo shows a bird instead of a stick.',
      task: 'Tap the bird.',
      enter(){ S.lay = lessonRow([18,19,20,21,22,23,24,25,26], 0); this.want = 18; },
      tap(L){
        if (LS.done) return;
        if (L.t === this.want){ raise(L); if (this.want === 18){ this.want = 24; lessonStatus('The bird means 1. Now tap the tile with 7 sticks.'); } else lessonStatus('You found the 7 of Bamboo!', true); }
        else lessonStatus(`${lessonName(L.t)}.` + (this.want === 18 ? ' Look for the bird.' : ' Count the sticks until you find 7.'));
      } });
    await lessonStep({ n: 4, title: 'Characters', text: 'Look at the top of each tile for a Chinese number. The red symbol below stays the same.',
      key: KEY_HAN, task: 'Tap the 4 of Characters. Look for 四 at the top.',
      enter(){ S.lay = lessonRow([0,1,2,3,4,5,6,7,8], 0); this.want = 3; },
      tap(L){
        if (LS.done) return;
        if (L.t === this.want){ raise(L); if (this.want === 3){ this.want = 7; lessonStatus('You found 四, which means 4. Now tap the 8 of Characters (八).'); } else lessonStatus('You found the 8 of Characters! The 2 strokes form 八.', true); }
        else lessonStatus(`That top sign is ${HAN_NUM[numOf(L.t) - 1]}, which means ${numOf(L.t)}. Find ${HAN_NUM[this.want]}.`);
      } });
    await lessonStep({ n: 5, title: 'Three suits', text: 'Each family of numbered tiles is called a suit. The 3 suits are Dots, Bamboo and Characters.',
      task: 'Tap the 6 in each row.',
      enter(){ S.lay = lessonRow([9,10,11,12,13,14,15,16,17], -.4, 1.2).concat(lessonRow([18,19,20,21,22,23,24,25,26], 1.7, 1.2), lessonRow([0,1,2,3,4,5,6,7,8], 3.8, 1.2)); this.got = new Set(); },
      tap(L){
        if (LS.done) return;
        if (numOf(L.t) === 6 && L.t < 27){ if (!this.got.has(L.t)){ this.got.add(L.t); raise(L); } lessonStatus(this.got.size === 3 ? 'You found all 3! Each of these tiles has 4 copies in the game.' : `You found the ${tName(L.t)}. Tap a 6 in another row.`, this.got.size === 3); }
        else lessonStatus(`${lessonName(L.t)}. Look for the 6 in each row.`);
      } });
    /* 6. winds and dragons */
    const honors = [27,28,29,30,31,32,33];
    await lessonStep({ n: 6, title: 'Winds and Dragons', text: 'The 4 Winds and 3 Dragons have no numbers. They only match identical tiles.',
      key: KEY_HON, task: 'Tap the tile in the bottom row that matches the one above.',
      enter(){ this.targets = [28, 32]; this.k = 0; this.lay(); },
      lay(){ const tg = this.targets[this.k], dz = this.shift || 0; S.lay = lessonRow(honors, 2.6).concat([{ id: lid(tg, 3), t: tg, x: 0, z: -.4 + LZ, s: 1.3, lift: .5, held: true }]); scaleLay(); if (dz) S.lay.forEach(L => L.z += dz); render(); },
      tap(L){
        if (LS.done) return;
        if (L.held){ lessonStatus(`This is ${honName(L.t)}. Find the same tile in the row below it.`); return; }
        const tg = this.targets[this.k];
        if (L.t === tg){
          raise(L);
          if (++this.k < this.targets.length){ lessonStatus(`You matched ${honName(tg)}! Now tap the next match.`); setTimeout(() => { if (LS && LS.def.n === 6) this.lay(); }, 900); }
          else lessonStatus(`You matched ${honName(tg)}! Both tiles have the same green sign.`, true);
        } else lessonStatus(`That's ${honName(L.t)}. Look for ${honName(tg)} in the bottom row.`);
      } });
    /* 7. the three kinds of set */
    await lessonStep({ n: 7, title: 'How to make a set', text: 'A Chow is 3 numbers in a row in the same suit. A Pung is 3 identical tiles. A Kong is 4 identical tiles.',
      task: 'Tap the tile below that goes with the 5 and 6 of Bamboo.',
      enter(){
        const top = lessonRow([10,11,12, 31,31,31, 8,8,8,8], -.6, 1.05, [2, 5]), mid = lessonRow([22,23,null], 1.5, 1.15);
        this.hole = mid.find(x => x.t == null); S.lay = top.concat(mid).filter(x => x.t != null);
        S.lay.push({ id: lid(24, 2), t: 24, x: -2.6, z: 4.4 + LZ, s: 1.15, cand: true }, { id: lid(15, 2), t: 15, x: 0, z: 4.4 + LZ, s: 1.15, cand: true }, { id: lid(30, 2), t: 30, x: 2.6, z: 4.4 + LZ, s: 1.15, cand: true });
      },
      tap(L){
        if (!L.cand){
          const g = L.t === 31 ? 'These 3 Red Dragons make a Pung.' : L.t === 8 ? 'These 4 copies of the 9 of Characters make a Kong. It counts as 1 set.' : L.t < 18 ? 'The 2, 3 and 4 of Dots make a Chow.' : 'Tap the 7 of Bamboo in the bottom row to finish the Chow.';
          lessonStatus(g); return;
        }
        if (LS.done) return;
        if (L.t === 24){ Object.assign(L, { x: this.hole.x, z: this.hole.z, cand: false }); render(); lessonStatus('You made a Chow! The 5, 6 and 7 are all Bamboo tiles.', true); }
        else if (L.t === 15) lessonStatus('That\'s the 7 of Dots. Tap the 7 of Bamboo so all 3 tiles are in the same suit.');
        else lessonStatus('That\'s the North Wind. A Chow needs numbers, so look for the 7 of Bamboo.');
      } });
    /* 8. a turn: draw one, throw one */
    await lessonStep({ n: 8, title: 'Your turn', text: 'The 13 tiles at the bottom are your hand. On most turns, you draw 1 tile, then throw 1 away.',
      task: 'Tap the face-down tiles to draw a tile. This stack is called the wall.', allow: { arrange: true },
      enter(){
        me.hand = [0,1,2,4,12,13,24,25,26,31,31,27,29].map((t, i) => ({ id: lid(t, 2 + (t === 31 && i === 10 ? 1 : 0)), t })); S.order = sortTiles(me.hand.slice()).map(x => x.id);
        S.lay = [-1.2, 0, 1.2].flatMap((x, i) => [0, 1].map(k => ({ id: lid(19 + i, k + 2), t: 19 + i, x: x - 4.5, z: -.6 + LZ, s: 1, down: true, lift: k * .704, wall: true })));
        this.phase = 0;
      },
      tap(L){
        if (this.phase !== 0) return;
        if (!L.wall) return lessonStatus('Tap the face-down tiles on the left. That\'s the wall.');
        this.phase = 1; S.lay = S.lay.filter(x => x !== L);
        const d = { id: lid(17, 3), t: 17 }; me.hand.push(d); me.drawnId = d.id; snd('draw');
        S.lay.forEach(x => x.snd = null);
        lessonStatus('You drew the 9 of Dots. The West Wind (西) has no match. Tap it twice or drag it up to throw it away.');
        LS.def.allow = { arrange: true, throw: true };
        this.throwIt();
      },
      async throwIt(){
        const west = me.hand.find(x => x.t === 29);
        const v = await waitHuman({ mode: 'discard', actions: [], coach: '', only: west.id, onlyFn: () => lessonStatus('Look for 西 on the West Wind. Tap it twice or drag it up.') });
        const x = removeById(me, v.id); me.drawnId = null; me.discards.push(x); S.lastDiscard = { id: x.id, from: 0 };
        // The 9 of Dots now belongs to the hand. Close the gap without undoing a manual sort.
        S.order = handOrder().ids; S.selected = null;
        LS.def.allow = { arrange: true }; render(); await V.whenLanded(x.id);
        lessonStatus('You drew 1 tile and threw 1 away. You have 13 tiles again.', true);
      } });
    /* 9. taking a tile someone else throws away */
    await lessonStep({ n: 9, seats: [3], title: 'Taking a thrown tile', text: 'Buttons appear when you can take a thrown tile to finish a set. Tap Pass to skip it.',
      task: 'Watch Mei the Crane, the player on your left.', allow: { arrange: true },
      enter(){ me.discards = []; this.go(); },
      async go(){
        const my = token, alive = () => LS && LS.def.n === 9 && token === my;
        await pause(1100); if (!alive()) return;
        const d = await lessonThrow(3, 14, 3); if (!alive()) return;
        const o = { ron: false, pung: false, kong: false, chows: [12] }; // the lesson table has no wall, so the run is offered by hand: 4, 5, 6 of Dots
        while (true){
          lessonStatus('Mei threw away the 6 of Dots. Tap Chow to put it with your 4 and 5 of Dots.');
          snd('offer');
          const act = await waitHuman({ mode: 'claim', level: 'guided', examples: [12, 13], actions: claimActions(o, d).map(a => Object.assign(a, { sub: a.kind === 'chow' ? ['You make 4-5-6 of Dots.'] : a.sub })), head: { t: 14, seat: 3, text: 'Mei threw away', name: tName(14) }, coach: '' });
          if (act && act.type === 'chow'){ makeMeld(0, { type: 'chow', start: act.start }, d); S.players[3].discards.pop(); S.lastDiscard = null; S.newest = null; snd('chow'); callStroke(0, 'chow'); render(); break; }
          lessonStatus('Tap Chow to take the 6 of Dots this time.'); await pause(1200); if (!alive()) return;
        }
        await V.whenLanded(d.id); if (!alive()) return;
        lessonStatus('Everyone can see your Chow now. For a Chow, take a tile only from your left. For a Pung or Kong, you can take one from anyone.', true);
      } });
    /* 10. winning, and what a win is worth */
    await lessonStep({ n: 10, seats: [1], title: 'Winning', text: 'Here you have 3 sets, a pair of East Winds and 2 Red Dragons. You need 1 more Red Dragon to finish your last set.',
      task: 'Watch Bao the Panda on your right.', allow: { arrange: true },
      enter(){
        for (const p of S.players){ p.discards = []; p.melds = []; }
        const used = {}; me.hand = [0,1,2,12,13,14,24,25,26,31,31,27,27].map(t => { const k = used[t] = (used[t] || 0); used[t]++; return { id: lid(t, k), t }; });
        me.drawnId = null; S.order = sortTiles(me.hand.slice()).map(x => x.id);
        this.go();
      },
      async go(){
        const my = token, alive = () => LS && LS.def.n === 10 && token === my;
        await pause(1300); if (!alive()) return;
        const d = await lessonThrow(1, 31, 2); if (!alive()) return;
        const o = { ron: true, pung: false, kong: false, chows: [] };
        while (true){
          lessonStatus('Tap Win to take the Red Dragon! You can win with a tile you draw or one anyone throws away.');
          snd('offer');
          const act = await waitHuman({ mode: 'claim', level: 'guided', examples: [31], actions: claimActions(o, d), head: { t: 31, seat: 1, text: 'Bao threw away', name: tName(31) }, coach: '' });
          if (act && act.type === 'ron'){ S.players[1].discards.pop(); me.hand.push(d); S.order = sortTiles(me.hand.slice()).map(x => x.id); S.lastDiscard = null; S.newest = null; callStroke(0, 'win'); snd('win'); render(); break; }
          lessonStatus('Tap Win to take the Red Dragon. You can win on a throw from any player.'); await pause(1200); if (!alive()) return;
        }
        await V.whenLanded(d.id); if (!alive()) return;
        lessonStatus('You won with 4 sets and 1 pair! A win starts at 10 points. Each bonus, like your 3 Red Dragons, doubles your points.', true);
      } });
    endLesson(false);
  } catch(e){ if (e !== ABORT) console.error(e); LS = null; lessonCard(); document.body.classList.remove('inlesson'); }
}

/* the first launch: one question */
function firstQuestion(){
  const root = setOverlay(`<div class="first"><div class="paper" role="dialog" aria-label="Welcome">
    <h2>Have you played Mahjong before?</h2>
    <div class="fb">
      <button class="tbtn prime" data-k="new"><b>No, teach me</b><small>Learn the tiles, then play with help.</small></button>
      <button class="tbtn" data-k="casual"><b>Yes, a little</b><small>Start a game with some tips.</small></button>
      <button class="tbtn" data-k="veteran"><b>Yes, I know it well</b><small>Start a game without tips.</small></button>
    </div></div></div>`);
  root.querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
    const k = b.dataset.k; arm(); setKind(k); profile.asked = true; save(); closeOverlay();
    if (k === 'new') startLesson(true); else { profile.tut = true; save(); startGame('play'); }
  });
  setTimeout(() => { const b = root.querySelector('.prime'); if (b) b.focus({ preventScroll: true }); }, 0);
}
window.TW_lesson = () => LS;
