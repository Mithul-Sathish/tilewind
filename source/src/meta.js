/* =========================================================
   WHAT YOU KEEP: profile, ranks, tables, collection, quests, the daily hand.
   Everything saves itself. Nothing here touches the rules.
   ========================================================= */
const KEY = 'tilewind.v1', RKEY = 'tilewind.resume';
// Some browsers can lose the latest file: localStorage writes on reload.
// Carry the last snapshot across just that navigation, never across other
// copies of the game. Shared web saves and normal turns need no extra writes.
if (typeof location !== 'undefined' && location.protocol === 'file:'){
  const key = 'tilewind.reload';
  try {
    const raw = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    if (raw && performance.getEntriesByType('navigation')[0]?.type === 'reload'){
      const saved = JSON.parse(raw);
      if (saved.path === location.pathname){
        for (const k of [KEY, RKEY]){
          if (localStorage.getItem(k) == null && typeof saved[k] === 'string') localStorage.setItem(k, saved[k]);
        }
      }
    }
  } catch(e){} // Storage can be disabled on school devices.
  window.addEventListener('pagehide', e => {
    if (e.persisted) return;
    try {
      sessionStorage.setItem(key, JSON.stringify({
        path:location.pathname, [KEY]:localStorage.getItem(KEY), [RKEY]:localStorage.getItem(RKEY)
      }));
    } catch(e){}
  });
}
function load(k = KEY){ try { return JSON.parse(localStorage.getItem(k)) || null; } catch(e){ return null; } }
function save(){ try { localStorage.setItem(KEY, JSON.stringify(profile)); } catch(e){} }
const defaults = {
  xp:0, games:0, hands:0, wins:0, bestFan:0, winRun:0, stamps:{}, theme:'jade', themePts:0,
  daily:{}, dailyDays:0, dailyLast:null, quests:null, tut:false,
  settings:{ coach:2, helpers:true, music:.45, sfx:.8, pace:'normal', calls:'guided', autoSort:'on', sortStyle:'suit', difficulty:0, length:4, oneTap:false, haptics:true }
};
const stored = load() || {};
let profile = Object.assign({}, defaults, stored);
profile.settings = Object.assign({}, defaults.settings, stored.settings || {});
(() => { // carry an older save forward
  const s = profile.settings, o = stored.settings || {};
  if (typeof o.coach === 'boolean') s.coach = o.coach ? 2 : 0;
  if (o.sound === false){ s.music = 0; s.sfx = 0; }
  if (o.speed === 2) s.fast = true;
  if (s.length === 8) s.length = 16; if (![1, 4, 16].includes(s.length)) s.length = 4;
  if (stored.hands > 0 && stored.tut === undefined) profile.tut = true;
  if (Object.values(profile.daily || {}).some(v => v === true)) profile.daily = {};
  profile.stamps = profile.stamps || {}; profile.daily = profile.daily || {};
  if (o.labels !== undefined && o.helpers === undefined) s.helpers = !!o.labels;
  if (o.fast === true && o.pace === undefined) s.pace = 'fast';
  if (o.calls === undefined && stored.kind) s.calls = stored.kind === 'new' ? 'guided' : 'standard';
  if (!['relaxed','normal','fast'].includes(s.pace)) s.pace = 'normal';
  if (s.pace === 'relaxed' && !s.paceChosen) s.pace = 'normal'; // Calm used to be the default, and it felt like lag; it stays one tap away in Settings
  if (!['guided','standard','expert'].includes(s.calls)) s.calls = 'guided';
  delete s.labels; delete s.fast;
  delete s.sound; delete s.speed; delete profile.skin; delete profile.ach; delete profile.streak; delete profile.lastDay;
})();
const settings = profile.settings;

const hashStr = s => { let h = 2166136261; for (const ch of s){ h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
function dayKey(d = new Date()){ return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); }
const niceDate = k => { const [y, m, d] = k.split('-'); return +d + ' ' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][m - 1] + ' ' + y; };

/* seats: each has one accent, used on its wind marker, plaque and brush-stroke */
const SEAT = [
  { name:'You',    lac:'#A8281E', bright:'#D9503C', ink:'#F1E3C6' },
  { name:'Right',  lac:'#B98A2C', bright:'#E3BC62', ink:'#2A1C08' },
  { name:'Across', lac:'#23745A', bright:'#5DBB97', ink:'#F1E3C6' },
  { name:'Left',   lac:'#27447F', bright:'#7C9BE0', ink:'#F1E3C6' }
];
/* the three computer players: friendly characters, one per seat, so you play against someone and not a direction.
   charOf(seat) is the one place the rest of the game reads them from (the 3D plaques too). Portraits are small
   inline SVGs, drawn once per expression and kept: idle, think, happy (made a set), won, lost. */
const CHARS = [
  null,
  { id:'bao', name:'Bao the Panda', short:'Bao', line:'Calm and careful. Never in a hurry.', fur:'#F4EFE6', dark:'#2A2622', nose:'#2A2622' },
  { id:'kai', name:'Kai the Tiger', short:'Kai', line:'Bold. Always goes for a big hand.', fur:'#E8923A', dark:'#3A2414', nose:'#C0504A' },
  { id:'mei', name:'Mei the Crane', short:'Mei', line:'Quick. Grabs every tile she can use.', fur:'#F7F4EE', dark:'#2A2A30', nose:'#D9A441' }
];
const CFACE = {}; // cache: one string per character and expression
function charFaceSVG(seat, expr = 'idle'){
  const k = seat + ':' + expr; if (CFACE[k]) return CFACE[k];
  const c = CHARS[seat], bg = SEAT[seat].lac, d = c.dark, ink = '#1E1611';
  let head = '';
  if (c.id === 'bao') head = `<circle cx="18" cy="18" r="8" fill="${d}"/><circle cx="46" cy="18" r="8" fill="${d}"/><circle cx="32" cy="36" r="20" fill="${c.fur}"/>`
    + `<ellipse cx="24" cy="34" rx="6" ry="7.5" fill="${d}" transform="rotate(-20 24 34)"/><ellipse cx="40" cy="34" rx="6" ry="7.5" fill="${d}" transform="rotate(20 40 34)"/>`;
  else if (c.id === 'kai') head = `<path d="M14 22 L18 9 L27 17Z M50 22 L46 9 L37 17Z" fill="${c.fur}" stroke="${d}" stroke-width="1.5" stroke-linejoin="round"/><circle cx="32" cy="35" r="20" fill="${c.fur}"/>`
    + `<path d="M32 15 v7 M25 17 l2 6 M39 17 l-2 6 M12.5 33 h6 M13.5 40 h5 M51.5 33 h-6 M50.5 40 h-5" stroke="${d}" stroke-width="2.4" stroke-linecap="round"/><ellipse cx="32" cy="44" rx="11" ry="8" fill="#FFF6EA"/>`;
  else head = `<path d="M41 47 Q48 58 44 64 L28 64 Q30 54 26 48Z" fill="${c.fur}"/><path d="M33 52 Q36 58 34 64" stroke="${d}" stroke-width="4" fill="none"/><circle cx="31" cy="33" r="17" fill="${c.fur}"/>`
    + `<ellipse cx="31" cy="17.5" rx="7" ry="4.5" fill="#C8372D"/><path d="M41 33 L60 37 L41 40Z" fill="${c.nose}" stroke="#9C7426" stroke-width="1" stroke-linejoin="round"/>`;
  // eyes and mouth by expression; the crane's face sits a little left, its beak does the talking
  const ex = c.id === 'mei' ? [-6, 4] : [-8, 8], ey = c.id === 'mei' ? 31 : 34, cx = c.id === 'mei' ? 31 : 32, eyeC = c.id === 'bao' ? '#FFF6EA' : ink;
  const eye = (dx, kind) => { const x = cx + dx;
    if (kind === 'shut') return `<path d="M${x - 3} ${ey + 1} q3 -4 6 0" stroke="${eyeC}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`;
    if (kind === 'down') return `<path d="M${x - 3} ${ey} q3 3 6 0" stroke="${eyeC}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`;
    if (kind === 'up') return `<circle cx="${x + 1}" cy="${ey - 1.5}" r="2.6" fill="${eyeC}"/>`;
    return `<circle cx="${x}" cy="${ey}" r="2.8" fill="${eyeC}"/><circle cx="${x + 1}" cy="${ey - 1}" r=".9" fill="${c.id === 'bao' ? ink : '#fff'}"/>`; };
  const ek = { idle:'dot', think:'up', happy:'shut', won:'shut', lost:'down' }[expr] || 'dot';
  const my = c.id === 'mei' ? 44 : c.id === 'kai' ? 47 : 46;
  const nose = c.id === 'mei' ? '' : `<ellipse cx="32" cy="${my - 5}" rx="3.2" ry="2.3" fill="${c.nose}"/>`;
  const mouth = c.id === 'mei' ? (expr === 'lost' ? `<path d="M41 39 q4 1 8 0" stroke="#9C7426" stroke-width="1.2" fill="none"/>` : expr === 'happy' || expr === 'won' ? `<path d="M41 39 L58 44 L41 42Z" fill="#B8862F"/>` : '')
    : expr === 'happy' || expr === 'won' ? `<path d="M27 ${my - 1} q5 6 10 0Z" fill="#7A2A22"/>`
    : expr === 'lost' ? `<path d="M28 ${my + 1} q4 -3 8 0" stroke="${ink}" stroke-width="1.8" fill="none" stroke-linecap="round"/>`
    : expr === 'think' ? `<path d="M29 ${my} h6" stroke="${ink}" stroke-width="1.8" stroke-linecap="round"/>`
    : `<path d="M28 ${my - 1} q4 3 8 0" stroke="${ink}" stroke-width="1.8" fill="none" stroke-linecap="round"/>`;
  const extra = expr === 'won' ? `<path d="M54 10 l1.6 3.6 3.9.4-2.9 2.6.8 3.8-3.4-2-3.4 2 .8-3.8-2.9-2.6 3.9-.4z" fill="#FFD866"/><path d="M9 46 l1 2.2 2.4.3-1.8 1.6.5 2.4-2.1-1.2-2.1 1.2.5-2.4-1.8-1.6 2.4-.3z" fill="#FFD866"/>`
    : expr === 'think' ? `<circle cx="51" cy="14" r="2" fill="#FFF3DA"/><circle cx="56" cy="10" r="2.6" fill="#FFF3DA"/>`
    : expr === 'lost' ? `<path d="M48 22 q2 4 0 6 q-2 -2 0 -6z" fill="#9FD3F0"/>` : '';
  return CFACE[k] = `<svg class="face f-${expr}" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="32" fill="${bg}"/>${head}${eye(ex[0], ek)}${eye(ex[1], ek)}${nose}${mouth}${extra}</svg>`;
}
/* your own badge: the red seal with 你 ("you") */
const YOU_SVG = `<svg class="face" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="32" fill="#A8281E"/><text x="32" y="43" font-size="30" text-anchor="middle" fill="#FFF3DA" font-family="TWbrush,serif">你</text></svg>`;
function charOf(seat){
  if (!seat) return { name:'You', short:'You', color:SEAT[0].lac, line:'', svg: () => YOU_SVG };
  const c = CHARS[seat]; return { name:c.name, short:c.short, color:SEAT[seat].lac, line:c.line, svg: (expr = 'idle') => charFaceSVG(seat, expr) };
}
/* a portrait for a seat in the 2D layer; at a table with friends a real person gets their colour and initial instead */
function faceHTML(seat, expr = 'idle', cls = ''){
  const real = S && S.mode === 'net' && seat > 0 && S.players[seat] && !CHARS.some(c => c && c.short === S.players[seat].name);
  const svg = real ? `<svg class="face" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="32" fill="${SEAT[seat].lac}"/><text x="32" y="42" font-size="28" text-anchor="middle" fill="#FFF3DA" font-family="TWdisplay,serif">${(S.players[seat].name || '?')[0].toUpperCase()}</text></svg>` : charOf(seat).svg(expr);
  return `<span class="pf ${cls}">${svg}</span>`;
}
window.TW_chars = { charOf, CHARS };
const STYLES = [
  { id:'quick',   name:'Easy',     line:'Takes lots of tiles and throws carelessly' },
  { id:'careful', name:'Careful',  line:'Keeps back the tiles you need' },
  { id:'flush',   name:'Tough',    line:'Goes for big hands and plays safe' },
  { id:'mixed',   name:'Mixed',    line:'One of each' }
];

/* ranks */
const RANKS = [
  { name:'Beginner', seal:'初', xp:0 }, { name:'Learner', seal:'徒', xp:150 }, { name:'Tile Reader', seal:'聽', xp:500 },
  { name:'Regular', seal:'客', xp:1200 }, { name:'Sharp Player', seal:'師', xp:2500 }, { name:'Old Hand', seal:'聖', xp:5000 }
];
function rankInfo(xp = profile.xp){
  let i = 0; while (i + 1 < RANKS.length && xp >= RANKS[i + 1].xp) i++;
  const r = RANKS[i], n = RANKS[i + 1];
  return { i, name:r.name, seal:r.seal, next:n ? n.name : null, into: xp - r.xp, need: n ? n.xp - r.xp : 1, frac: n ? (xp - r.xp) / (n.xp - r.xp) : 1 };
}

/* six tables. felt, rail, tile backs and the lamp change; ivory and inks never do */
const THEMES = [
  { id:'jade',   name:'Jade Night',       need:0,  felt:0x1D4636, sheen:0x5a9a78, wood:'dark',  rail:0xffffff, back:0x2C6B4F, lamp:0xFFE2B8, room:0x0b0a08, ground:0x2c4a3a, css:'#1D4636' },
  { id:'red',    name:'Red Lacquer',      need:3,  felt:0x4C1310, sheen:0xb06452, wood:'dark',  rail:0x4a3a36, back:0xA02A1C, lamp:0xFFDCAE, room:0x0c0807, ground:0x4a2a22, css:'#4C1310' },
  { id:'indigo', name:'Indigo Porcelain', need:7,  felt:0x1A2C58, sheen:0x6a88c8, wood:'light', rail:0xf2ece0, back:0x234E9C, lamp:0xF6EEDC, room:0x08090c, ground:0x2a3550, css:'#1A2C58' },
  { id:'plum',   name:'Plum Blossom',     need:12, felt:0x4B1D3B, sheen:0xb47c9e, wood:'dark',  rail:0xd8a0a0, back:0x93385E, lamp:0xFFE0C6, room:0x0b080a, ground:0x45283a, css:'#4B1D3B' },
  { id:'gold',   name:'Golden Hour',      need:18, felt:0x6C4E14, sheen:0xd4b060, wood:'light', rail:0xe8c890, back:0xB8791A, lamp:0xFFCB82, room:0x0c0a06, ground:0x5a4520, css:'#7C5A16' },
  { id:'ink',    name:'Midnight Ink',     need:25, felt:0x14171F, sheen:0x566278, wood:'dark',  rail:0x5a5a62, back:0x1A1C22, lamp:0xF2EAD8, room:0x060607, ground:0x22252c, css:'#14171F' }
];
const themeOf = id => THEMES.find(t => t.id === id) || THEMES[0];
const themeOpen = t => profile.themePts >= t.need;
if (!themeOpen(themeOf(profile.theme))) profile.theme = 'jade';

/* the collection: every scoring pattern in the game */
const COLLECTION = [
  { id:'win',    name:'Winning hand',     fan:1,  re:/^Mahjong$/,            ex:[0,1,2,null,13,13,13,null,27,27], hint:'Four sets and a pair. Every win starts at 10 points.' },
  { id:'self',   name:'Own draw',         fan:1,  re:/^Self-drawn$/,         ex:[20,21,null,19],                  hint:'Draw the winning tile from the wall yourself.' },
  { id:'conc',   name:'Hidden hand',      fan:1,  re:/^Concealed hand$/,     ex:[3,4,5,null,15,15,15],            hint:'Make all your sets from tiles you drew. Only the winning tile may be a thrown one.' },
  { id:'chows',  name:'All Chows',        fan:1,  re:/^All Chows$/,          ex:[0,1,2,null,12,13,14,null,22,23,24], hint:'Every set is a run, plus a pair.' },
  { id:'pungs',  name:'All Pungs',        fan:3,  re:/^All Pungs$/,          ex:[4,4,4,null,16,16,16,null,28,28,28], hint:'Four Pungs and a pair. No runs.' },
  { id:'red',    name:'Red Dragons',      fan:1,  re:/^Red Dragon pung/,     ex:[31,31,31],                       hint:'A Pung of Red Dragons.' },
  { id:'green',  name:'Green Dragons',    fan:1,  re:/^Green Dragon pung/,   ex:[32,32,32],                       hint:'A Pung of Green Dragons.' },
  { id:'white',  name:'White Dragons',    fan:1,  re:/^White Dragon pung/,   ex:[33,33,33],                       hint:'A Pung of White Dragons.' },
  { id:'seat',   name:'Seat wind',        fan:1,  re:/^Seat wind pung/,      ex:[28,28,28],                       hint:'A Pung of your seat wind, shown on your name plate.' },
  { id:'round',  name:'Round wind',       fan:1,  re:/^Round wind pung/,     ex:[27,27,27],                       hint:'A Pung of the round wind, shown in the middle of the table.' },
  { id:'kong',   name:'Kong',             fan:1,  re:/Kongs?$/,              ex:[7,7,7,7],                        hint:'Four of the same tile. Each Kong counts.' },
  { id:'flower', name:'Own flower',       fan:1,  re:/^Own flower/,          ex:[34],                             hint:'A flower whose number matches your seat.' },
  { id:'season', name:'Own season',       fan:1,  re:/^Own season/,          ex:[38],                             hint:'A season whose number matches your seat.' },
  { id:'half',   name:'Half Flush',       fan:3,  re:/^Half Flush$/,         ex:[9,10,11,null,14,14,14,null,29,29], hint:'One suit, plus Winds or Dragons.' },
  { id:'full',   name:'Full Flush',       fan:6,  re:/^Full Flush$/,         ex:[18,19,20,null,22,22,22,null,25,25], hint:'Every tile from one suit, and nothing else.' },
  { id:'seven',  name:'Seven Pairs',      fan:4,  re:/^Seven Pairs$/,        ex:[1,1,null,9,9,null,20,20,null,33,33], hint:'Seven different pairs instead of sets.' },
  { id:'honors', name:'Only Winds and Dragons', fan:10, re:/^All Honors$/,   ex:[27,27,27,null,31,31,31,null,32,32], hint:'No number tiles at all.' },
  { id:'last',   name:'Last tile',        fan:1,  re:/^Last tile of the wall$/, ex:[26],                          hint:'Win with the very last tile of the wall.' },
  { id:'kongwin',name:'Win after a Kong', fan:1,  re:/^Win on a Kong replacement$/, ex:[5,5,5,5,null,17],         hint:'Win with the extra tile you draw after a Kong.' }
];
const stampCount = () => COLLECTION.filter(c => profile.stamps[c.id]).length;

/* quests: three a day, small, each moves you one step toward the next table */
const QUESTS = [
  { id:'win',    text:'Win a hand',                        test:e => e.kind === 'win' },
  { id:'self',   text:'Win on your own draw',              test:e => e.kind === 'win' && e.self },
  { id:'conc',   text:'Win without taking thrown tiles for your sets', test:e => e.kind === 'win' && e.concealed },
  { id:'dragon', text:'Win with three Dragons of a kind',        test:e => e.kind === 'win' && e.names.some(n => /Dragon pung/.test(n)) },
  { id:'fan3',   text:'Win a hand worth 40 points or more',   test:e => e.kind === 'win' && e.fan >= 3 },
  { id:'ron',    text:'Win with a tile someone threw away',     test:e => e.kind === 'win' && !e.self },
  { id:'pung',   text:'Take a thrown tile for a Pung',                     test:e => e.kind === 'claim' && e.type === 'pung' },
  { id:'chow',   text:'Take a thrown tile for a Chow',                     test:e => e.kind === 'claim' && e.type === 'chow' },
  { id:'kong',   text:'Make a Kong',                       test:e => e.kind === 'kong' },
  { id:'ready',  text:'Get one tile from winning',         test:e => e.kind === 'ready' },
  { id:'three',  text:'Play three hands',                  test:e => e.kind === 'hand' && e.count >= 3 },
  { id:'daily',  text:'Play the Daily Hand',               test:e => e.kind === 'daily' },
  { id:'top2',   text:'Finish a game first or second',     test:e => e.kind === 'match' && e.place <= 2 },
  { id:'safe',   text:'Finish a hand without losing points', test:e => e.kind === 'hand' && e.paid === 0 }
];
function todaysQuests(){
  const k = dayKey();
  if (!profile.quests || profile.quests.day !== k) profile.quests = { day:k, done:{}, hands:0 };
  let seed = hashStr('q' + k); const pool = QUESTS.slice(), out = [];
  while (out.length < 3){ seed = Math.imul(seed ^ (seed >>> 15), 2246822507) >>> 0; out.push(pool.splice(seed % pool.length, 1)[0]); }
  return out;
}
/* returns the lines worth telling the player about */
function questEvent(ev){
  if (autotest) return [];
  const news = [], before = THEMES.filter(themeOpen).length;
  for (const q of todaysQuests()){
    if (profile.quests.done[q.id] || !q.test(ev)) continue;
    profile.quests.done[q.id] = true; profile.themePts++;
    news.push('Quest complete: ' + q.text.replace(/^./, c => c.toLowerCase()) + '.');
  }
  if (typeof weekEvent === 'function') news.push(...weekEvent(ev));
  const open = THEMES.filter(themeOpen);
  if (open.length > before) news.push('New table open: ' + open[open.length - 1].name + '. Choose it in Collection > Tables.');
  return news;
}
function stampWin(names){
  const news = [], today = dayKey();
  for (const c of COLLECTION){
    if (profile.stamps[c.id] || !names.some(n => c.re.test(n))) continue;
    profile.stamps[c.id] = today; news.push('New stamp in your Collection: ' + c.name + '.');
  }
  return news;
}
function nextTheme(){ return THEMES.find(t => !themeOpen(t)) || null; }

/* a small seeded generator: the daily deal is the same for everyone, and a saved hand replays exactly */
function rnd(){
  if (!S || S.rs == null) return Math.random();
  let t = (S.rs = (S.rs + 0x6D2B79F5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/* one-sentence explanations */
function explainTile(t){
  if (t >= 34) return `${tName(t)}: a bonus tile. It doubles your points if you sit at ${WIND_NAME[(t - 34) % 4]}.`;
  if (t >= 31) return `${tName(t)}. A Pung of Dragons doubles your points.`;
  if (t >= 27) return `${tName(t)}. A Pung of it doubles your points if it's your seat wind or the round wind.`;
  const n = numOf(t), a = Math.max(1, Math.min(7, n - 1));
  return `${tName(t)}. It fits in a run like ${a}-${a + 1}-${a + 2}.`;
}
const hiddenLine = n => n ? `${n} more ${n === 1 ? 'copy is' : 'copies are'} still hidden.` : 'All 4 copies are already showing.';
/* the scorer counts faan; a player reads "the win is 10 points, and each bonus doubles it" (dblText is in flow.js) */
const worthText = c => c.id === 'win' ? '10 points' : c.fan >= 7 ? 'Top score' : dblText(c.fan);
