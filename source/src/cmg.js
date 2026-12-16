
/* =========================================================
   COOLMATH GAMES. Only in the Coolmath build (TW_CMG=1 python3 build.py). The site's hooks, each one guarded:
   when the site's functions are missing (any other page, a test) every call here does nothing.
   - cmgGameEvent('start') once the game is up; ('start', n) when match or lesson n begins; ('replay', n) when a match is played again
   - cmgAdBreak() between hands and on the way back to the title, waited for before the next deal
   - the document events adBreakStart / adBreakComplete pause and mute the game, then bring it back
   ========================================================= */
const CMG = (() => {
  const find = name => {
    try { if (typeof window[name] === 'function') return window[name].bind(window); } catch(e){}
    try { if (window.parent !== window && typeof window.parent[name] === 'function') return window.parent[name].bind(window.parent); } catch(e){} // another origin: not reachable, so nothing
    return null;
  };
  const call = (name, ...a) => { const f = find(name); if (!f) return false; try { f(...a); } catch(e){ return false; } return true; };
  const docs = [document]; try { if (window.parent !== window && window.parent.document) docs.push(window.parent.document); } catch(e){}
  let inAd = false, waiting = null;
  function hold(on){
    inAd = on;
    try { if (actx){ if (on) actx.suspend(); else if (armed && !document.hidden) actx.resume(); } } catch(e){}
    if (!on && waiting){ const f = waiting; waiting = null; f(); }
  }
  for (const d of docs){ d.addEventListener('adBreakStart', () => hold(true)); d.addEventListener('adBreakComplete', () => hold(false)); }
  function adBreak(){
    return new Promise(res => {
      if (autotest || !find('cmgAdBreak')){ res(); return; }
      let t1 = 0, t2 = 0;
      const done = () => { clearTimeout(t1); clearTimeout(t2); if (waiting === done) waiting = null; res(); };
      waiting = done;
      t1 = setTimeout(() => { if (!inAd) done(); }, 2500); // the site chose not to show one: carry on
      t2 = setTimeout(() => { if (inAd) hold(false); done(); }, 120000); // never wait for ever
      if (!call('cmgAdBreak')) done();
    });
  }
  return { event: (...a) => call('cmgGameEvent', ...a), adBreak, get inAd(){ return inAd; } };
})();
{
  let matchNo = 0, lastMode = null;
  const startGame0 = startGame, playOrResume0 = playOrResume, goHome0 = goHome, deal0 = V.deal, startLesson0 = startLesson;
  startLesson = function(){ if (!autotest){ CMG.event('start', ++matchNo); lastMode = 'lesson'; } return startLesson0.apply(this, arguments); }; // a new player's first level
  // the same kind of match started again from the result slip of the one before is that match played again
  startGame = function(mode = 'play'){
    if (!autotest){ if (S && S.turn === -1 && matchNo && mode === lastMode) CMG.event('replay', matchNo); else CMG.event('start', ++matchNo); lastMode = mode; }
    return startGame0.apply(this, arguments);
  };
  playOrResume = function(){ if (!autotest && peekResume()){ CMG.event('start', ++matchNo); lastMode = 'play'; } return playOrResume0.apply(this, arguments); };
  goHome = function(){ const r = goHome0.apply(this, arguments); if (matchNo) CMG.adBreak(); return r; };
  V.deal = async function(){ if (S && S.handNo > 0 && S.mode !== 'tut' && S.mode !== 'lesson') await CMG.adBreak(); return deal0.apply(this, arguments); };
}
