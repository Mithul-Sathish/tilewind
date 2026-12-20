// Solved groups in one suit. H is a Wind or Dragon. Removing the middle tile
// of the first group leaves exactly one solution, even before choices are shown.
// Shifting or reversing the numbers and changing suits preserve that property.
const challengeHands = [
  [ // Kai
    ['123'],
    ['55 123', '66 234'],
    ['123 345', '456 123', '123 123'],
    ['444 123', '222 345', '123 444'],
    ['456 234 11', '77 345 111', '123 123 55']
  ],
  [ // Mei
    ['22 123 567', '55 123 123', '234 456 11'],
    ['456 456 HHH 11', '77 123 123 HHH', '567 123 HHH 22'],
    ['123 345 567 55', '456 456 333 11', '345 123 567 11'],
    ['345 123 567 HHH 11', '123 345 567 HHH 44', '456 123 234 HHH 77'],
    ['234 234 456 111 77', '456 111 123 234 77', '123 555 567 777 22']
  ]
];

function advancedRound(stage, index, seed){
  const patterns = challengeHands[stage - 1]?.[index];
  if (!Number.isInteger(stage) || !Number.isInteger(index) || !patterns) throw new RangeError('Expected stage 1 or 2 and round 0 to 4');
  // Per-round state keeps practice independent of the table and of earlier guesses.
  let state = hashStr(`advanced/${stage}/${index}/${seed}`) || 1;
  const pick = n => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) % n;
  };
  const pattern = patterns[pick(patterns.length)];
  const high = Math.max(...pattern.match(/[1-9]/g).map(Number));
  const base = 9 * pick(3), shift = pick(10 - high), reverse = pick(2), honor = 27 + pick(7);
  const tile = c => c === 'H' ? honor : base + shift + (reverse ? high - Number(c) : Number(c) - 1);
  const ascending = (a, b) => a - b;
  const groups = pattern.split(' ').map(group => Array.from(group, tile).sort(ascending));
  const target = groups[0], answer = target[1];
  groups.sort((a, b) => b.length - a.length || a[0] - b[0]);
  const placed = groups.slice(0, groups.indexOf(target)).flat().length + 1;
  const given = groups.flat().sort(ascending);
  given.splice(given.indexOf(answer), 1);

  // Nearby tiles in the right suit keep the choice about grouping, not color.
  const choices = [];
  for (let t = base; t < base + 9; t++){
    if (t !== answer && given.filter(v => v === t).length < 4) choices.push(t);
  }
  choices.sort((a, b) => Math.abs(a - answer) - Math.abs(b - answer));
  const options = [choices.splice(pick(3), 1)[0], choices[pick(3)]];
  options.splice(pick(3), 0, answer);

  const pair = groups[groups.length - 1].length === 2;
  const count = groups.length - Number(pair);
  const prompt = count === 1 && !pair ? 'Which tile makes a Chow?'
    : `Which tile makes ${count} ${count === 1 ? 'set' : 'sets'}${pair ? ' and 1 pair' : ''}?`;
  const tip = (stage === 1 ? [
    'A Chow needs 3 numbers in a row from the same group, called a suit.',
    'Find the set of 3 first. Which tile still needs a match?',
    'Use each tile once. Both sets can include the same number.',
    'Try a Pung of 3 identical tiles and a Chow of 3 numbers in a row.',
    'Save 2 identical tiles for the pair. Can you use all the others?'
  ] : [
    'A set has 3 matching tiles or 3 numbers in a row from the same suit.',
    'Start with the 3 matching Winds or Dragons. They make a Pung.',
    'Check which numbers can go in more than 1 set.',
    'Set the 3 matching Winds or Dragons aside. What can you make with the rest?',
    'Try using copies of the same tile in different sets.'
  ])[index];
  let why, retry;
  if (target.length === 2){
    why = `Use 2 copies of the ${tName(answer)} for the pair.`;
    retry = 'Find the sets first. Which tile still needs a match?';
  } else if (target[0] === target[2]){
    why = `The third copy of the ${tName(answer)} makes a Pung.`;
    retry = 'Keep the 3 numbers in a row together. Which tile appears twice?';
  } else {
    const [a, b, c] = target.map(t => t % 9 + 1);
    why = `The ${a}, ${b} and ${c} of ${SUIT_NAME[Math.floor(base / 9)]} make a Chow.`;
    retry = `Look for the number between ${a} and ${c} to finish a Chow.`;
  }
  return { prompt, given, options, answer, why, tip, retry, groups, placed };
}
