// node source/tests/check/recovery.js
// Simulate a file reload losing one or both localStorage entries. The normal
// deal test exercises the same startup code with a real browser and a match.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const script = new vm.Script(fs.readFileSync(path.join(__dirname, '../../src/meta.js'), 'utf8') + '\nprofile.xp');
const profile = 'tilewind.v1', resume = 'tilewind.resume';
function storage(){
  const data = new Map();
  return {
    getItem: k => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: k => data.delete(k),
    clear: () => data.clear()
  };
}
const local = storage(), session = storage();
function open({ pathname = '/tilewind.html', protocol = 'file:', type = 'reload', tab = session } = {}){
  let hide;
  const xp = script.runInNewContext({
    window: { addEventListener(name, fn){ if (name === 'pagehide') hide = fn; } },
    location: { protocol, pathname }, performance: { getEntriesByType: () => [{ type }] },
    localStorage: local, sessionStorage: tab
  });
  return { xp, leave: () => hide?.({ persisted: false }) };
}
const saved = '{"xp":37}', deal = '{"v":2,"loop":{"opening":true}}';
function loseStorage(){
  const game = open({ type:'navigate' });
  local.setItem(profile, saved);
  local.setItem(resume, deal);
  game.leave();
  local.clear();
}
loseStorage();
const restored = open();
assert.equal(restored.xp, 37);
assert.equal(local.getItem(resume), deal);
local.removeItem(resume);
restored.leave();
assert.equal(open().xp, 37);
assert.equal(local.getItem(resume), null, 'A completed game came back');

loseStorage();
local.setItem(profile, '{"xp":88}');
local.setItem(resume, 'newer');
assert.equal(open().xp, 88);
assert.equal(local.getItem(resume), 'newer');
local.clear();
assert.equal(open().xp, 0, 'Recovery was replayed twice');

for (const other of [{ pathname:'/copy.html' }, { type:'navigate' }, { type:'back_forward' }, { protocol:'https:' }, { tab:storage() }]){
  loseStorage();
  assert.equal(open(other).xp, 0);
  assert.equal(local.getItem(resume), null);
}
assert.doesNotThrow(() => open({ tab: { getItem(){ throw new Error('Storage blocked'); } } }).leave());
console.log('File recovery passed. A reload can restore missing saves without overwriting newer progress.');
