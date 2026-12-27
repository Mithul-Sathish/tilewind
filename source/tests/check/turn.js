// node source/tests/check/turn.js
// Exercise the real turn loop through the first discard prompt. Count table
// synchronizations instead of timing frames, so this also runs without a GPU.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '../../', file), 'utf8');
const engine = read('v2.html'), flow = read('src/flow.js');
function part(file, from, to){
  const start = file.indexOf(from), end = file.indexOf(to, start);
  assert.ok(start >= 0 && end > start, 'Missing ' + from);
  return file.slice(start, end);
}
const run = Function('S', 'render', 'sleep', 'claim', `
  'use strict';
  ${part(engine, 'function countsOf(', 'function decompositions(')}
  ${part(engine, 'const sortTiles =', 'function newMatch(')}
  ${part(engine, 'function drawTile(', 'function setupHand(')}
  ${part(engine, 'function selfOptions(', 'function scoreHand(')}
  ${part(flow, 'async function playHand(', 'async function resolveClaims(')}
  ${part(flow, 'function waitHuman(ui)', 'const callLevel = ')}
  const token = 0, autotest = false, settings = {coach:0}, profile = {};
  const noop = () => {}, snd = noop, haptic = noop, noteNew = noop, saveResume = noop,
        callStroke = noop, questEvent = noop, save = noop, coachForTurn = noop, setTimeout = noop;
  const NET = {live:() => false}, V = {whenLanded:async () => {}};
  const pace = () => ({think:[0,0], hold:0, f:1}), callLevel = () => 'guided';
  const gentleTable = () => false, botTempo = () => 1, botDiscard = pi => S.players[pi].drawnId;
  const resolveClaims = () => claim, tutIntro = () => { S.tutStep = 1; }, tutTurn = noop;
  return playHand({turn:claim ? 3 : 0, needDraw:true, kongDraw:false});
`);
async function check(type, mode = 'play'){
  const claim = type && {type, pi:0, start:0};
  const players = Array.from({length:4}, (_, i) => ({
    hand:[], discards:[], melds:[], flowers:[], isHuman:i === 0
  }));
  const me = players[0];
  me.hand = [0,1,4,6,9,11,14,16,19,22,28,31,31].map((t,id) => ({id,t}));
  const tile = {id:100, t:type === 'chow' ? 2 : 31};
  const state = {players, mode, ui:{}, wall:[tile, {id:101, t:26}], recent:[], fedBy:[]};
  const frames = [], pauses = [], stop = new Error('Reached the discard prompt');
  function render(){
    frames.push([state.turn, me.hand.length, me.melds.length, state.ui.mode || '-']);
    if (state.ui.mode === 'discard') throw stop;
  }
  await assert.rejects(run(state, render, ms => pauses.push(ms), claim), e => e === stop);
  if (claim){
    assert.deepEqual(frames, [
      [3,13,0,'-'], [3,13,0,'-'], [3,11,1,'-'], [0,11,1,'discard']
    ], type + ' should move the meld, then enable the rack in one update');
    assert.equal(pauses.at(-1), 420);
    assert.equal(me.melds[0].claimed, tile.id);
    assert.ok(me.melds[0].tiles.includes(tile));
    assert.equal(players[3].discards.length, 0);
    assert.equal(state.wall.length, 1);
  } else {
    const expected = [[0,14,0,'discard']];
    if (mode === 'tut') expected.unshift([0,14,0,'-']);
    assert.deepEqual(frames, expected, 'Only the guided introduction needs an early rack update');
    assert.equal(me.drawnId, tile.id);
  }
}
(async () => {
  await check();
  await check(null, 'tut');
  await check('pung');
  await check('chow');
  console.log('Turn updates passed for solo and guided draws, Pung and Chow.');
})().catch(e => { console.error(e); process.exitCode = 1; });
