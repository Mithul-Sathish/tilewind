// Practice does not advance the game's shuffle.
function challengePicker(key){
  let state = hashStr(key) || 1;
  return n => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) % n;
  };
}

// Each entry is [player, puzzle]. Shuffle two shorter puzzles and two
// longer ones separately, then finish with a full hand from Mei.
function challengeMix(seed){
  const pick = challengePicker(`mix/${seed}`);
  const bao = pick(5), kai = 3 + pick(2);
  // Avoid matching a pair of Chows with the same gap or repeating an
  // eight-tile hand when moving from Kai to Mei.
  const short = [[0, bao], [1, bao === 1 ? 1 + pick(2) : pick(3)]];
  const long = [[1, kai], [2, kai === 4 ? 1 + pick(2) : pick(3)]];
  if (pick(2)) short.reverse();
  if (pick(2)) long.reverse();
  return [...short, ...long, [2, 3 + pick(2)]];
}

function challengeRound(index, seed){
  if (!Number.isInteger(index) || index < 0 || index > 4) throw new RangeError('Expected round 0 to 4');
  const pick = challengePicker(`challenge/${seed}/${index}`);
  function round(prompt, given, answer, other, third, why){
    const options = pick(2) ? [other, third] : [third, other];
    options.splice(pick(3), 0, answer);
    return { prompt, given, options, answer, why };
  }

  if (index === 0){
    const t = pick(27);
    return round('Tap the matching tile to make a pair.', [t], t, (t + 9) % 27, (t + 1) % 27,
      `A pair needs 2 identical tiles. Both show the ${tName(t)}.`);
  }
  if (index === 3){
    const t = pick(7);
    return round('Which tile makes a Pung?', [27 + t, 27 + t],
      27 + t, 27 + (t + 1) % 7, 27 + (t + 6) % 7,
      `You need 3 copies of the ${tName(27 + t)} to make this Pung.`);
  }

  const suit = pick(3), base = 9 * suit;
  // An end is missing only from 1–2–3 or 7–8–9, so the other end cannot extend the Chow.
  const start = base + (index === 2 ? pick(2) * 6 : pick(7));
  const chow = [start, start + 1, start + 2];
  const missing = index === 2 ? (start === base ? 2 : 0) : 1;
  const answer = chow[missing], given = chow.filter(t => t !== answer);
  const numbers = chow.map(t => t % 9 + 1);
  const why = `The ${numbers[0]}, ${numbers[1]} and ${numbers[2]} of ${SUIT_NAME[suit]} make a Chow.`;
  const wrongSuit = (answer + 9 * (1 + pick(2))) % 27;
  if (index <= 2){
    const prompt = index === 1
      ? 'Tap the missing tile to make a Chow.'
      : 'Tap the tile that goes with these 2 to make a Chow.';
    return round(prompt, given, answer, wrongSuit, given[pick(2)], why);
  }

  // Winds and Dragons cannot join a Chow. Either the pair or the Chow is one tile short.
  const pair = 27 + pick(7);
  const prompt = 'Tap the tile that gives you 1 set and 1 pair.';
  if (pick(2)){
    return round(prompt, [...chow, pair], pair, start + 1, 27 + (pair - 27 + 1) % 7,
      `You already have a Chow. A second copy of the ${tName(pair)} makes the pair.`);
  }
  return round(prompt, [...given, pair, pair], answer, wrongSuit, pair,
    `Keep the pair. ${why}`);
}

// Practice has its own state. Starting over never changes a deal or a saved match.
function openChallenge(){
  arm();
  ensureTiles();
  const root = practiceOverlay('<div class="overlay"><section class="challenge paper" role="dialog" aria-modal="true" aria-label="Tile Challenge"></section></div>');
  const panel = root.firstElementChild;
  let seed = Date.now(), stage = 0, run, round, n, firstTry, fresh;
  const solved = [];
  let mixBest = profile.challengeMixBest;
  if (!Number.isInteger(mixBest) || mixBest < 0 || mixBest > 5) mixBest = null;
  const best = PRACTICE_BACKS.map(({stage}) => stageBest(stage));
  const stages = [
    ['Matching tiles', 'Find pairs and sets.'],
    ['Building sets', 'Use every tile once.'],
    ['Winning hands', 'Finish a hand of 14 tiles.']
  ];
  const close = () => {
    hideInfo(); closeOverlay();
    $('#hChallenge')?.focus({ preventScroll: true });
  };
  const focus = node => node.focus({ preventScroll: true });
  const tips = [
    'A pair is 2 identical tiles. Match the number and the picture.',
    'A Chow is 3 numbers in a row from the same suit, such as Dots.',
    'A Chow needs 3 numbers in a row from the same suit. Count up or down.',
    'A Pung is 3 identical tiles. Look closely at the symbols.',
    'Find the pair or the 3 numbers in a row. Then finish the other group.'
  ];
  const closeButton = '<button class="ch-close" aria-label="Close Tile Challenge">×</button>';
  const portrait = (i, extra = '') => `<span class="ch-portrait ${extra}">${charOf(i+1).svg(best[i] != null ? 'won' : 'happy')}</span>`;
  function showMap(){
    panel.className = 'challenge paper ch-map';
    panel.innerHTML = `<header><h2>Tile Challenge</h2>${closeButton}</header>
      <p class="ch-lead">Solve 5 puzzles with 1 player to earn a stamp and new tile backs.</p>
      <div class="ch-stages">${stages.map(([title, detail], i) => `
        <button class="ch-stage ${best[i] != null ? 'earned' : ''}" data-stage="${i}">
          ${portrait(i)}<span class="ch-info"><small>${i+1} · ${charOf(i+1).name}</small>
          <b>${title}</b><span>${detail}</span></span>
          <span class="ch-badge">${best[i] == null ? 'Start' : 'Best ' + best[i] + '/5'}</span>
        </button>`).join('')}</div>
      <p class="ch-count">You earned ${best.filter(v => v != null).length} of 3 stamps.</p>
      <button class="ch-mix">
        <span class="ch-trio">${stages.map((_, i) => portrait(i)).join('')}</span>
        Play a mix<small>${mixBest == null ? '5 puzzles' : 'Best ' + mixBest + '/5'}</small>
      </button>`;
    panel.scrollTop = 0;
    focus(stage == null ? panel.querySelector('.ch-mix') : panel.querySelectorAll('.ch-stage')[stage]);
  }
  function heading(){
    const owner = run[n]?.[0] ?? stage;
    const player = owner == null ? null : charOf(owner+1);
    const title = player ? `<span class="ch-portrait">${player.svg(n === 5 ? 'won' : 'think')}</span>${player.short}’s puzzles` : 'Mixed puzzles';
    return `<header><h2>${title}</h2>
    ${player ? '<button class="ch-map-btn">Stages</button>' : ''}${closeButton}</header>
    <div class="ch-progress" aria-hidden="true">${Array.from({length:5}, (_,i) => `<i class="${i < n ? 'done' : i === n ? 'current' : ''}"></i>`).join('')}</div>`;
  }
  function updateReward(){
    const reward = PRACTICE_BACKS[stage], active = profile.cos.back === reward.id;
    const button = panel.querySelector('.ch-equip');
    button.setAttribute('aria-pressed', String(active));
    button.innerHTML = `<i style="background:#${reward.col.toString(16)}"></i>${active ? reward.name + ' tile backs are on.' : 'Use ' + reward.name + ' tile backs'}`;
  }
  function finish(){
    if (stage == null){
      panel.className = 'challenge paper ch-summary';
      panel.innerHTML = heading() + `<div class="ch-given ch-answers">${solved.map(({tile, tries}) =>
        `<span>${tileHTML(tile)}<small>${tries === 1 ? 'First try' : tries + ' tries'}</small></span>`).join('')}</div>
        <h3>${firstTry === 5 ? 'You got all 5 on your first try!' : 'You solved the mix!'}</h3>
        <p class="ch-note">${firstTry === 5 ? 'You finished a full hand with Mei.' : `You got ${firstTry} of 5 right on your first try.`} Your best is ${mixBest} of 5.</p>
        <div class="ch-actions"><button class="tbtn ch-map-btn">See stages</button>
        <button class="tbtn prime ch-replay">Play a new mix</button></div>`;
      panel.scrollTop = 0;
      snd('challenge-all');
      focus(panel.querySelector('.ch-replay'));
      return;
    }
    const all = fresh && best.every(v => v != null);
    const name = charOf(stage+1).short;
    panel.className = 'challenge paper ch-summary';
    panel.innerHTML = heading() + `<div class="ch-stamps">${best.map((v,i) =>
      portrait(i, v == null ? '' : i === stage && fresh ? 'earned fresh' : 'earned')).join('')}</div>
      <h3>${all ? 'You earned all 3 stamps!' : fresh ? `You earned ${name}’s stamp!` : `You solved all 5 puzzles!`}</h3>
      <p class="ch-note">You got ${firstTry} of 5 right on your first try. Your best is ${best[stage]} of 5.</p>
      <button class="tbtn ch-equip"></button>
      <div class="ch-actions"><button class="tbtn ch-replay">Try new tiles</button>
      <button class="tbtn prime ch-continue">${stage === 2 ? 'See stages' : `Play with ${charOf(stage+2).short}`}</button></div>`;
    updateReward();
    panel.scrollTop = 0;
    snd(all ? 'challenge-all' : ['challenge-bao','challenge-kai','challenge-mei'][stage]);
    focus(panel.querySelector('.ch-continue'));
  }
  function draw(){
    if (n === 5) return finish();
    panel.className = 'challenge paper';
    const [owner, index] = run[n];
    round = owner === 0 ? challengeRound(index, seed) : advancedRound(owner, index, seed);
    const tiles = round.given.map(t => tileHTML(t));
    const slot = owner ? tiles.length : round.given.findIndex(t => t > round.answer);
    tiles.splice(slot < 0 ? tiles.length : slot, 0, '<span class="ch-gap" aria-label="Missing tile">?</span>');
    panel.innerHTML = heading() + `<div class="ch-step">${stage == null ? 'Mix · ' : ''}Round ${n + 1} of 5</div>
      <h3 id="chPrompt">${round.prompt}</h3>
      <div class="ch-given ${tiles.length > 5 ? 'ch-long' : ''}" style="--slots:${tiles.length}">${tiles.join('')}</div>
      <div class="ch-options" role="group" aria-labelledby="chPrompt">${round.options.map(t =>
        `<button class="ch-option" value="${t}" aria-label="${tName(t)}">${tileHTML(t)}</button>`).join('')}</div>
      <p class="ch-note" role="status">${round.tip || tips[index]}</p>
      <button class="tbtn prime ch-next" hidden>${n === 4 ? 'See results' : 'Next puzzle'}</button>`;
    panel.scrollTop = 0;
    focus(panel.querySelector('.ch-option'));
  }
  function start(i){
    stage = i; seed++; n = 0; firstTry = 0;
    solved.length = 0;
    run = stage == null ? challengeMix(seed) : Array.from({length:5}, (_, index) => [stage, index]);
    if (V.tilesDone) return draw();
    panel.className = 'challenge paper';
    panel.innerHTML = heading() + '<p class="ch-note" role="status">The tiles are loading.</p>';
    const loading = panel.querySelector('.ch-note');
    focus(panel.querySelector('.ch-map-btn'));
    const ready = () => {
      if (!loading.isConnected || root.classList.contains('leaving')) return;
      if (V.tilesDone) draw(); else setTimeout(ready, 50);
    };
    ready();
  }
  function choose(button){
    const [owner, index] = run[n];
    const note = panel.querySelector('.ch-note'), t = +button.value;
    if (t !== round.answer){
      button.disabled = true;
      button.classList.add('wrong');
      const hints = ['Look for the exact same picture and number.', 'Look for the number between these 2 tiles.',
        'Keep the same suit and count 3 numbers in a row.', 'Look for a third copy of the same tile.',
        'Look for a pair and 3 numbers in a row in the same suit.'];
      note.textContent = round.retry || (t < 27 && round.answer < 27 && suitOf(t) !== suitOf(round.answer)
        ? `That tile belongs to a different suit. Look for ${SUIT_NAME[suitOf(round.answer)]}.` : hints[index]);
      snd('nope'); focus(panel.querySelector('.ch-option:enabled'));
      return;
    }
    const tries = 1 + panel.querySelectorAll('.wrong').length;
    if (tries === 1) firstTry++;
    if (stage == null) solved.push({ tile:t, tries });
    n++;
    // Earn the stamp on the last correct answer, even if the player closes
    // the panel before choosing See results.
    if (n === 5){
      if (stage == null){
        profile.challengeMixBest = mixBest = Math.max(mixBest ?? 0, firstTry);
      } else {
        fresh = best[stage] == null;
        best[stage] = Math.max(best[stage] ?? 0, firstTry);
        profile.challengeBest = best;
      }
      save();
    }
    button.classList.add('right');
    panel.querySelectorAll('.ch-option').forEach(b => b.disabled = true);
    if (round.groups){
      panel.querySelector('.ch-given').innerHTML = round.groups.map(group =>
        group.map((tile, i) => tileHTML(tile, i === group.length - 1 ? 'ch-end' : '')).join('')).join('');
      // If several sets contain this tile, mark it in the set the hint explains.
      panel.querySelectorAll('.ch-given .tile')[round.placed].classList.add('ch-placed');
    } else panel.querySelector('.ch-gap').outerHTML = tileHTML(t, 'ch-placed');
    panel.querySelector('header .ch-portrait').innerHTML = charOf(owner+1).svg('won');
    panel.querySelector('.current').className = 'done';
    note.textContent = round.why;
    const next = panel.querySelector('.ch-next');
    next.hidden = false; next.focus(); snd('pop');
  }
  root.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || b.disabled || !panel.contains(b)) return;
    if (b.matches('.ch-close')) close();
    else if (b.matches('.ch-mix')) start(null);
    else if (b.matches('.ch-stage')) start(+b.dataset.stage);
    else if (b.matches('.ch-map-btn')) showMap();
    else if (b.matches('.ch-replay')) start(stage);
    else if (b.matches('.ch-continue')) stage === 2 ? showMap() : start(stage+1);
    else if (b.matches('.ch-equip')){
      const id = PRACTICE_BACKS[stage].id;
      if (profile.cos.back !== id){
        profile.cos.back = id;
        applyCos(); save(); updateReward(); snd('pick');
      }
    } else if (b.matches('.ch-next')) draw();
    else if (b.matches('.ch-option')) choose(b);
  });
  root.addEventListener('keydown', e => {
    if (e.repeat && e.key === 'Enter'){ e.preventDefault(); return; }
    if (e.key === 'Escape'){ e.preventDefault(); close(); }
    if (e.key !== 'Tab') return;
    const items = [...panel.querySelectorAll('button:enabled:not([hidden])')];
    const from = e.shiftKey ? 0 : items.length - 1;
    if (e.target === items[from]){ e.preventDefault(); focus(items[e.shiftKey ? items.length - 1 : 0]); }
  });
  pressSounds(root);
  // The portraits are ready immediately, even while the tile art loads.
  showMap();
}
