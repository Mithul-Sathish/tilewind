// node source/tests/check/puzzles.js. Check every possible completion, not just the choices.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '../../', file), 'utf8');
const names = read('v2.html');
const round = vm.runInNewContext([
  names.slice(names.indexOf('const HAN_NUM'), names.indexOf('const C = {')),
  read('src/meta.js').match(/^const hashStr = .*$/m)[0],
  read('src/advanced.js'), 'advancedRound'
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
