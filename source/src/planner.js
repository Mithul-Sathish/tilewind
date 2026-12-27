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

function canPlanThrow(){
  return S && ['play','daily','weekly'].includes(S.mode) && S.turn === 0 &&
    S.ui?.mode === 'discard' && S.ui.only == null && !S.ui.actions?.length && !S.callout;
}

function openPlanner(){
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
      <div class="plan-outcome" aria-live="polite" aria-atomic="true"></div>
      <p class="plan-note">The numbers below the tiles count hidden copies, including tiles other players hold.</p>
      <button class="tbtn prime" data-plan-close>Back to my hand</button>
    </section></div>`);
  pressSounds(root);
  const buttons = [...root.querySelectorAll('[data-try]')];
  const outcome = root.querySelector('.plan-outcome');
  const hidden = result => result.draws.reduce((n,d) => n + d.left, 0);
  const helpful = n => `${n} hidden ${n === 1 ? 'tile' : 'tiles'}`;
  const away = n => `${n} ${n === 1 ? 'tile' : 'tiles'} from winning`;
  let current, previous;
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
    const last = previous && cache.get(previous.t);
    outcome.innerHTML = `<div class="plan-choice">${tileHTML(x.t)}
        <span>You tried the ${tName(x.t)}.<b>${away(distance)}</b></span></div>
      <p>${heading}</p>
      <div class="plan-draws">${draws.map(d => `<span class="${d.left ? '' : 'used'}" aria-label="${tName(d.t)}, ${d.left} hidden">${tileHTML(d.t)}<b>${d.left}</b></span>`).join('')}</div>
      ${last ? `<div class="plan-last">Last try ${tileHTML(previous.t)} <span>${away(last.distance)} · ${helpful(hidden(last))}</span></div>` :
        '<div class="plan-last">Tap a different tile to compare throws.</div>'}`;
  }
  const initial = byId.get(S.selected) || byId.get(me.drawnId) || ordered[0];
  choose(initial.id);
  buttons.find(b => +b.dataset.try === initial.id).focus({ preventScroll:true });
  function leavePlanner(){
    hideInfo(); closeOverlay();
    $('#bPlan').focus({ preventScroll:true });
  }
  root.addEventListener('click', e => {
    if (e.target === root || e.target.closest('[data-plan-close]')) return leavePlanner();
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
    const i = buttons.indexOf(e.target);
    if (i >= 0 && ['ArrowLeft','ArrowRight'].includes(e.key)){
      e.preventDefault();
      buttons[(i + (e.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length].focus();
    }
  });
}
