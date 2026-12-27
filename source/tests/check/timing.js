// Drive the real deal coroutine with a virtual clock. A late timer should
// consume the animation budget, never the time a player spends on a card.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../../src/view3d.js'), 'utf8');
const start = source.indexOf('async function deal(showCard)');
const script = new vm.Script(source.slice(start, source.indexOf('function warmUp()', start)) + '\ndeal');

async function run(scale, stalls, mode = 'play'){
  let now = 0;
  const phases = [], waits = [], button = { focus(){} };
  const draw = () => phases.push(context.dealPhase);
  const context = {
    ok:true, mode:'game', autotest:false, token:1, document:{ getElementById:() => button },
    dealRunning:false, finishDeal:null, washT:0, clearTimeout, reduced:() => false,
    tiles:[], hand:new Map(), wake(){}, lastHandKey:null, dealPhase:0,
    S:{ mode }, speed:() => scale, DEAL_GAP:.075, performance:{ now:() => now },
    render:draw, sync:draw, pause:async ms => {
      now += ms * scale + (stalls[waits.length] || 0);
      waits.push(ms * scale);
    }
  };
  const deal = script.runInNewContext(context);
  await deal(async () => { now += 4000; });
  assert.equal(button.hidden, true);
  assert.equal(context.dealRunning, false);
  assert.equal(context.finishDeal, null);
  return { phases, waits, elapsed:Math.round(now - 4000) };
}

(async () => {
  for (const scale of [.65, .9, 1.15]){
    const normal = await run(scale, []);
    assert.deepEqual(normal.phases, [1,2,4,0]);
    assert.equal((await run(scale, [175])).elapsed, normal.elapsed);
    assert.deepEqual((await run(scale, [1300])).phases, [1,4,0]);
    assert.equal((await run(scale, [0,750])).waits.length, 2);
    const online = await run(scale, [1300], 'net');
    assert.deepEqual(online.phases, normal.phases);
    assert.equal(online.elapsed, normal.elapsed + 1300);
  }
  console.log('Deal timing passed for all 3 paces, late frames and the independent multiplayer clock.');
})().catch(error => { console.error(error); process.exitCode = 1; });

// Exercise the real adaptive quality check with virtual animation frames.
// A deliberate 30 fps deal must not force the rest of the match to 30 fps.
{
  const start = source.indexOf('function checkFramePace(');
  const run = new vm.Script(source.slice(start, source.indexOf('function detectTier()', start)) + '\ncheckFramePace');
  let now = 5000, drops = 0, saves = 0;
  const context = {
    window:{ TW_auto:true }, document:{ hidden:false }, qF:[], qAt60:false, qHold:0,
    tier:0, fps30:false, roomOn:true, tableScale:1,
    setTableScale:v => context.tableScale = v, setRoom:v => context.roomOn = v,
    perfSave:() => saves++, stepDown:() => drops++
  };
  const check = run.runInNewContext(context);
  function frames(count, ms, deal){
    for (let i = 0; i < count; i++) check(now += ms, ms, true, false, deal);
  }
  frames(50, 1000/30, true);
  frames(30, 1000/60, false);
  assert.equal(drops, 0, 'Keep the correct budget during and after a capped deal');
  frames(30, 1000/30, false);
  assert.equal(drops, 1, 'A slow uncapped turn should still adjust quality');
  now += 1000;
  frames(8, 80, true);
  assert.equal(saves, 1);
  assert.equal(context.tableScale, .75);
  assert.equal(context.fps30, true);
  console.log('Frame pacing passed for capped deals, full-speed turns and slow hardware.');
}

// Even a GPU that never reports completion cannot block a new phase or
// the player's first turn. Exercise the same fence lifecycle as the game.
{
  const start = source.indexOf('let dealFence =');
  const script = new vm.Script(source.slice(start, source.indexOf('function frame(now)', start)) +
    '\n({ ready:dealFrameReady, submit:recordDealFrame, clear:clearDealFence })');
  let status = 'busy', pending = null, submissions = 0;
  const gl = {
    SYNC_GPU_COMMANDS_COMPLETE:1, TIMEOUT_EXPIRED:'busy',
    fenceSync(command, flags){
      assert.equal(command, 1);
      assert.equal(flags, 0);
      assert.equal(pending, null);
      return pending = ++submissions;
    },
    clientWaitSync(id, flags, timeout){
      assert.equal(id, pending);
      assert.equal(flags, 0);
      assert.equal(timeout, 0, 'Never wait for the GPU on the main thread');
      return status;
    },
    deleteSync(id){ assert.equal(id, pending); pending = null; }
  };
  const state = { tier:0, dealPhase:1, fps30:false, NOGL:false, glUnavailable:false,
    renderer:{ getContext:() => gl, capabilities:{ isWebGL2:true } } };
  const gpu = script.runInNewContext(state);
  for (const phase of [1,2,4]){
    state.dealPhase = phase;
    assert.ok(gpu.ready(), 'Always draw the start of a new deal phase');
    gpu.submit(true);
    for (let i = 0; i < 30; i++) assert.equal(gpu.ready(), false);
  }
  state.dealPhase = 0;
  assert.ok(gpu.ready());
  assert.equal(pending, null);
  assert.equal(submissions, 3);
  state.dealPhase = 1;
  for (status of ['ready', 'failed']){
    gpu.submit(true);
    assert.ok(gpu.ready());
    assert.equal(pending, null);
  }
  gpu.submit(true);
  gpu.clear();
  assert.equal(pending, null);
  gpu.submit(false);
  state.renderer.capabilities.isWebGL2 = false;
  gpu.submit(true);
  assert.equal(pending, null, 'Uncapped and WebGL 1 deals use the normal draw path');
  console.log('GPU pacing passed for slow frames, phase changes, failures and WebGL 1.');
}
