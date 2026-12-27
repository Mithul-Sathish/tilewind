// node source/tests/check/puzzles.js. Check every possible completion, not just the choices.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '../../', file), 'utf8');
const names = read('v2.html');
const { advancedRound: round, challengeRound, challengeMix } = vm.runInNewContext([
  names.slice(names.indexOf('const HAN_NUM'), names.indexOf('const C = {')),
  read('src/meta.js').match(/^const hashStr = .*$/m)[0],
  read('src/challenge.js'), read('src/advanced.js'), '({ advancedRound, challengeRound, challengeMix })'
].join('\n'));

// The smallest tile can only start a Chow, a Pung or the one allowed pair.
function fits(tiles, pair){
  if (!tiles.length) return !pair;
  const t = tiles[0];
  if (pair && tiles[1] === t && fits(tiles.slice(2), false)) return true;
  if (tiles[2] === t && fits(tiles.slice(3), pair)) return true;
  if (t >= 27 || t % 9 > 6) return false;
  const rest = tiles.slice(1);
  for (const n of [t + 1, t + 2]){
    const pos = rest.indexOf(n);
    if (pos < 0) return false;
    rest.splice(pos, 1);
  }
  return fits(rest, pair);
}

const lengths = [[2, 4, 5, 5, 7], [7, 10, 10, 13, 13]];
const ascending = (a, b) => a - b;
for (const stage of [1, 2]) for (let index = 0; index < 5; index++){
  const seen = new Set(), slots = new Set();
  for (let seed = 0; seed < 1000; seed++){
    const puzzle = round(stage, index, seed);
    const { given, answer, options, groups } = puzzle;
    assert.deepEqual(puzzle, round(stage, index, seed));
    assert.equal(groups.flat()[puzzle.placed], answer);
    assert.equal(given.length, lengths[stage - 1][index]);
    assert.equal(options.length, 3);
    assert.equal(new Set(options).size, 3);
    assert(options.includes(answer));
    slots.add(options.indexOf(answer));
    assert([...given, ...options].every(t => Number.isInteger(t) && t >= 0 && t < 34));
    const pair = given.length % 3 === 1;
    assert.equal(groups.filter(g => g.length === 2).length, Number(pair));
    assert(groups.every(g => [2, 3].includes(g.length) && fits(g, g.length === 2)));
    assert.deepEqual([...groups.flat()].sort(ascending), [...given, answer].sort(ascending));
    const key = given.join(',') + '/' + answer;
    if (seen.has(key)) continue;
    seen.add(key);
    const valid = [];
    for (let t = 0; t < 34; t++){
      const copies = given.filter(v => v === t).length;
      assert(copies <= 4 && (copies < 4 || !options.includes(t)));
      if (copies < 4 && fits([...given, t].sort(ascending), pair)) valid.push(t);
    }
    assert.deepEqual(valid, [answer], 'Ambiguous or invalid puzzle ' + key);
  }
  assert.equal(slots.size, 3);
  assert(seen.size >= 10);
  console.log('Stage', stage, 'round', index + 1, 'passed for 1000 seeds and', seen.size, 'distinct hands.');
}

// Every mix includes all three players, a unique set of puzzles, and
// a 14-tile finish. Check Bao's puzzles against all 34 tile types too.
const patterns = new Set(), orders = new Set();
for (let seed = 0; seed < 1000; seed++){
  const mix = challengeMix(seed);
  assert.deepEqual(challengeMix(seed), mix);
  assert.equal(mix.length, 5);
  assert.equal(new Set(mix.map(([player]) => player)).size, 3);
  orders.add(mix.map(([player]) => player).join());
  const seen = new Set();
  for (const [n, [stage, index]] of mix.entries()){
    patterns.add(stage + '/' + index);
    const { given, answer, options } = stage ? round(stage, index, seed) : challengeRound(index, seed);
    assert.equal(given.length === 13, n === 4);
    if (!stage){
      const valid = Array.from({length:34}, (_, t) => t).filter(t =>
        fits([...given, t].sort(ascending), given.length % 3 === 1));
      assert.deepEqual(valid, [answer]);
      assert.equal(new Set(options).size, 3);
      assert(options.includes(answer));
    }
    seen.add([...given].sort(ascending).join());
  }
  assert.equal(seen.size, 5);
}
assert.equal(patterns.size, 15);
assert.equal(orders.size, 4);
console.log('1000 mixes passed with all 15 puzzle types and 4 player orders.');
