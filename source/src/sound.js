/* A single recorded piano part streams through the browser's audio decoder.
   Music and table sounds have independent controls and share the ad pause. */
let actx = null, noiseBuf = null, armed = false, sfxBus = null, musBus = null, duckBus = null;
let track = null, tension = 0, lastPress = -1;
const wantsMusic = () => settings.musicOn !== false && settings.music > 0;
const wantsEffects = () => settings.sfxOn !== false && settings.sfx > 0;
function arm(event){
  // A first tap on the mute button should never start the music.
  if (armed || event?.target?.closest?.('[data-aud]')) return;
  armed = true;
  setVolumes();
}
// Touch browsers may block playback until the finger lifts.
document.addEventListener('click', arm, { once:true, capture:true });
document.addEventListener('keydown', arm, { once:true });
function audio(){
  if (actx) return actx;
  actx = new (window.AudioContext || window.webkitAudioContext)();
  sfxBus = actx.createGain(); sfxBus.connect(actx.destination);
  sfxBus.gain.value = wantsEffects() ? settings.sfx : 0;
  musBus = actx.createGain(); duckBus = actx.createGain();
  musBus.gain.value = 0;
  musBus.connect(duckBus).connect(actx.destination);
  return actx;
}
function setTension(v){
  tension = v;
  if (musBus) musBus.gain.setTargetAtTime(wantsMusic() ? settings.music * (v ? .44 : .72) : 0, actx.currentTime, .24);
}
function setVolumes(){
  if (!armed || autotest) return;
  try {
    const held = audioHeld(), play = !held && wantsMusic();
    if (!play && track && !track.paused) track.pause();
    if (held || (!play && !wantsEffects())){
      if (actx) actx.suspend().catch(() => {});
      return;
    }
    const ac = audio();
    if (ac.state !== 'running') ac.resume().catch(() => {});
    sfxBus.gain.setTargetAtTime(wantsEffects() ? settings.sfx : 0, ac.currentTime, .025);
    setTension(tension);
    if (!play) return;
    if (!track){
      // Inert data after the game scripts. Only touch it on an audible gesture.
      // An audio element streams the MP3 rather than holding minutes of PCM.
      if (document.readyState === 'loading') return; // The track may still be arriving.
      const data = document.getElementById('tw-track');
      if (!data) return;
      const song = new Audio();
      song.loop = true;
      ac.createMediaElementSource(song).connect(musBus);
      song.src = 'data:audio/mpeg;base64,' + data.textContent;
      track = song;
      data.remove();
    }
    if (track.paused) track.play().catch(() => {});
  } catch(e){} // Audio is optional on locked-down school devices.
}
document.addEventListener('DOMContentLoaded', setVolumes, { once:true });
document.addEventListener('visibilitychange', setVolumes);
function haptic(p){ if (settings.haptics && !autotest && armed && navigator.vibrate){ try { navigator.vibrate(p); } catch(e){} } }
const jit = (v, p) => v * (1 + (Math.random() * 2 - 1) * p);
/* the page is hidden, or the Coolmath build is in an ad break: no sound, and nothing may wake the audio up */
function audioHeld(){ let ad = false; try { ad = !!CMG.inAd; } catch(e){} return document.hidden || ad; }
/* dip the music under a fanfare, then bring it back gently */
function duck(sec, to = .3){
  if (!actx || !duckBus) return;
  try { const t = actx.currentTime; duckBus.gain.cancelScheduledValues(t); duckBus.gain.setTargetAtTime(to, t, .06); duckBus.gain.setTargetAtTime(1, t + sec, .7); } catch(e){}
}

// Make each short ceramic impact once. On a deal each landing only needs
// a source and gain, with small differences in pitch and force.
const impacts = new Map();
function impact(ac, freq, thump, thumpVol, decay, q){
  const key = [freq, thump, thumpVol, decay, q].join('/');
  if (impacts.has(key)) return impacts.get(key);
  const rate = 32000, length = Math.ceil(rate * Math.max(decay * 1.2, thump ? .09 : 0));
  const buffer = ac.createBuffer(1, length, rate), data = buffer.getChannelData(0);
  const modes = [[1, 1, 1], [1.594, .62, .7], [2.136, .42, .5], [2.873, .3, .36], [3.712, .16, .25]];
  for (const [ratio, amp, fall] of modes){
    const w = 2 * Math.PI * freq * .62 * ratio / rate;
    const end = Math.floor(Math.max(.012, decay * (.9 + q * .1) * fall) * rate);
    const fade = Math.exp(-6 / end);
    let a = amp * .34;
    for (let i = 0; i < end; i++, a *= fade) data[i] += Math.sin(w * i) * a * Math.min(1, i / 30);
  }
  let wood = 0, phase = 0;
  for (let i = 0; i < length; i++){
    const t = i / rate;
    if (t < .005) data[i] += (Math.random() * 2 - 1) * .11 * (1 - t / .005) ** 2;
    if (!thump) continue;
    phase += 2 * Math.PI * thump * (1.33 - .43 * Math.min(1, t / .05)) / rate;
    wood += (Math.random() * 2 - 1 - wood) * .095;
    data[i] += thumpVol * (Math.sin(phase) * .8 + wood * .6) * Math.exp(-75 * t);
  }
  impacts.set(key, buffer);
  return buffer;
}

// Short feedback cues are on the effects bus, independent of the recording.
const NOTE = n => { const m = /^([A-G])(#|b)?(\d)$/.exec(n); const st = { C:0, D:2, E:4, F:5, G:7, A:9, B:11 }[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0); return 440 * Math.pow(2, (st + (+m[3] + 1) * 12 - 69) / 12); };
function pluck(ac, bus, f, t, dur, vel){
  const g = ac.createGain(); g.connect(bus);
  const o = ac.createOscillator(), o2 = ac.createOscillator(), lp = ac.createBiquadFilter(), g2 = ac.createGain();
  o.type = 'triangle'; o.frequency.value = f; o2.type = 'sine'; o2.frequency.value = f * 2.002; g2.gain.value = .22;
  lp.type = 'lowpass'; lp.Q.value = .4; lp.frequency.setValueAtTime(Math.min(6000, f * 5), t); lp.frequency.exponentialRampToValueAtTime(Math.max(300, f * 1.4), t + .6);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + .005); g.gain.exponentialRampToValueAtTime(vel * .35, t + .25); g.gain.exponentialRampToValueAtTime(.0003, t + Math.max(1.4, dur + 1.1));
  o.connect(lp); o2.connect(g2).connect(lp); lp.connect(g);
  const end = t + Math.max(1.5, dur + 1.2); o.start(t); o2.start(t); o.stop(end); o2.stop(end);
}

/* every sound effect. kind names the moment; v scales it (an opponent's call plays at about half) */
function snd(kind, v = 1){
  if (window.TW_sndLog) window.TW_sndLog.push(kind + (v !== 1 ? '@' + v : '')); // test hook: which cue, in order
  if (autotest || !armed || !wantsEffects() || audioHeld()) return;
  try {
    const ac = audio(); if (ac.state === 'suspended') ac.resume();
    const now = ac.currentTime;
    // one click per button press: a press sound already played makes the handler's own click redundant
    if (kind === 'press') lastPress = now; else if (kind === 'pick' && now - lastPress < .15) return;
    const clack = (at, freq, vol, thump, thumpVol, decay = .04, q = 2.2) => {
      const source = ac.createBufferSource(), gain = ac.createGain();
      source.buffer = impact(ac, freq, thump, thumpVol, decay, q);
      source.playbackRate.value = jit(1, .05);
      gain.gain.value = jit(vol, .1) * v;
      source.connect(gain).connect(sfxBus);
      source.start(now + at);
    };
    const slide = (at, dur, vol) => { // a tile drawn across wood
      if (!noiseBuf){
        noiseBuf = ac.createBuffer(1, Math.ceil(ac.sampleRate * .3), ac.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      const t0 = now + at, s = ac.createBufferSource(); s.buffer = noiseBuf; s.playbackRate.value = jit(.7, .1);
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = .8; bp.frequency.setValueAtTime(jit(900, .1), t0); bp.frequency.linearRampToValueAtTime(jit(1700, .1), t0 + dur);
      const g = ac.createGain(); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + dur * .3); g.gain.linearRampToValueAtTime(0, t0 + dur);
      s.connect(bp).connect(g).connect(sfxBus); s.start(t0); s.stop(t0 + dur + .02);
    };
    const bowl = (f, at, dur, vol) => { // a struck bowl: a sine and a quiet inharmonic partial
      for (const [m, v] of [[1, 1], [2.71, .28], [5.2, .1]]){
        const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.value = jit(f, .004) * m;
        g.gain.setValueAtTime(0, now + at); g.gain.linearRampToValueAtTime(vol * v, now + at + .008); g.gain.exponentialRampToValueAtTime(.0004, now + at + dur / m);
        o.connect(g).connect(sfxBus); o.start(now + at); o.stop(now + at + dur / m + .05);
      }
    };
    const harp = (n, at, vol, dur = .5) => pluck(ac, sfxBus, typeof n === 'string' ? NOTE(n) : n, now + at, dur, vol * v);
    const bell = (n, at, dur, vol) => bowl(typeof n === 'string' ? NOTE(n) : n, at, dur, vol * v);
    if (kind === 'pick') clack(0, 3900, .2, 0, 0, .028, 3);
    else if (kind === 'press'){ clack(0, 1700, .16, 240, .4, .03, 1.6); }
    // Quiet bells distinguish your turn from a claim.
    else if (kind === 'turn'){ bell('E5', .1, .55, .026); }                 // your turn
    else if (kind === 'offer'){ bell('D5', 0, .6, .05); bell('A5', .09, .9, .05); }                   // you can take this tile
    else if (kind === 'canwin'){ ['A5', 'C#6', 'E6', 'A6'].forEach((n, i) => harp(n, i * .05, .07, .3)); bell('A4', 0, 1.2, .05); }
    else if (kind === 'st-chow'){ ['D5', 'E5', 'F#5'].forEach((n, i) => harp(n, i * .065, .1, .25)); } // a run: three notes climbing
    else if (kind === 'st-pung'){ [0, .07, .14].forEach(at => harp('A4', at, .1, .22)); bell('A3', 0, .5, .035); } // three of a kind: one note three times
    else if (kind === 'st-kong'){ ['G4', 'G4', 'G4', 'G5'].forEach((n, i) => harp(n, i * .07, .1, .25)); bell('G3', 0, .7, .045); }
    else if (kind === 'shimmer'){ ['D6', 'E6', 'F#6', 'A6', 'B6', 'D7'].forEach((n, i) => harp(n, i * .035, .04, .25)); bell('D6', .12, 1.1, .03); } // 1 tile from winning
    else if (kind === 'otherwin'){ harp('G4', 0, .07, .5); harp('D5', .2, .07, .7); bell('G4', 0, 1, .025); } // someone else won: a calm open fifth, not a sad one
    else if (kind === 'drawgame'){ bell('A4', 0, .9, .045); bell('A4', .3, .9, .03); bell('E5', .3, 1, .018); }
    else if (kind === 'stamp'){ clack(0, 1800, .5, 110, 1.4, .05); bell('C5', .02, .8, .05); }         // a seal pressed onto paper
    else if (kind === 'pop'){ clack(0, 4200, .12, 0, 0, .02, 4); bell('E6', 0, .35, .03); }            // a reward card
    // Tile Challenge: each opponent has a short phrase in the same key.
    else if (kind === 'challenge-bao'){
      harp('D4', 0, .09); harp('A4', .14, .08); bell('D5', .28, .72, .055);
    } else if (kind === 'challenge-kai'){
      harp('A4', 0, .085); harp('A4', .075, .065);
      harp('F#5', .16, .085); harp('A5', .32, .095);
    } else if (kind === 'challenge-mei'){
      bell('B5', 0, .42, .04); bell('A5', .12, .42, .035);
      harp('F#5', .24, .065); bell('D6', .4, .8, .045);
    } else if (kind === 'challenge-all'){
      // Bao's opening fifth, Kai's quick double note, then Mei's bell over a D chord.
      duck(1.1, .45);
      ['D4', 'A4', 'D5', 'D5', 'F#5', 'A5'].forEach((n, i) => harp(n, i * .09, .085, .32));
      ['D4', 'F#5', 'A5'].forEach(n => harp(n, .66, .065, .7));
      bell('D6', .66, 1.1, .05);
    }
    else if (kind === 'final'){ ['G4', 'B4', 'D5', 'G5'].forEach((n, i) => harp(n, i * .09, .09, .5)); bell('G3', 0, 1.4, .04); }
    else if (kind === 'final1' || kind === 'win' || kind === 'bigwin'){
      // Leave room for the piano and the sound of the last tile.
      const big = kind !== 'win';
      duck(big ? 1.8 : 1.2, .5);
      harp('G4', 0, .07); harp('D5', .14, .065); bell('G5', .34, 1.3, .045);
      if (big){ harp('B5', .54, .06); bell('D6', .73, 1.8, .035); }
    }
    else if (kind === 'draw'){ slide(0, .09, .1); clack(.085, 3500, .26, 210, .5, .03); }
    else if (kind === 'place') clack(0, 3000, .5, 180, .9);
    else if (kind === 'chow'){ clack(0, 3200, .42, 190, .6); clack(.07, 3600, .34, 0, 0); }
    else if (kind === 'pung' || kind === 'claim' || kind === 'call'){ clack(0, 2500, .6, 150, 1.1, .05); clack(.085, 2900, .52, 165, 1, .05); }
    else if (kind === 'kong'){ clack(0, 2400, .6, 140, 1.2, .05); clack(.08, 2700, .55, 150, 1.1, .05); clack(.16, 3000, .5, 120, 1.3, .06); }
    else if (kind === 'deal') clack(0, 3500, .18, 200, .45, .03);
    else if (kind === 'nope') clack(0, 2500, .16, 140, .8, .03);
    else if (kind === 'chance') bowl(jit(392, .01), 0, .9, .09);
    else if (kind === 'ready'){ bowl(587.3, 0, 1.6, .1); bowl(880, .16, 1.4, .06); }
    else if (kind === 'tick') clack(0, 4200, .12, 0, 0, .02, 4);
    else if (kind === 'lose') snd('otherwin', v);
  } catch(e){}
}
