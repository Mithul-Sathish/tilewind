// Each round can be recreated independently, without advancing the game's shuffle.
function challengeRound(index, seed){
  if (!Number.isInteger(index) || index < 0 || index > 4) throw new RangeError('Expected round 0 to 4');
  let state = hashStr(`challenge/${seed}/${index}`) || 1;
  const pick = n => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) % n;
  };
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
  const root = setOverlay('<div class="overlay"><section class="challenge paper" role="dialog" aria-modal="true" aria-label="Tile Challenge"></section></div>');
  const panel = root.firstElementChild;
  let seed = Date.now(), round, answers, firstTry;
  const close = () => {
    hideInfo(); closeOverlay();
    $('#hChallenge')?.focus({ preventScroll: true });
  };
  const focus = node => node.focus({ preventScroll: true });
  const tips = [
    'A pair is 2 identical tiles. Match the number and the picture.',
    'A Chow is 3 numbers in a row. All 3 tiles must come from the same group, called a suit.',
    'Count up or down to find the missing number. Check the suit too.',
    'A Pung is 3 identical tiles. Look closely at the symbols.',
    'Find the pair or the 3 numbers in a row. Then finish the other group.'
  ];
  const heading = n => `<header><h2>Tile Challenge</h2><button class="ch-close" aria-label="Close Tile Challenge">×</button></header>
    <div class="ch-progress" aria-hidden="true">${Array.from({length:5}, (_,i) => `<i class="${i < n ? 'done' : i === n ? 'current' : ''}"></i>`).join('')}</div>`;
  function draw(){
    const n = answers.length;
    if (n === 5){
      panel.innerHTML = heading(n) + `<div class="ch-step">5 of 5</div>
        <h3>You solved all 5 puzzles!</h3>
        <div class="ch-given">${answers.map(t => tileHTML(t)).join('')}</div>
        <p class="ch-note">${firstTry ? `You got ${firstTry} of 5 right on your first try.` : 'You found every missing tile. Try another round with new tiles.'}</p>
        <div class="ch-actions"><button class="tbtn ch-home">Home</button><button class="tbtn prime ch-replay">Try new tiles</button></div>`;
      snd('final'); focus(panel.querySelector('.ch-replay'));
      return;
    }
    round = challengeRound(n, seed);
    const tiles = round.given.map(t => tileHTML(t));
    const slot = round.given.findIndex(t => t > round.answer);
    tiles.splice(slot < 0 ? tiles.length : slot, 0, '<span class="ch-gap" aria-label="Missing tile">?</span>');
    panel.innerHTML = heading(n) + `<div class="ch-step">Round ${n + 1} of 5</div>
      <h3 id="chPrompt">${round.prompt}</h3>
      <div class="ch-given">${tiles.join('')}</div>
      <div class="ch-options" role="group" aria-labelledby="chPrompt">${round.options.map(t =>
        `<button class="ch-option" value="${t}" aria-label="${tName(t)}">${tileHTML(t)}</button>`).join('')}</div>
      <p class="ch-note" role="status">${tips[n]}</p>
      <button class="tbtn prime ch-next" hidden>${n === 4 ? 'See results' : 'Next puzzle'}</button>`;
    panel.scrollTop = 0;
    focus(panel.querySelector('.ch-option'));
  }
  function start(){
    answers = []; firstTry = 0; draw();
  }
  function choose(button){
    const note = panel.querySelector('.ch-note'), n = answers.length, t = +button.value;
    if (t !== round.answer){
      button.disabled = true;
      button.classList.add('wrong');
      const hints = ['Look for the exact same picture and number.', 'Look for the number between these 2 tiles.',
        'Keep the same suit and count 3 numbers in a row.', 'Look for a third copy of the same tile.',
        'Look for a pair and 3 numbers in a row in the same suit.'];
      note.textContent = t < 27 && round.answer < 27 && suitOf(t) !== suitOf(round.answer)
        ? `That tile belongs to a different suit. Look for ${SUIT_NAME[suitOf(round.answer)]}.` : hints[n];
      snd('nope'); focus(panel.querySelector('.ch-option:enabled'));
      return;
    }
    if (!panel.querySelector('.wrong')) firstTry++;
    answers.push(t);
    button.classList.add('right');
    panel.querySelectorAll('.ch-option').forEach(b => b.disabled = true);
    panel.querySelector('.ch-gap').outerHTML = tileHTML(t);
    panel.querySelector('.current').className = 'done';
    note.textContent = round.why;
    const next = panel.querySelector('.ch-next');
    next.hidden = false; next.focus(); snd('pop');
  }
  root.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || b.disabled || !panel.contains(b)) return;
    if (b.matches('.ch-close,.ch-home')) close();
    else if (b.matches('.ch-replay')){ seed++; start(); }
    else if (b.matches('.ch-next')) draw();
    else if (b.matches('.ch-option')) choose(b);
  });
  root.addEventListener('keydown', e => {
    if (e.key === 'Escape'){ e.preventDefault(); close(); }
    if (e.key !== 'Tab') return;
    const items = [...panel.querySelectorAll('button:enabled:not([hidden])')];
    const from = e.shiftKey ? 0 : items.length - 1;
    if (e.target === items[from]){ e.preventDefault(); focus(items[e.shiftKey ? items.length - 1 : 0]); }
  });
  pressSounds(root);
  // The title is interactive before the small pictures finish encoding.
  if (V.tilesDone) start();
  else {
    panel.innerHTML = heading(0) + '<p class="ch-note" role="status">The tiles are loading.</p>';
    focus(panel.querySelector('.ch-close'));
    const ready = () => {
      if (!root.isConnected || root.classList.contains('leaving')) return;
      if (V.tilesDone) start(); else setTimeout(ready, 50);
    };
    ready();
  }
}
