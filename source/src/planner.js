// Explore discards using only the hand and the visible tiles. Moving one
// tile from your hand to the table leaves the unseen counts unchanged.
function planThrow(hand, meldCount, tileType, unseen){
  const counts = countsOf(hand);
  if (!counts[tileType]) return null;
  counts[tileType]--;
  const distance = shanten(counts, meldCount) + 1;
  const draws = [];
  for (let t = 0; t < 34; t++){
    if (counts[t] === 4 || (distance > 1 && !unseen[t])) continue;
    counts[t]++;
    const helps = distance === 1 ? isWin(counts, meldCount) : shanten(counts, meldCount) < distance - 1;
    counts[t]--;
    if (helps) draws.push({ t, left:unseen[t] });
  }
  return { distance, draws };
}

// Use the engine to show one way to win. Never split a set the player
// already made, even when it contains another copy of the winning tile.
function planWin(hand, melds, discarded, drawn){
  const counts = countsOf(hand);
  if (!counts[discarded]) return null;
  counts[discarded]--;
  counts[drawn]++;
  const groups = melds.map(m => m.tiles.map(x => x.t).sort((a,b) => a-b));
  if (!melds.length && isSevenPairs(counts)){
    counts.forEach((n,t) => { if (n) groups.push([t,t]); });
  } else {
    const [win] = decompositions(counts, melds.length);
    if (!win) return null;
    for (const {type,t} of win.sets) groups.push(type === 'chow' ? [t,t+1,t+2] : [t,t,t]);
    groups.push([win.pair, win.pair]);
  }
  const at = groups.findIndex((g,i) => i >= melds.length && g.includes(drawn));
  return { groups, at };
}

function canPlanThrow(){
  return S && ['play','daily','weekly'].includes(S.mode) && S.turn === 0 &&
    S.ui?.mode === 'discard' && S.ui.only == null && !S.ui.actions?.length && !S.callout;
}

function openPlanner(opener = $('#bPlan')){
  if (!canPlanThrow() || overlayOpen()) return;
  const me = S.players[0], unseen = unseenFor(0), byId = new Map(me.hand.map(x => [x.id, x]));
  const ordered = handOrder().ids.map(id => byId.get(id));
  const cache = new Map();
  const root = practiceOverlay(`<div class="overlay plan-wrap">
    <section class="paper planner" role="dialog" aria-modal="true" aria-labelledby="planHeading">
      <header><h2 id="planHeading">Try a throw</h2>
        <button class="tbtn" data-plan-close aria-label="Back to my hand">${ICON.close}</button>
      </header>
      <p>Tap a tile to try throwing it away. Your hand stays the same.</p>
      <div class="plan-hand">${ordered.map(x => `<button data-try="${x.id}" aria-pressed="false" aria-label="Try the ${tName(x.t)}">${tileHTML(x.t)}</button>`).join('')}</div>
      <div class="sr" role="status" aria-atomic="true"></div>
      <div class="plan-outcome"></div>
      <p class="plan-note">The numbers below the tiles count hidden copies, including tiles other players hold.</p>
      <button class="tbtn prime" data-plan-close>Back to my hand</button>
    </section></div>`);
  pressSounds(root);
  const buttons = [...root.querySelectorAll('[data-try]')];
  const outcome = root.querySelector('.plan-outcome');
  // Announce the change once. Players can explore each group separately.
  const status = root.querySelector('[role="status"]');
  const hidden = result => result.draws.reduce((n,d) => n + d.left, 0);
  const helpful = n => `${n} hidden ${n === 1 ? 'tile' : 'tiles'}`;
  const away = n => `${n} ${n === 1 ? 'tile' : 'tiles'} from winning`;
  let current, previous;
  function drawOption(d, distance){
    const art = tileHTML(d.t) + `<b>${d.left}</b>`;
    const label = `${tName(d.t)}, ${d.left} hidden`;
    return distance === 1 && d.left
      ? `<button data-win-draw="${d.t}" aria-label="Show how to win with the ${label}" aria-pressed="false">${art}</button>`
      : `<span class="${d.left ? '' : 'used'}" aria-label="${label}">${art}</span>`;
  }
  function showWin(button){
    const t = +button.dataset.winDraw;
    const active = button.getAttribute('aria-pressed') === 'true';
    const last = outcome.querySelector('.plan-last');
    const prompt = outcome.querySelector('p');
    const tray = outcome.querySelector('.plan-groups');
    for (const b of outcome.querySelectorAll('[data-win-draw]')) b.setAttribute('aria-pressed', !active && b === button);
    if (active){
      tray.remove();
      last.hidden = false;
      prompt.textContent = prompt.dataset.prompt;
      status.textContent = prompt.textContent;
      return;
    }
    const {groups, at} = planWin(me.hand, me.melds, current.t, t);
    const shape = groups.length === 7 ? '7 pairs' : '4 sets and 1 pair';
    if (!tray) prompt.dataset.prompt = prompt.textContent;
    prompt.textContent = `The ${tName(t)} would give you ${shape}.`;
    status.textContent = prompt.textContent;
    last.hidden = true;
    const display = tray || document.createElement('div');
    display.className = 'plan-groups';
    display.style.setProperty('--total', groups.reduce((n,g) => n + g.length, 0));
    display.innerHTML = groups.map((g,i) => {
      const label = g.length === 2 ? 'Pair' : g[0] !== g[1] ? '3 in a row' : `${g.length} alike`;
      const mark = i === at ? g.lastIndexOf(t) : -1;
      const name = i === at ? `${label}. The ${tName(t)} completes this group.` : label;
      return `<div class="plan-group" role="group" aria-label="${name}">
        <div>${g.map((v,j) => tileHTML(v, j === mark ? 'plan-key' : '')).join('')}</div>
        <b aria-hidden="true">${label}</b></div>`;
    }).join('');
    if (!tray) outcome.append(display);
    display.scrollIntoView({block:'nearest'});
  }
  function choose(id){
    const x = byId.get(id);
    if (!x || current?.id === id) return;
    if (current && current.t !== x.t) previous = current;
    current = x;
    if (!cache.has(x.t)) cache.set(x.t, planThrow(me.hand, me.melds.length, x.t, unseen));
    const { distance, draws } = cache.get(x.t);
    for (const b of buttons) b.setAttribute('aria-pressed', +b.dataset.try === id);
    const count = hidden(cache.get(x.t));
    const heading = !count ? 'No hidden tiles would help. Try another throw.'
      : `${helpful(count)} could ${distance === 1 ? 'finish your hand' : 'get you closer'}.`;
    const hint = distance === 1 && count ? ' Tap a tile with hidden copies to see how.' : '';
    status.textContent = `You tried the ${tName(x.t)}. You are ${away(distance)}. ${heading}${hint}`;
    const last = previous && cache.get(previous.t);
    outcome.innerHTML = `<div class="plan-choice">${tileHTML(x.t)}
        <span>You tried the ${tName(x.t)}.<b>${away(distance)}</b></span></div>
      <p>${heading}${hint}</p>
      <div class="plan-draws">${draws.map(d => drawOption(d, distance)).join('')}</div>
      ${last ? `<div class="plan-last">Last try ${tileHTML(previous.t)} <span>${away(last.distance)} · ${helpful(hidden(last))}</span></div>` :
        '<div class="plan-last">Tap a different tile to compare throws.</div>'}`;
  }
  const initial = byId.get(S.selected) || byId.get(me.drawnId) || ordered[0];
  choose(initial.id);
  // A winning tile in the strip opens the same example as a tap here.
  const draw = opener.dataset.planDraw;
  const example = draw != null && outcome.querySelector(`[data-win-draw="${draw}"]`);
  if (example) showWin(example);
  (example || buttons.find(b => +b.dataset.try === initial.id)).focus({ preventScroll:true });
  function leavePlanner(){
    hideInfo(); closeOverlay();
    (opener.isConnected ? opener : $('#bPlan')).focus({ preventScroll:true });
  }
  root.addEventListener('click', e => {
    if (e.target === root || e.target.closest('[data-plan-close]')) return leavePlanner();
    const draw = e.target.closest('[data-win-draw]');
    if (draw) return showWin(draw);
    const b = e.target.closest('[data-try]');
    if (b) choose(+b.dataset.try);
  });
  root.addEventListener('keydown', e => {
    if (e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); leavePlanner(); }
    if (e.key === 'Tab'){
      const all = root.querySelectorAll('button');
      const first = all[0], last = all[all.length - 1];
      if (e.shiftKey ? e.target === first : e.target === last){
        e.preventDefault(); (e.shiftKey ? last : first).focus();
      }
    }
    if (!e.key.startsWith('Arrow')) return;
    const draws = [...outcome.querySelectorAll('[data-win-draw]')];
    const row = draws.includes(e.target) ? draws : buttons;
    const i = row.indexOf(e.target);
    if (i < 0) return;
    let dest;
    if (e.key === 'ArrowDown' && row === buttons) dest = draws[0];
    if (e.key === 'ArrowUp' && row === draws) dest = buttons.find(b => +b.dataset.try === current.id);
    if (e.key === 'ArrowLeft') dest = row[(i + row.length - 1) % row.length];
    if (e.key === 'ArrowRight') dest = row[(i + 1) % row.length];
    if (dest){ e.preventDefault(); dest.focus(); }
  });
}
