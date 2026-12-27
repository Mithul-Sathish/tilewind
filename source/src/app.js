/* =========================================================
   TABLE TALK: the thin layer of type over the 3D table
   ========================================================= */
const $ = s => document.querySelector(s);
/* ---------------- motion for the type layer: nothing appears or vanishes in one frame ----------------
   Panels fade and rise a few pixels (160 to 260 ms); what leaves fades while what replaces it fades in.
   Only opacity and transform are animated. With reduced motion the CSS keeps the fades and drops the movement. */
const reducedUI = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function leave(el, ms = 180){
  if (!el || el.classList.contains('leaving')) return;
  if (el.lockedScreen) el.lockedScreen.inert = false;
  el.inert = true;
  el.classList.add('leaving'); el.style.pointerEvents = 'none'; el.setAttribute('aria-hidden', 'true');
  el.removeAttribute('id'); el.querySelectorAll('[id]').forEach(e => e.removeAttribute('id')); // so the page that replaces it owns its ids
  setTimeout(() => el.remove(), ms);
}
const overlayOpen = () => [...$('#overlayRoot').children].some(c => !c.classList.contains('leaving'));
const overlayEl = sel => $('#overlayRoot').querySelector(`:scope > :not(.leaving) ${sel}, :scope > ${sel}:not(.leaving)`);
function setOverlay(html){ const r = $('#overlayRoot'); [...r.children].forEach(c => leave(c)); r.insertAdjacentHTML('beforeend', html); return r.lastElementChild; }
// While experimenting with tiles, keep both keyboard and pointer actions
// inside the dialog. Clicking its text should leave Escape working too.
function practiceOverlay(html){
  const root = setOverlay(html);
  root.tabIndex = -1;
  root.lockedScreen = $('#screen-' + screenNow);
  if (root.lockedScreen) root.lockedScreen.inert = true;
  return root;
}
function closeOverlay(){ [...$('#overlayRoot').children].forEach(c => leave(c)); }
/* swap the contents of a line: the old words fade out where they are while the new ones fade in over them */
function swapFade(el, html){
  if (el._h === html) return; el._h = html;
  const old = [...el.children].filter(c => c.classList.contains('sw-in') || !c.classList.contains('sw-out'));
  old.forEach(c => { c.inert = true; c.classList.remove('sw-in'); c.classList.add('sw-out'); setTimeout(() => c.remove(), 170); });
  if (html){ const n = document.createElement('span'); n.className = 'sw-in'; n.innerHTML = html; el.appendChild(n); }
}
/* hide with a fade instead of a cut */
function fadeHide(el, ms = 160){
  if (!el || el.hidden || el.classList.contains('fading')) return;
  el.classList.add('fading'); clearTimeout(el._ft);
  el._ft = setTimeout(() => { el.hidden = true; el.classList.remove('fading'); }, ms);
}
function fadeShow(el){ if (!el) return; clearTimeout(el._ft); el.classList.remove('fading'); el.hidden = false; }
const helperMark = t => t < 27 ? `<i class="hm s${suitOf(t)}">${t % 9 + 1}</i>` : t < 31 ? `<i class="hm w">${'ESWN'[t - 27]}</i>` : '';
function tileHTML(t, cls = ''){ return `<span class="tile f${t} ${cls}" data-t="${t}" title="${tName(t)}" role="img" aria-label="${tName(t)}">${settings.helpers ? helperMark(t) : ''}</span>`; }
const rowHTML = (ts, cls = '') => `<div class="row">${ts.map(t => t === null ? '<span class="gap"></span>' : tileHTML(t, cls)).join('')}</div>`;
function injectTileCSS(){
  const st = document.createElement('style');
  st.textContent = V.IMG.map((u, t) => `.f${t}{background-image:url(${u})}`).join('');
  document.head.appendChild(st);
}
const GLYPH = { win:'和', pung:'碰', chow:'上', kong:'槓' };
let tenseNow = -1;
function render({ rackOnly = false } = {}){
  if (!S || autotest) return;
  const me = S.players[0], ui = S.ui || {};
  const canDiscard = ui.mode === 'discard';
  // the hand, mirrored as real buttons for keyboards and screen readers
  const hand = $('#hand');
  const ord = handOrder(), byId = new Map(me.hand.map(x => [x.id, x]));
  const tab = canDiscard || ui.mode === 'chowpick' ? 0 : -1;
  const handKey = S.turn === -1 ? '' : ord.loose + '/' + ord.ids.map(id => id + ':' + byId.get(id).t).join(',');
  // Most draws and throws belong to the other seats. Keep the keyboard
  // buttons and their focus intact while our rack is unchanged.
  if (hand._key !== handKey){
    const focusedId = document.activeElement?.closest('#hand .tile')?.dataset.id;
    hand._key = handKey;
    hand.innerHTML = S.turn === -1 ? '' : ord.ids.map((id, i) =>
      `<button class="tile ${i >= ord.ids.length - ord.loose ? 'drawn' : ''}" data-id="${id}" role="option" tabindex="${tab}" aria-label="${tName(byId.get(id).t)}" aria-selected="false"></button>`).join('');
    hand._selected = null;
    if (focusedId) hand.querySelector(`[data-id="${focusedId}"]`)?.focus();
  } else if (hand._tab !== tab){
    // A Pung or Chow already moved the tiles. Just enable the same buttons.
    for (const b of hand.children) b.tabIndex = tab;
  }
  hand._tab = tab;
  // The same buttons stay focused when a player compares two possible throws.
  if (hand._selected !== S.selected){
    if (hand._selected != null) hand.querySelector(`[data-id="${hand._selected}"]`)?.setAttribute('aria-selected', 'false');
    if (S.selected != null) hand.querySelector(`[data-id="${S.selected}"]`)?.setAttribute('aria-selected', 'true');
    hand._selected = S.selected;
  }
  // the action bar: the tile on offer, then one button per choice. Each button shows the set it makes and,
  // in small type, what it does for you; nothing else is printed above it, so nothing stacks up
  const acts = ui.actions || [], lvl = ui.level || callLevel(), showRec = (lvl === 'guided' && settings.coach === 2) || S.showRec || S.mode === 'tut';
  const head = acts.length && ui.head ? ui.head : null;
  const key = acts.map(a => a.label + (a.sub || []).join() + (a.tiles || []).join() + (showRec && a.rec)).join('|') + lvl + ui.mode + (head ? head.t + head.text : '');
  const box = $('#actions');
  if (box._k !== key){
    box._k = key;
    box.className = 'lv-' + lvl + (ui.mode === 'claim' ? ' claim' : '');
    // the old row fades where it stood; the new buttons rise in one after another, 30 ms apart
    [...box.children].forEach(c => { if (c.classList.contains('leaving')) return; c.classList.add('actout'); leave(c, 150); });
    const kb = a => a.key && a.key.length === 1 && a.key !== ' ' ? `<kbd>${a.key.toUpperCase()}</kbd>` : a.key === ' ' ? '<kbd>Space</kbd>' : '';
    if (acts.length) box.insertAdjacentHTML('beforeend', `<div class="cbar">${head ? `<div class="offer">${head.seat ? faceHTML(head.seat, 'idle', 'sm') : ''}${tileHTML(head.t)}<span><small>${head.text}</small><b>${head.name}</b></span></div>` : ''}<div class="calls">${acts.map((a, i) =>
      `<button class="call k-${a.kind} ${showRec && a.rec ? 'rec' : ''}" data-act="${i}" style="--i:${i}"><span class="lb">${a.label}${a.tiles ? `<span class="pv">${a.tiles.map(t => tileHTML(t)).join('')}</span>` : ''}</span>${(a.sub || []).map(x => `<small>${x}</small>`).join('')}${kb(a)}${showRec && a.rec ? '<i class="tipb">Tip</i>' : ''}</button>`).join('')}</div></div>`);
  }
  document.body.classList.toggle('acting', acts.length > 0);
  if (acts.length) placeActions();
  document.body.classList.toggle('moment', !!ui.moment);
  document.body.classList.toggle('picking', ui.mode === 'chowpick');
  // one quiet line, and the tiles you are waiting for
  if (S.say && S.say.alive && !S.say.alive()){ S.say = null; setTimeout(sayNext, 0); } // a message about a tile goes as soon as the tile does
  let msg = acts.length ? '' : S.say && S.say.until > Date.now() ? S.say.text : S.callout ? '' : (ui.coach || ''); // a tip bubble already says what the turn line would
  // while the others play, name what was just thrown so the table is easy to follow
  if (!msg && S.turn > 0 && S.lastDiscard && S.lastDiscard.from > 0){ const d = S.players[S.lastDiscard.from].discards.slice(-1)[0]; if (d && d.id === S.lastDiscard.id) msg = `${faceHTML(S.lastDiscard.from, 'idle', 'xs')}${S.players[S.lastDiscard.from].name} threw away ${aName(d.t)} ${tileHTML(d.t)}`; }
  swapFade($('#coach'), msg || '');
  const preview = previewThrow(byId.get(S.selected));
  $('#strip').classList.toggle('preview', !!preview);
  let g = '';
  if (S.turn !== -1 && S.mode !== 'lesson' && !V.dealing()){
    if (me.hand.length % 3 === 1) S.waits = myWaits();
    const w = preview ? preview.waits || [] : S.waits || [];
    if (w.length && (preview || me.hand.length % 3 === 1 || S.wasReady)){
      const canShow = preview && canPlanThrow() && w.some(x => x.left);
      const label = canShow ? 'Tap a tile to see a win after this throw.'
        : preview ? 'After this throw, you need' : '1 tile from winning! You need';
      g = `<span class="near ready">${label}</span>` + w.map(x => {
        const art = tileHTML(x.t) + `<i>${x.left}</i>`;
        if (canShow && x.left) return `<button class="ghost" data-plan-draw="${x.t}" aria-label="Show how to win with the ${tName(x.t)}, ${x.left} hidden">${art}</button>`;
        return `<span class="ghost ${x.left ? '' : 'none'}" title="${tName(x.t)}: ${x.left} still hidden">${art}</span>`;
      }).join('');
    } else if (settings.coach === 2 && me.hand.length){
      // The coach just scored each possible throw. Reuse the minimum
      // distance even when defensive advice ranks a different tile first.
      const st = preview ? preview.sh : ui.choices?.length ? Math.min(...ui.choices.map(c => c.sh)) : stepsToWin();
      if (st > 0 && st < 9) g = `<span class="near dim"><b>${st + 1}</b> tiles from winning</span>`;
    }
  }
  swapFade($('#ghosts'), g);
  $('#bPlan').hidden = !canPlanThrow();
  $('#bSort').hidden = !manualRack();
  $('#bReact').hidden = S.mode !== 'net';
  placeTags(); handPill(); renderOpps();
  const tense = S.turn !== -1 && (S.wasReady || S.wall.length < 16) ? 1 : 0;
  if (tense !== tenseNow){ tenseNow = tense; setTension(tense); }
  if (rackOnly) V.fx(); else V.sync();
  placeCallout();
  if (S.mode === 'net'){ NET.push(); drawTimer(); }
}
// resize() writes both measurements inline. Reading computed style here
// would flush layout immediately after inserting the claim buttons.
const cssPx = n => parseFloat(document.documentElement.style.getPropertyValue(n)) || 0;
/* the top edge of your own name plate on screen (it sits on the table just above the strip) */
function plaqueTop(){ const q = S && S.mode !== 'lesson' ? V.plaqueXY(0) : null; return q ? q.y - 18 : innerHeight - cssPx('--handH') - cssPx('--stripH'); }
/* the action bar lives in the strip between your name plate and your rack. On a narrow phone the strip is full,
   so the bar sits just above the plate instead. Either way it never covers the plate. */
function placeActions(){
  const box = $('#actions'); if (!box) return;
  const hh = cssPx('--handH'), sh = cssPx('--stripH');
  if (innerWidth >= 720) box.style.bottom = (hh + 2) + 'px';
  else box.style.bottom = Math.max(hh + sh + 6, innerHeight - plaqueTop() + 6) + 'px';
}
/* where the hand stands: which hand of the game, and how many tiles are left to draw */
function handPill(){
  const el = $('#hpill'); if (!el) return;
  const on = S && S.turn !== -1 && S.mode !== 'lesson' && S.wall && !V.dealing();
  if (!on){ if (!el.hidden) fadeHide(el); el._k = ''; return; }
  const n = S.wall.length, many = S.totalHands > 1, k = n + ':' + S.handNo + ':' + S.totalHands;
  if (el._k !== k){
    el._k = k;
    el.innerHTML = `${many ? `<span><b>Hand ${S.handNo + 1}</b> of ${S.totalHands}</span><i></i>` : ''}<span><b>${n}</b> <span class="tw">${n === 1 ? 'tile' : 'tiles'} </span>left</span><u style="--f:${Math.max(0, Math.min(1, n / 90)).toFixed(3)}"></u>`;
    el.classList.toggle('low', n < 20);
  }
  fadeShow(el);
  // the plate of the player across sits at the top middle on some screens: then the pill moves beside the menu button
  const q = V.plaqueXY(2); el.classList.toggle('side', innerWidth < 560 || (!!q && q.y < 62));
}
/* the opponents' corner cards: portrait, name and points. The face reacts to what happens: thinking on their turn,
   happy when they make a set, a big grin when they win, a wobble when they lose. Redrawn only when something changes. */
function react(seat, expr, ms = 2000){
  if (!S || autotest) return;
  // Expressions appear only on the portraits. The claim itself already
  // syncs the 3D table, and a smile fading out should not do that again.
  const reaction = { expr, until: ms === Infinity ? Infinity : Date.now() + ms };
  (S.react = S.react || {})[seat] = reaction;
  renderOpps(); placeSeatTags();
  if (ms !== Infinity) setTimeout(() => {
    if (S?.react?.[seat] === reaction){ renderOpps(); placeSeatTags(); }
  }, ms + 30);
}
function exprOf(seat){
  const r = S.react && S.react[seat];
  if (r && r.until > Date.now()) return r.expr;
  return S.turn === seat ? 'think' : 'idle';
}
function renderOpps(){
  const el = $('#opps'); if (!el) return;
  const on = S && S.mode !== 'lesson' && S.players;
  if (!on){ if (!el.hidden) fadeHide(el); return; }
  // A reaction changes just one portrait. Keep the other two SVG trees
  // and all the seat labels in place when a tile changes hands.
  if (!el.children.length){
    el.innerHTML = [1, 2, 3].map(s => `<div class="opp" data-seat="${s}" style="--c:${SEAT[s].lac}"><span></span><span><b></b><small></small></span></div>`).join('');
  }
  for (const card of el.children){
    const s = +card.dataset.seat, p = S.players[s], expr = exprOf(s);
    card.classList.toggle('on', S.turn === s);
    if (card._expr !== expr || card._name !== p.name || card._mode !== S.mode){
      card.classList.toggle('pop', !!card._expr && card._expr !== expr && expr !== 'idle' && expr !== 'think');
      card.firstElementChild.outerHTML = faceHTML(s, expr);
      if (card._name !== p.name) card.lastElementChild.firstElementChild.textContent = p.name;
      card._expr = expr; card._name = p.name; card._mode = S.mode;
    }
    if (card._score !== p.score){
      card.lastElementChild.lastElementChild.textContent = p.score;
      card._score = p.score;
    }
  }
  if (el.hidden || el.classList.contains('fading')) fadeShow(el);
}
function placeCallout(){
  const el = $('#callout'), c = S && S.callout;
  document.body.classList.toggle('tipup', !!c);
  if (!c){ fadeHide(el); el._k = ''; return; }
  const was = el.hidden || el.classList.contains('fading'); fadeShow(el);
  const k = c.text + !!c.more;
  if (el._k !== k){ el._k = k; el.innerHTML = `<p>${c.text}</p>${c.more ? '<button class="tbtn prime" data-more>Continue</button>' : ''}`; if (!was){ el.classList.remove('renew'); void el.offsetWidth; el.classList.add('renew'); } }
  // the bubble always sits above your name plate and the strip, so it never covers the turn line, the helper chip or
  // the plate; a thin stem with an arrow reaches down to the exact tile it is about
  const hh = cssPx('--handH'), sh = cssPx('--stripH'), above = Math.max(hh + sh + 8, innerHeight - plaqueTop() + 6);
  let ax = innerWidth / 2, bottom = above, stem = 0;
  if (c.at === 'tile'){ const p = V.handXY(c.id); if (p){ ax = p.x; if (innerWidth >= 720) stem = Math.max(0, p.y - (innerHeight - above) - 16); } } // on a phone the plate sits between: the arrow just lines up with the tile
  else if (c.at === 'actions'){ const bar = $('#actions .cbar:not(.actout)') || $('#actions .cbar'), top = Math.min(bar ? bar.getBoundingClientRect().top : innerHeight - hh - sh, plaqueTop()); bottom = innerHeight - top + 10; }
  else if (c.at === 'ghosts'){ const g = $('#ghosts'), r = g && g.getBoundingClientRect(); if (r && r.width) ax = r.left + Math.min(r.width / 2, 60); }
  const w = Math.min(340, innerWidth - 24), left = Math.max(12, Math.min(innerWidth - 12 - w, ax - w / 2));
  el.style.width = w + 'px'; el.style.left = left + 'px'; el.style.bottom = bottom + 'px';
  el.style.setProperty('--ax', Math.max(18, Math.min(w - 18, ax - left)) + 'px'); el.style.setProperty('--stem', stem + 'px');
  if (c.more){ const b = el.querySelector('[data-more]'); if (b && !document.activeElement.closest('#callout') && !overlayOpen()) b.focus({ preventScroll:true }); }
}

/* a call, painted across the table in the caller's colour */
function callStroke(pi, type, ms = 950){
  if (autotest || !S) return;
  if (S.mode === 'net') NET.fx('stroke', { pi, type, ms });
  if (type !== 'win') snd('st-' + type, pi === 0 ? 1 : .45); // your own calls ring out; the others' are quieter
  if (pi > 0 && type !== 'win') react(pi, 'happy', 2000);
  const p = V.seatXY(pi, pi === 0 ? 5 : 6.5), el = document.createElement('div');
  el.className = type === 'win' ? 'stroke win-call' : 'stroke'; el.style.left = p.x + 'px'; el.style.top = p.y + 'px'; el.style.color = SEAT[pi].bright; el.style.setProperty('--sc', SEAT[pi].bright); el.style.setProperty('--ms', ms + 'ms');
  // the English word leads, big; the Chinese character is a small stamp beside it
  const word = type === 'win' ? (pi === 0 ? 'You win!' : 'Mahjong!') : type[0].toUpperCase() + type.slice(1) + '!';
  el.innerHTML = `<span class="sw">${word}<b>${GLYPH[type]}</b></span>${type === 'win' && pi === 0 ? '' : `<small>${pi === 0 ? 'You' : S.players[pi].name}${type === 'win' ? ' wins' : ''}</small>`}`;
  $('#strokes').appendChild(el); setTimeout(() => el.remove(), ms + 500);
}

/* tap anything on the table to ask what it is */
function explainHit(hit){
  if (!S) return;
  const busy = V.dealing(); V.hurry(); if (busy) return; // a tap while tiles are travelling finishes the motion at once
  if (S.turn === -1 && S.slipSkip){ S.slipSkip(); }
  if (S.mode === 'lesson' && typeof lessonTap === 'function' && lessonTap(hit)) return;
  if (S.claimWin && hit.kind === 'tile' && hit.id === S.claimWin.id){ S.claimWin.tap(); return; }
  if (S.ui && S.ui.mode === 'read'){ S.ui.resolve(); return; }
  if (hit.kind === 'marker') return say(`The round wind is ${WIND_NAME[S.roundWind]}. ${S.wall.length} tiles are left in the wall.`, 3600);
  if (hit.kind === 'plaque'){ snd('pick'); return V.lookAtSeat(hit.pi === V.lookSeat ? 0 : hit.pi); }
  const id = hit.id;
  for (let pi = 0; pi < 4; pi++){
    const p = S.players[pi], who = pi === 0 ? 'You' : p.name;
    const d = p.discards.find(x => x.id === id);
    if (d) return say(`${explainTile(d.t)} ${hiddenLine(unseenFor(0)[d.t])}`, 4200);
    const m = p.melds.find(m => m.tiles.some(x => x.id === id));
    if (m) return say(`${pi === 0 ? 'Your' : who + '\'s'} ${m.type === 'chow' ? 'Chow (a run of 3)' : m.type === 'pung' ? 'Pung (3 of a kind)' : 'Kong (4 of a kind)'}.`, 5200);
    const f = p.flowers.find(x => x.id === id);
    if (f) return say(explainTile(f.t), 5200);
    if (pi > 0 && p.hand.some(x => x.id === id)) return say(S.turn === -1 && p.hand.find(x => x.id === id).t >= 0 ? explainTile(p.hand.find(x => x.id === id).t) : `${who}'s hand: ${p.hand.length} tiles, kept hidden.`, 4200);
    if (pi === 0 && S.turn === -1){ const h = p.hand.find(x => x.id === id); if (h) return say(explainTile(h.t), 5200); }
  }
  if (S.wall.some(x => x.id === id)) say(`The wall has ${S.wall.length} tiles left to draw. If it runs out, nobody wins.`, 3600);
}

document.addEventListener('click', e => {
  if (!S) return;
  if (e.target.closest('#overlayRoot, #toasts') || overlayOpen()) return; // the menus and books work even while a tip is waiting
  if (e.target.closest('[data-more]') || (S.ui && S.ui.mode === 'read' && !e.target.closest('button, canvas'))){ if (S.ui && S.ui.mode === 'read') S.ui.resolve(); return; }
  const actBtn = e.target.closest('[data-act]');
  if (actBtn && S.ui && S.ui.actions){ const a = S.ui.actions[+actBtn.dataset.act]; if (!a) return; S.showRec = false; if (!a.value) snd('pick'); S.ui.resolve(a.value); return; }
  if (e.target.closest('#newest') && S.claimWin){ S.claimWin.tap(); return; }
  const tile = e.target.closest('#hand .tile');
  if (tile){
    const id = +tile.dataset.id;
    if (S.mode === 'lesson' && typeof lessonRackTap === 'function' && lessonRackTap(id)) return;
    if (S.ui && S.ui.mode === 'chowpick'){ chowTap(id); return; }
    if (S.ui && S.ui.mode === 'read'){ S.ui.resolve(); return; }
    if (!S.ui || S.ui.mode !== 'discard'){ V.nudge(id); snd('nope'); return; }
    // a second tap throws only if the tile is still where it was when first tapped: if the rack shifted
    // (a new tile slid in, a sort), the tap just picks it again, so a moving rack can never throw by accident
    const q = V.handXY(id), was = S.selXY, moved = S.selected === id && q && was && Math.hypot(q.x - was.x, q.y - was.y) > 14;
    if ((S.selected === id && !moved) || settings.oneTap){ if (!tryDiscard(id)) render(); }
    else {
      const previous = deadType();
      S.selected = id; S.selXY = q ? { x: q.x, y: q.y } : null; snd('pick');
      const x = S.players[0].hand.find(h => h.id === id);
      const n = x ? onTable(x.t) : 0, tbl = n ? ` ${n} more ${n === 1 ? 'is' : 'are'} already showing on the table, so fewer are left to draw.` : '';
      // A change of selection only affects the table if a matching rim
      // appears or disappears. Preserve it when switching between copies.
      const rackOnly = previous === deadType() || (!n && (previous == null || !onTable(previous)));
      const opt = { alive: () => S.selected === id, rackOnly };
      const preview = previewThrow(x);
      if (preview) say(throwAdvice(preview), 0, opt);
      else if (x && settings.coach && S.mode !== 'tut' && S.mode !== 'lesson') say(explainTile(x.t) + tbl + ' Tap it again to throw it away.', 0, opt);
      else if (x && n) say(`${tName(x.t)}.${tbl}`, 0, opt);
      else render({ rackOnly });
    }
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && (overlayEl('.book') || overlayEl('.menu') || overlayEl('.lobby:not(.qroom)'))){ closeBook(); return; }
  if (!S || $('#screen-game').hidden || overlayOpen()) return;
  if (e.target.closest && e.target.closest('input')) return;
  const k = e.key.toLowerCase();
  if (S.ui && S.ui.mode === 'read'){ if (k === 'enter' || k === ' '){ e.preventDefault(); S.ui.resolve(); } else if (k === 'm' || k === 'escape') openMenu(); return; }
  if (k === 'h'){ hint(); return; }
  if (k === 'f'){ $('#bPace').click(); return; }
  if (k === 't'){ $('#bView').click(); return; }
  if (k === 's' && manualRack()){ sortOnce(); return; }
  if (k === 'escape' && S.ui && S.ui.mode === 'chowpick'){ S.ui.resolve(null); return; }
  if (k === 'm' || k === 'escape'){ openMenu(); return; }
  const acts = (S.ui && S.ui.actions) || [];
  const ai = acts.findIndex(a => a.key === k);
  if (ai >= 0 && !(k === ' ' && document.activeElement && document.activeElement.closest('#hand'))){ e.preventDefault(); const b = document.querySelector(`[data-act="${ai}"]`); if (b) b.click(); return; }
  const tiles = [...document.querySelectorAll('#hand .tile')];
  if (!tiles.length) return;
  const cur = tiles.indexOf(document.activeElement);
  if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && e.shiftKey && cur >= 0){
    e.preventDefault(); const id = +tiles[cur].dataset.id; moveInRack(id, e.key === 'ArrowRight' ? 1 : -1);
    setTimeout(() => { const f = document.querySelector(`#hand [data-id="${id}"]`); if (f) f.focus(); }, 0); return;
  }
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft'){
    e.preventDefault();
    const n = cur < 0 ? (e.key === 'ArrowRight' ? 0 : tiles.length - 1) : (cur + (e.key === 'ArrowRight' ? 1 : -1) + tiles.length) % tiles.length;
    tiles[n].focus();
  } else if ((e.key === 'Enter' || e.key === ' ') && cur >= 0){ e.preventDefault(); tiles[cur].click(); }
});
$('#hand').addEventListener('focusin', e => { const t = e.target.closest('.tile'); V.setFocus(t ? +t.dataset.id : null); });
$('#hand').addEventListener('focusout', () => V.setFocus(null));
$('#bHint').onclick = hint;
$('#bPlan').onclick = () => openPlanner();
/* tap the helper chip to hear what it means */
$('#ghosts').addEventListener('click', e => {
  if (!S || S.turn === -1) return;
  const draw = e.target.closest('[data-plan-draw]');
  if (draw) return openPlanner(draw);
  const id = S.selected, preview = previewThrow(S.players[0].hand.find(x => x.id === id));
  if (preview){
    const text = preview.waits?.length ? 'Each number shows how many copies are still hidden.' :
      `After this throw, you would need ${preview.sh + 1} more good tiles to finish your hand.`;
    say(text, 5200, { alive: () => S.selected === id });
    return;
  }
  const w = S.waits || [];
  if (w.length && S.wasReady) say('You are 1 tile from winning. Any of these tiles would finish your hand. The number on each says how many copies are still hidden.', 5200);
  else { const st = stepsToWin(); if (st > 0) say(`You need ${st + 1} more good tiles to finish your hand. Keep tiles that make sets, and throw away the rest.`, 5200); }
});
const PACE_NAME = { relaxed:'Relaxed', normal:'Normal', fast:'Fast' };
$('#bPace').onclick = () => { const o = ['relaxed', 'normal', 'fast']; settings.pace = o[(o.indexOf(settings.pace) + 1) % 3]; settings.paceChosen = true; save(); snd('pick'); if (S){ say(`Game speed: ${PACE_NAME[settings.pace]}.`, 1400); render(); } };
$('#bView').onclick = () => onTableView(!V.tableView);
$('#bSort').onclick = () => sortOnce();
function onTableView(on){ if (!S) return; V.setTableView(on); snd('pick'); render(); }

/* ---------------- the newest discard and the Expert claim window ---------------- */
function placeFollowers(){
  const nw = $('#newest'); if (!nw) return;
  let n = S && S.newest && S.turn !== -1 ? S.newest : null;
  if (n && V.flying(n.id)) n = null; // the copy appears once the throw has landed, so only one thing moves at a time
  const px = n ? V.tilePx(n.id) : 0;
  if (n && !S.claimWin && px >= 26) n = null; // v11: a throw you can read on the table is not copied over it; the copy comes back when it can be claimed or the table is small
  if (!n){ if (!nw.hidden){ fadeHide(nw, 160); nw._k = ''; } return; }
  const w = Math.round(Math.max(44, Math.min(70, px * 1.55))), k = n.id + ':' + w + ':' + !!S.claimWin + settings.helpers;
  if (nw._k !== k){
    nw._k = k; fadeShow(nw); nw.classList.toggle('open', !!S.claimWin);
    nw.innerHTML = `${tileHTML(n.t)}<b style="--c:${SEAT[n.from].bright}">${n.from === 0 ? 'You' : S.players[n.from].name}</b>${S.claimWin ? `<i class="cw" style="--ms:${Math.max(0, S.claimWin.until - Date.now())}ms"></i>` : ''}`;
    nw.style.setProperty('--w', w + 'px');
  }
  const p = V.pointXY(0, 0, .3); nw.style.left = p.x + 'px'; nw.style.top = p.y + 'px';
}
/* press and hold any tile, on the table, the rack or a page, to see what it is */
let infoTimer = 0;
function onHold(hit, x, y){
  if (!S && !hit.page) return;
  const el = $('#info'), t = hit.t;
  let html;
  if (t == null || t < 0) html = `<b>A face-down tile</b><span>${hit.id != null && S && S.wall.some(w => w.id === hit.id) ? `Part of the wall. ${S.wall.length} tiles left to draw.` : 'Nobody can see it but its owner.'}</span>`;
  else {
    const kind = t < 27 ? `${SUIT_NAME[suitOf(t)]} suit, number ${numOf(t)}.` : t < 31 ? 'A Wind. It only matches other copies of itself.' : t < 34 ? 'A Dragon. It only matches other copies of itself.' : 'A bonus tile. It is set aside, and you draw another tile.';
    const unseen = S && S.mode !== 'lesson' && S.turn !== -1 && t < 34 ? unseenFor(0)[t] : null;
    html = `<div class="ih">${tileHTML(t)}<b>${tName(t)}</b></div><span>${kind}</span>${unseen != null ? `<span>${unseen} of the 4 copies are still hidden.</span>` : t < 34 ? '<span>There are 4 copies of this tile.</span>' : ''}`;
    if (S && t < 34 && !overlayOpen()){ S.holdT = t; V.sync(); }
  }
  el.innerHTML = html; fadeShow(el);
  const w = Math.min(260, innerWidth - 24); el.style.width = w + 'px';
  el.style.left = Math.max(12, Math.min(innerWidth - w - 12, x - w / 2)) + 'px';
  el.style.top = Math.max(12, y - 140) + 'px';
  snd('pick'); haptic(8);
  clearTimeout(infoTimer); infoTimer = setTimeout(hideInfo, 4200);
}
function hideInfo(){ const el = $('#info'); if (el) fadeHide(el, 140); if (S && S.holdT != null){ S.holdT = null; V.sync(); } }
document.addEventListener('pointerdown', e => { if (!e.target.closest('#info')) { const el = $('#info'); if (el && !el.hidden) setTimeout(hideInfo, 0); } }, true);
// the paper pages, the strip and the slip: hold a pictured tile too
{
  let timer, inspected;
  document.addEventListener('pointerdown', e => {
    clearTimeout(timer);
    inspected = null;
    const option = e.target.closest('.ch-option, [data-try], [data-win-draw], [data-plan-draw]');
    const t = option ? option.querySelector('.tile[data-t]') : e.target.closest('.tile[data-t]');
    if (!t || e.target.closest('#hand')) return;
    const x = e.clientX, y = e.clientY;
    timer = setTimeout(() => {
      if (!t.isConnected || t.closest('.leaving')) return;
      inspected = option;
      onHold({ t: +t.dataset.t, page: true }, x, y);
    }, 460);
  });
  window.addEventListener('pointerup', () => clearTimeout(timer));
  window.addEventListener('pointercancel', () => { clearTimeout(timer); inspected = null; });
  // Inspecting a puzzle or planner tile must not also choose it.
  // The next pointerdown clears this guard. Keyboard clicks have zero detail.
  document.addEventListener('click', e => {
    if (e.detail && inspected?.contains(e.target)){
      inspected = null;
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
}
$('#bMenu').onclick = () => openMenu();

/* ---------------- the win ---------------- */
const HE = [ // 和, stroke by stroke (禾 then 口), in a 100 x 100 box
  'M41 13C34 18 25 21 15 23', 'M12 39C24 38 38 36 50 35', 'M31 23C31 45 31 68 30 91', 'M30 43C25 57 18 66 8 74', 'M33 47C38 52 43 56 47 61',
  'M60 38C61 52 61 64 62 78', 'M60 37C70 36 80 35 90 34C89 48 89 61 88 76', 'M63 74C71 73 79 72 87 72'
];
function paintWin(hold = 1900){
  if (autotest) return;
  const el = document.createElement('div'); el.className = 'brush';
  el.innerHTML = `<svg viewBox="0 0 100 100" filter="url(#brushy)">${HE.map((d, i) => `<path d="${d}" pathLength="1" stroke="#EFE6D2" stroke-width="${[6,7.5,7,6.5,6,7,7,7][i]}" style="animation-delay:${.05 + i * .13}s"/>`).join('')}<g transform="translate(84 84)"><rect x="-7" y="-7" width="14" height="14" rx="1.5" fill="#B3261E"/><text y="4" font-size="11" text-anchor="middle" fill="#EFE6D2" font-family="TWbrush">風</text></g></svg>`;
  document.body.appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 500); }, hold);
}

/* ---------------- frame times: add ?fps=1 to the address to see them after each deal and each win ---------------- */
const FPS_ON = /[?&]fps=1/.test(location.search), fpsLog = {};
function fpsStart(label){ if (FPS_ON) V.prof.start(label, false); }
function fpsStop(label){
  if (!FPS_ON) return;
  const all = V.prof.stop().filter(x => x.l === label), f = all.map(x => x.raw).filter(x => x > 0 && x < 1000).sort((a, b) => a - b);
  if (f.length < 5) return;
  const avg = f.reduce((a, b) => a + b, 0) / f.length, p95 = f[Math.floor(f.length * .95)], worst = f[f.length - 1];
  const js = all.map(x => x.js).filter(x => x >= 0), jsAvg = js.reduce((a, b) => a + b, 0) / (js.length || 1), jsMax = Math.max(0, ...js);
  fpsLog[label] = `${label === 'deal' ? 'Deal' : 'Win'}: ${f.length} frames, average ${avg.toFixed(1)} ms (${Math.round(1000 / avg)} fps), slowest 5% ${p95.toFixed(1)} ms, worst ${worst.toFixed(1)} ms. Animation script ${jsAvg.toFixed(2)} ms a frame, worst ${jsMax.toFixed(2)} ms`;
  window.TW_fps = fpsLog;
  let el = $('#fpsbox'); if (!el){ el = document.createElement('div'); el.id = 'fpsbox'; document.body.appendChild(el); }
  el.innerHTML = Object.values(fpsLog).map(s => `<div>${s}</div>`).join('');
}

/* ---------------- screens ---------------- */
// V.init already placed the title scene. Don't lay out all 144 tiles twice.
let screenNow = 'home', titleTilesActive = true;
// Opening a game or a book takes over the title's thumbnail queue. The
// renderer installs the CSS after the final asynchronous encode.
function ensureTiles(){
  titleTilesActive = false;
  if (!V.tilesDone) V.renderTileImages();
}
function tilesInBackground(){
  if (!titleTilesActive || V.tilesDone) return;
  V.renderTileImages(3);
  if (!V.tilesDone) setTimeout(tilesInBackground, 80);
}
function showScreen(name){
  if (name === 'game') ensureTiles();
  // screens cross-fade over the table, which never goes away: the camera moves while the type changes
  for (const s of ['home','game']){
    const el = $('#screen-' + s);
    if (s === name){ clearTimeout(el._ft); el.classList.remove('scr-out'); if (el.hidden){ el.hidden = false; el.classList.add('scr-in'); void el.offsetWidth; requestAnimationFrame(() => el.classList.remove('scr-in')); } }
    else if (!el.hidden && !el.classList.contains('scr-out')){ el.classList.add('scr-out'); el._ft = setTimeout(() => { el.hidden = true; el.classList.remove('scr-out'); }, 260); }
  }
  document.body.classList.toggle('athome', name === 'home');
  if (name !== screenNow){ screenNow = name; V.setMode(name); }
}
function goHome(keepTable){ handCard.cancel?.(); if (!keepTable && NET.active()) NET.leave(); token++; S = null; LS = null; $('#lesson').hidden = true; document.body.classList.remove('inlesson', 'picking'); hideInfo(); tenseNow = -1; setTension(0); closeOverlay(); [...$('#strokes').children].forEach(c => leave(c, 200)); document.body.classList.remove('moment', 'acting'); renderHome(); showScreen('home'); }

const LENGTHS = [[1, 'One hand', 'One hand'], [4, 'Four hands', 'Four hands'], [16, 'Sixteen hands', 'Sixteen hands, a full game']];
// Use the same artwork as the table. Cache the markup across visits to the title.
let titleTiles;
function titleArt(){
  return titleTiles ||= `<div class="tile-fan" aria-hidden="true">
    ${[18,13,31].map(t => `<i><svg viewBox="0 0 200 266">${faceArt(t)}</svg></i>`).join('')}
    <svg class="glints" viewBox="0 0 340 156" fill="#ffe099">
      <path d="M29 45q1 11 10 12-9 1-10 12-2-11-11-12 9-1 11-12M314 31q1 16 13 17-12 1-13 16-2-15-14-16 12-1 14-17M280 7q1 8 7 9-6 1-7 8-1-7-7-8 6-1 7-9"/>
      <circle cx="68" cy="19" r="3"/><circle cx="19" cy="83" r="2.5"/><circle cx="320" cy="90" r="3"/>
    </svg></div>`;
}
function renderHome(quiet){
  const r = peekResume();
  const resume = r ? (r.totalHands > 1 ? `Hand ${r.handNo + 1} of ${r.totalHands}` : 'Your game is waiting') : '';
  $('#screen-home').innerHTML = `
    <div class="title">
      <div class="wordmark">${titleArt()}<h1>Tilewind</h1><div class="origin">Hong Kong Mahjong</div></div>
      <div class="play-area">
        <button class="gb big red" id="hPlay">${ICON.play}<span>${r ? 'Continue' : 'Play'}${resume ? `<small>${resume}</small>` : ''}</span></button>
        <div class="quick-links">
          <button class="ibl" id="hHow">${ICON.help}How to play</button>
          <button class="ibl" id="hChallenge"><span class="guides">${[2,1,3].map(s => charOf(s).svg(s === 1 ? 'happy' : 'idle')).join('')}</span>Tile Challenge</button>
        </div>
      </div>
      ${homeCards()}
      ${profile.hands > 0 ? todayStrip() : ''}
    </div>
    ${friendsMenu()}
    <div class="corner r"><button class="ib" id="hSet" aria-label="Settings" title="Settings">${ICON.gear}</button><span data-audio></span></div>`;
  audioButtons($('#screen-home [data-audio]'));
  const hs = $('#screen-home'); hs.classList.toggle('home-in', !quiet);
  // the very first Play starts the short lesson (it has a Skip button), then the guided first hand
  $('#hPlay').onclick = () => { arm(); if (!profile.tut){ firstPlay(); if (!profile.lessonDone) startLesson(true); else startGame('tut'); return; } firstPlay(); playOrResume(); };
  $('#hChallenge').onclick = openChallenge;
  $('#hHow').onclick = () => { arm(); lessonIdx = 0; openBook('rules'); };
  bindFriendsMenu();
  $('#hSet').onclick = () => openBook('settings');
  $('#hDaily').onclick = () => { arm(); if (!profile.tut){ $('#hPlay').click(); return; } startGame('daily'); };
  $('#hBook').onclick = () => openBook('hands');
  $('#hRank').onclick = () => openBook('today');
  pressSounds(hs);
  // Enter and Space on the title screen press Play (no focus ring until the keyboard is used)
}
/* three cards under Play: the Daily Hand, the Collection, and your rank, so none of them hides in the pause menu */
function homeCards(){
  const db = profile.daily[dayKey()], ri = rankInfo();
  const replay = Number.isFinite(db);
  const action = !profile.tut ? 'Learn' : replay ? 'Replay' : 'Play';
  const daily = !profile.tut ? 'Try it after the lesson.'
    : replay ? `Your best today is <strong>${db > 0 ? '+' : ''}${db} points.</strong>`
    : 'Play today’s hand.';
  return `<div class="hcards">
    <button class="hc" id="hDaily">${ICON.calendar}<b>Daily Hand <span>${action}</span></b><small>${daily}</small></button>
    <button class="hc" id="hBook">${ICON.album}<b>Collection</b><small>${stampCount()} of ${COLLECTION.length} bonuses won</small></button>
    <button class="hc" id="hRank">${ICON.trophy}<b>Rank: ${ri.name}</b><span class="bar"><i style="width:${Math.round(ri.frac * 100)}%"></i></span><small>${ri.next ? `${ri.into} of ${ri.need} XP to ${ri.next}` : 'The top rank'}</small></button>
  </div>`;
}
/* the first Play needs no questions: a new player gets the gentle table, and is asked what they know after the first hand */
function firstPlay(){
  if (profile.asked) return;
  profile.asked = true; // the guide counts as done only when the guided hand is finished or skipped, so a reload never loses it
  if (!profile.kind){ Object.assign(settings, KINDS[0].set); profile.intro = Math.max(1, profile.intro || 1); V.resize(); V.setHelpers(settings.helpers); }
  save();
}

/* ---------------- the book: collection, tables, today, rules, settings ---------------- */
let bookTab = 'hands', lessonIdx = 0;
const TABS = [['hands', 'Bonuses'], ['tables', 'Tables'], ['today', 'Today'], ['records', 'Records']];
const PANEL = { settings: 'Settings', rules: 'How to play' };
function closeBook(){ closeOverlay(); if (S) render(); else renderHome(true); }
/* one menu button holds everything used now and then */
function openMenu(){
  if (overlayEl('.slip')) return;
  const inGame = !!S, net = inGame && S.mode === 'net', db = profile.daily[dayKey()];
  const root = setOverlay(`<div class="overlay"><div class="menu paper" role="dialog" aria-modal="true" aria-label="Menu">
    <h2>${inGame ? 'Paused' : 'Menu'}</h2>
    ${inGame ? `<button class="gb big red" data-m="close">${ICON.play}Resume</button>` : `<button class="gb gold" data-m="daily">Daily Hand <small style="font:400 15px/1 var(--body);opacity:.8">${db !== undefined ? `your best today: ${db > 0 ? '+' : ''}${db}` : 'same tiles for everyone today'}</small></button>`}
    <div class="row2"><button class="gb" data-m="settings">${ICON.gear}Settings</button><button class="gb" data-m="rules">${ICON.help}Rules</button></div>
    <button class="gb" data-m="book">Collection <small style="font:400 15px/1 var(--body);opacity:.7">${stampCount()}/${COLLECTION.length}</small></button>
    ${inGame ? `<div class="row2">${S.mode === 'play' ? '<button class="gb" data-m="new">New game</button>' : S.mode === 'tut' ? '<button class="gb" data-m="skip">Skip guide</button>' : ''}<button class="gb" data-m="home" ${S.mode === 'play' || S.mode === 'tut' ? '' : 'style="grid-column:1/-1"'}>${net ? 'Leave table' : 'Quit to home'}</button></div>` : '<button class="gb dark" data-m="close">Close</button>'}
  </div></div>`);
  pressSounds(root);
  root.addEventListener('click', e => {
    if (e.target.classList.contains('overlay')) return closeBook();
    const b = e.target.closest('[data-m]'); if (!b) return; const m = b.dataset.m;
    if (m === 'close') closeBook();
    else if (m === 'settings' || m === 'rules') openBook(m);
    else if (m === 'book') openBook('hands');
    else if (m === 'daily'){ closeOverlay(); arm(); startGame('daily'); }
    else if (m === 'new'){ closeOverlay(); startGame('play'); }
    else if (m === 'skip'){ profile.tut = true; save(); goHome(); }
    else if (m === 'home') confirmQuit(root);
    else if (m === 'quit') goHome();
    else if (m === 'stay') closeBook();
  });
  setTimeout(() => { const f = root.querySelector('.gb'); if (f) f.focus({ preventScroll:true }); }, 0);
}
/* quitting asks first, and says what happens to the game */
function confirmQuit(root){
  const m = root.querySelector('.menu'); if (!m || !S) return goHome();
  const net = S.mode === 'net';
  const what = net ? 'You will leave the table, and the game goes on without you.' : S.mode === 'play' ? 'Your game is saved. Press Continue on the home screen to carry on later.' : S.mode === 'tut' ? 'You can start the guided hand again from the home screen.' : 'This hand will end, and you will go back to the home screen.';
  m.innerHTML = `<h2>${net ? 'Leave the table?' : 'Quit this game?'}</h2><p class="mq">${what}</p><button class="gb big red" data-m="stay">Keep playing</button><button class="gb" data-m="quit">${net ? 'Leave' : 'Quit'}</button>`;
  m.querySelector('[data-m="stay"]').focus({ preventScroll: true });
}
function openBook(tab){
  if (tab === 'menu') return openMenu();
  if (overlayEl('.slip')) return;
  bookTab = tab || bookTab; ensureTiles(); if (S && V.tableView) V.setTableView(false);
  const single = PANEL[bookTab];
  const root = setOverlay(`<div class="overlay"><div class="book paper ${bookTab === 'settings' ? 'narrow' : ''}" role="dialog" aria-modal="true" aria-label="${single || 'Collection'}">
    <div class="phead"><h2>${single || 'Collection'}</h2><button class="ib" data-close aria-label="Close">${ICON.close}</button></div>
    ${single ? '' : `<div class="tabs" role="tablist">${TABS.map(([id, n]) => `<button role="tab" data-tab="${id}" aria-selected="${id === bookTab}" class="${id === bookTab ? 'on' : ''}">${n}</button>`).join('')}</div>`}
    <div class="bbody" id="bbody"></div><div class="bnav" id="bnav" hidden></div>
  </div></div>`);
  const bk = root.querySelector('.book');
  const tb = bk.querySelector('.tabs');
  if (tb) tb.onclick = e => { const b = e.target.closest('[data-tab]'); if (!b) return; bookTab = b.dataset.tab; snd('pick'); bk.querySelectorAll('[data-tab]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); }); drawTab(); };
  bk.querySelector('[data-close]').onclick = closeBook;
  root.addEventListener('click', e => { if (e.target.classList.contains('overlay')) closeBook(); });
  pressSounds(root);
  drawTab(); bk.querySelector('[data-close]').focus({ preventScroll:true });
}
function drawTab(){
  const el = $('#bbody'); if (!el) return; el.scrollTop = 0; const nv0 = $('#bnav'); if (nv0) nv0.hidden = bookTab !== 'rules';
  if (bookTab === 'hands'){
    el.innerHTML = `<p class="blead">Every way a hand can score extra. Win a hand with one to stamp it here.</p><div class="cards">${COLLECTION.map(c => {
      const d = profile.stamps[c.id];
      return `<div class="card ${d ? 'got' : ''}"><div class="ch"><b>${c.name}</b><span>${worthText(c)}</span></div>${rowHTML(c.ex, d ? '' : 'sil')}<p>${d ? c.hint : c.hint}</p>${d ? `<span class="stamp"><i>印</i>${niceDate(d)}</span>` : ''}</div>`; }).join('')}</div>`;
  } else if (bookTab === 'tables'){
    const nt = nextTheme();
    el.innerHTML = `<p class="blead">${nt ? `Finish quests and games to open new tables. Next: ${nt.name} (${profile.themePts} of ${nt.need} done).` : 'All six tables are open.'}</p><div class="swatches">${THEMES.map(t => {
      const open = themeOpen(t), c = n => '#' + n.toString(16).padStart(6, '0');
      return `<button class="sw ${profile.theme === t.id ? 'on' : ''}" data-theme="${t.id}" data-open="${open ? 1 : 0}"><span class="felt" style="background:${c(t.felt)}"><i class="rl" style="background:${t.wood === 'light' ? '#b08a5a' : '#4a2e1c'};box-shadow:inset 0 0 0 99px ${c(t.rail)}55"></i><i class="bk" style="background:${c(t.back)}"></i><i class="iv"></i></span><b>${t.name}</b><small>${open ? (profile.theme === t.id ? 'In use' : 'Tap to use') : `Opens after ${t.need - profile.themePts} more. Tap to preview.`}</small></button>`; }).join('')}</div>${cosHTML()}`;
    el.querySelectorAll('[data-cos]').forEach(b => b.onclick = () => { const [k, id] = b.dataset.cos.split(':'), it = cosItem(k, id), open = cosOpen(it); snd('pick');
      peek(`${it.name} ${COS_NAME[k].toLowerCase()}${open ? '' : `. Opens after ${it.need - profile.cosPts} more.`}`, { [k]: id }, open, () => { profile.cos[k] = id; save(); snd('place'); }); });
    el.querySelectorAll('[data-theme]').forEach(b => b.onclick = () => { const t = themeOf(b.dataset.theme);
      if (b.dataset.open === '1'){ profile.theme = t.id; save(); V.applyTheme(t); applyCos(); snd('place'); drawTab(); }
      else { snd('pick'); peek(`${t.name}. It opens after ${t.need - profile.themePts} more quests or games.`, {}, false, null, t.id); } });
  } else if (bookTab === 'today'){
    const ri = rankInfo(), qs = todaysQuests(), nt = nextTheme(), db = profile.daily[dayKey()];
    el.innerHTML = `<div class="rankbig"><span class="rseal">${ri.seal}</span><div><b>${ri.name}</b><div class="bar"><i style="width:${Math.round(ri.frac * 100)}%"></i></div><small>${ri.next ? `${ri.into} of ${ri.need} XP to ${ri.next}` : 'The top rank'}</small></div></div>
      <div class="ladder">${RANKS.map((r, i) => `<span class="${i <= ri.i ? 'on' : ''}"><i>${r.seal}</i>${r.name}</span>`).join('')}</div>
      <h3>Today's quests</h3><div class="quests">${qs.map(q => `<div class="${profile.quests.done[q.id] ? 'done' : ''}"><i></i>${q.text}</div>`).join('')}</div>
      <p class="blead">${nt ? `Each quest you finish brings you one step closer to the ${nt.name} table (${profile.themePts} of ${nt.need}).` : 'Every table is open. Quests still count toward your record.'}</p>
      ${weeklyHTML()}`;
    $('#wkPlay').onclick = () => { closeOverlay(); arm(); startGame('weekly'); };
  } else if (bookTab === 'records'){
    el.innerHTML = recordsHTML();
  } else if (bookTab === 'rules'){
    const L = LESSONS[lessonIdx], last = lessonIdx === LESSONS.length - 1;
    const quiz = L.quiz ? `<div class="quiz"><div class="quiz-q">${L.quiz.q}</div><div class="quiz-opts">${L.quiz.opts.map((o, i) => `<button class="quiz-opt" data-q="${i}">${rowHTML(o[0])}</button>`).join('')}</div><div class="quiz-fb" id="qfb"></div></div>` : '';
    el.innerHTML = `${lessonIdx === 0 && !S ? `<div class="tryrow"><button class="gb sm jade" id="sLesson">${profile.lessonDone ? 'Play the lesson again' : 'Play the lesson'}</button><button class="gb sm" id="sTut">Guided first hand</button></div>` : ''}<article class="page"><h2>${L.title}</h2>${L.body()}${quiz}</article>`;
    const nv = $('#bnav'); if (nv){ nv.hidden = false; nv.innerHTML = `<div class="booknav"><button class="gb sm" id="lPrev" ${lessonIdx === 0 ? 'disabled' : ''}>${ICON.back}Back</button><span class="pg">${lessonIdx + 1} / ${LESSONS.length}</span><button class="gb sm red" id="lNext" ${last ? 'disabled' : ''}>Next</button></div>`; }
    const sl1 = $('#sLesson'); if (sl1) sl1.onclick = () => { closeOverlay(); arm(); profile.asked = true; save(); startLesson(!profile.tut); };
    const st1 = $('#sTut'); if (st1) st1.onclick = () => { closeOverlay(); arm(); startGame('tut'); };
    $('#lPrev').onclick = () => { if (lessonIdx > 0){ lessonIdx--; drawTab(); } };
    $('#lNext').onclick = () => { if (!last){ lessonIdx++; drawTab(); } };
    el.querySelectorAll('.quiz-opt').forEach(b => b.onclick = () => { const o = L.quiz.opts[+b.dataset.q]; b.classList.remove('right','wrong'); void b.offsetWidth; b.classList.add(o[2] ? 'right' : 'wrong'); $('#qfb').textContent = o[1]; snd(o[2] ? 'place' : 'nope'); });
  } else {
    const seg = (key, opts) => `<div class="seg" data-key="${key}">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(settings[key]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    const tog = key => seg(key, [[true,'On'],[false,'Off']]);
    const sl = key => `<input type="range" min="0" max="1" step="0.05" value="${settings[key]}" data-sl="${key}" aria-label="${key === 'music' ? 'Music volume' : 'Sound volume'}">`;
    const row = (label, ctl, hint) => `<div class="set"><div>${label}${hint ? `<span class="hint">${hint}</span>` : ''}</div>${ctl}</div>`;
    el.innerHTML = `
      <div class="sgroup">Sound</div>
      ${row('Music', `<div class="sw2">${sl('music')}${seg('musicOn', [[true,'On'],[false,'Off']])}</div>`)}
      ${row('Sound', `<div class="sw2">${sl('sfx')}${seg('sfxOn', [[true,'On'],[false,'Off']])}</div>`)}
      <div class="sgroup">Game</div>
      ${row('Opponents', seg('difficulty', STYLES.map((s, i) => [i, s.name])), 'Starts next game')}
      ${row('Hands per game', seg('length', [[1, '1'], [4, '4'], [16, '16']]), 'Starts next game')}
      ${row('Speed', seg('pace', [['relaxed','Calm'],['normal','Normal'],['fast','Fast']]))}
      ${row('Coach tips', seg('coach', [[2,'Lots'],[1,'Some'],[0,'Off']]))}
      ${row('Button help', seg('calls', [['guided','Explained'],['standard','Short'],['expert','Off']]), settings.calls === 'expert' ? 'No buttons: tap a thrown tile quickly to take it' : 'Explains the Chow, Pung, Kong and Win buttons')}
      <div class="sgroup">Tiles</div>
      ${row('Number tags', tog('helpers'), 'Small numbers in the corner of each tile')}
      ${row('Big tiles', tog('big'), 'Makes the tiles in your hand bigger')}
      ${row('Auto sort', seg('autoSort', [['on','On'],['off','Off']]), 'Keeps your tiles in order')}
      ${row('Sort by', seg('sortStyle', [['suit','Suit'],['sets','Sets']]))}
      ${row('One-tap throw', tog('oneTap'), 'Throw a tile away with one tap instead of two')}
      ${row('Graphics', seg('quality', [['auto','Auto'],[2,'High'],[1,'Mid'],[0,'Low']]), settings.quality === 'auto' ? 'Right now: ' + ['Low', 'Mid', 'High'][V.tier] : '')}
      ${navigator.vibrate && matchMedia('(pointer: coarse)').matches ? row('Vibration', tog('haptics')) : ''}`;
    el.querySelectorAll('.seg').forEach(sg => sg.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      let v = b.dataset.v; v = v === 'true' ? true : v === 'false' ? false : isNaN(+v) ? v : +v;
      const key = sg.dataset.key;
      if (key === 'kind') setKind(v); else if (key === 'autoSort') setAutoSort(v); else settings[key] = v; if (key === 'pace') settings.paceChosen = true;
      if (key === 'quality') V.setTier(v); if (key === 'big') V.resize(); if (key === 'helpers' || key === 'kind') V.setHelpers(settings.helpers);
      if (key === 'musicOn' || key === 'sfxOn') enableAudio(key, v);
      save(); snd('pick'); const top = el.scrollTop; drawTab(); el.scrollTop = top;
    }));
    el.querySelectorAll('[data-sl]').forEach(i => i.oninput = () => {
      const channel = i.dataset.sl, key = channel + 'On';
      settings[channel] = +i.value;
      enableAudio(key, +i.value > 0);
      el.querySelectorAll(`[data-key="${key}"] button`).forEach(b => b.classList.toggle('on', b.dataset.v === String(settings[key])));
      save();
      if (channel === 'sfx') snd('place');
    });
  }
}
/* small cards in the corner: one at a time, each up long enough to read */
const toastQ = [];
function toast(title, body){
  if (autotest) return;
  toastQ.push([title, body]); if (toastQ.length === 1) toastShow();
}
function toastShow(){
  const [title, body] = toastQ[0], ms = Math.max(3500, readMs(title + ' ' + body));
  const t = document.createElement('div'); t.className = 'toast paper'; t.style.animationDuration = ms + 'ms'; t.innerHTML = `<b>${title}</b>${body}`;
  $('#toasts').appendChild(t); setTimeout(() => { t.remove(); toastQ.shift(); if (toastQ.length) toastShow(); }, ms);
}
