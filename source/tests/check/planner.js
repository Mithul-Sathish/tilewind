// node source/tests/check/planner.js
// Compare every distinct throw with the original engine, without a browser.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = name => fs.readFileSync(path.join(__dirname, '../../', name), 'utf8');
const engine = read('v2.html');
const section = (start, end) => engine.slice(engine.indexOf(start), engine.indexOf(end));
const { countsOf, waitsOf, shanten, isWin, isSevenPairs, decompositions, analyze } = Function(`
  'use strict';
  ${section('const HAN_NUM', 'const C = {')}
  ${section('function countsOf(', 'function speed(')}
  ${section('const seatWind =', 'function newMatch(')}
  ${section('function unseenFor(', 'function threatSeats(')}
  return { countsOf, waitsOf, shanten, isWin, isSevenPairs, decompositions, analyze(players){
    S = { players, dealer:0, roundWind:0 };
    return { unseen:unseenFor(0), choices:analyzeDiscards(0) };
  }};
`)();
const {planThrow, planWin} = Function('countsOf', 'shanten', 'isWin', 'isSevenPairs', 'decompositions',
  "'use strict';\n" + read('src/planner.js') + '\nreturn {planThrow, planWin};')(countsOf, shanten, isWin, isSevenPairs, decompositions);

const types = Array.from({ length:34 }, (_, t) => t);
let throws = 0, hands = 0, examples = 0;

function checkWin(hand, sets, thrown, draw){
  const melds = Object.freeze(sets.map(group => Object.freeze({tiles:Object.freeze(group.map(t => Object.freeze({t})))})));
  const {groups, at} = planWin(hand, melds, thrown, draw);
  const expected = hand.map(x => x.t);
  expected[expected.indexOf(thrown)] = draw;
  const sorted = a => [...a].sort((x,y) => x-y);
  assert.deepEqual(sorted(groups.flat()), sorted([...expected, ...sets.flat()]));
  assert.deepEqual(groups.slice(0, sets.length), sets.map(sorted));
  assert.ok(at >= sets.length && groups[at].includes(draw), 'Drawn tile must complete a group in the loose tiles');
  assert.equal(groups.length, isSevenPairs(countsOf(expected.map(t => ({t})))) ? 7 : 5);
  for (const [i,g] of groups.entries()){
    const pair = groups.length === 7 || i === 4;
    if (pair) assert.deepEqual(g, [g[0],g[0]]);
    else if (g[0] === g[1]) assert.ok((g.length === 3 || g.length === 4) && g.every(t => t === g[0]));
    else {
      assert.ok(g[0] < 27 && g[0] % 9 < 7);
      assert.deepEqual(g, [g[0],g[0]+1,g[0]+2]);
    }
  }
  examples++;
}
function check(tiles, sets = [], visible = []){
  const copies = Array(34).fill(0);
  function take(t){
    assert.ok(++copies[t] <= 4, 'More than four copies in test hand');
    return Object.freeze({ id:4*t + copies[t] - 1, t });
  }
  const hand = Object.freeze(tiles.map(take));
  assert.equal(hand.length, 14 - 3*sets.length);
  const players = Array.from({ length:4 }, () => ({ hand:[], melds:[], discards:[] }));
  players[0].hand = hand;
  players[0].melds = sets.map(group => ({ tiles:group.map(take) }));
  visible.forEach((t,i) => players[i%4].discards.push(take(t)));
  const { unseen, choices } = analyze(players);
  Object.freeze(unseen);
  const plans = new Map();
  for (const { t, sh, uke } of choices){
    const choice = planThrow(hand, sets.length, t, unseen);
    const kept = hand.filter((_, i) => i !== tiles.indexOf(t));
    // Use the engine's winning waits when ready, including exhausted tiles.
    // Otherwise rebuild the hand with each available draw independently.
    const useful = sh === 0 ? waitsOf(countsOf(kept), sets.length) :
      types.filter(x => unseen[x] > 0 && shanten(countsOf([...kept, { t:x }]), sets.length) < sh);
    const draws = useful.map(x => ({ t:x, left:unseen[x] }));
    assert.deepEqual(choice, { distance:sh + 1, draws }, JSON.stringify({ tiles, sets, t }));
    assert.equal(draws.reduce((sum, x) => sum + x.left, 0), uke);
    if (choice.distance === 1){
      for (const d of choice.draws) if (d.left) checkWin(hand, sets, t, d.t);
    }
    plans.set(t, choice);
    throws++;
  }
  assert.equal(plans.size, new Set(tiles).size);
  assert.equal(planThrow(hand, sets.length, types.find(t => !tiles.includes(t)), unseen), null);
  hands++;
  return plans;
}

// One winning type has no hidden copies. The other has one.
const sets = [0,1,2, 9,10,11, 18,19,20];
const ready = [...sets, 27,27,31,31,4];
assert.deepEqual(check(ready, [], [27,27,31]).get(4), {
  distance:1, draws:[{ t:27, left:0 }, { t:31, left:1 }]
});
assert.deepEqual(check([...sets, 27,28,31,31,4], [], [27,27,27,28,28,28,31,31]).get(4),
  { distance:2, draws:[] });
// Seven Pairs, nine possible wins in one suit, and a throw from four copies.
assert.deepEqual(check([0,0,3,3,8,8,9,9,13,13,20,20,27,30]).get(30),
  { distance:1, draws:[{ t:27, left:3 }] });
assert.equal(check([0,0,0,1,2,3,4,5,6,7,8,8,8,31]).get(31).draws.length, 9);
const open = [[0,1,2], [10,10,10], [31,31,31,31], [20,21,22]];
assert.deepEqual(check([27,27,27,27,32], open.slice(0,3)).get(27).draws, [{ t:32, left:3 }]);
assert.deepEqual(check([27,32], open, [32,32,32]).get(27), { distance:1, draws:[{ t:32, left:0 }] });

// The 2 of Characters could go in the pair or the set you already
// made. The drawn copy must be in the pair. Keep the Kong intact too.
const fixed = [[2,0,1], [10,10,10], [31,31,31,31], [21,20,22]];
assert.deepEqual(check([1,32], fixed).get(32).draws, [{t:1,left:2}]);
assert.equal(planWin([{t:4},{t:32}], fixed.map(g => ({tiles:g.map(t => ({t}))})), 4, 31), null);
check([27,32], [[0,0,0,0],[3,3,3,3],[5,5,5,5],[7,7,7,7]]);
// A hand that also fits into four runs should still illustrate Seven Pairs.
check([0,0,1,1,2,2,3,3,4,4,5,5,6,31]);
assert.ok(examples > 9);

// Deal without replacement from the remaining wall after each set is exposed.
let seed = 173;
for (let m = 0; m <= 4; m++) for (let i = 0; i < 20; i++){
  const melds = open.slice(0, m);
  const wall = types.flatMap(t => Array(4).fill(t));
  for (const t of melds.flat()) wall.splice(wall.indexOf(t), 1);
  function draw(){
    seed = seed * 16807 % 2147483647;
    return wall.splice(seed % wall.length, 1)[0];
  }
  check(Array.from({ length:14 - 3*m }, draw), melds, Array.from({ length:3*i }, draw));
}
console.log(`Try a throw passed for ${throws} choices in ${hands} hands with 0 to 4 open sets and ${examples} winning draws.`);
