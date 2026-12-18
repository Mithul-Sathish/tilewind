
/* =========================================================
   COOLMATH GAMES. Only in the Coolmath build (TW_CMG=1 python3 build.py). The site's hooks, each one guarded:
   when the site's functions are missing (any other page, a test) every call here does nothing.
   - cmgGameEvent('start') once the game is up; ('start', n) when real match n begins; ('replay', n) when a match is played again
   - cmgAdBreak() between real hands and on the way back from a match, waited for before the next deal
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
  let matchNo = 0;
  const isMatch = mode => ['play', 'daily', 'weekly'].includes(mode);
  const newMatch0 = newMatch, goHome0 = goHome, deal0 = V.deal;
  // Count the actual match, including a resume, after the player chooses how much help to get.
  newMatch = function(opts = {}){
    const previous = S;
    newMatch0.apply(this, arguments);
    if (autotest || !isMatch(S.mode)) return;
    if (matchNo && previous && previous.turn === -1 && previous.mode === S.mode) CMG.event('replay', matchNo);
    else CMG.event('start', ++matchNo);
  };
  goHome = function(){
    const leavingMatch = S && isMatch(S.mode);
    const result = goHome0.apply(this, arguments);
    if (leavingMatch) CMG.adBreak();
    return result;
  };
  V.deal = async function(){
    if (S && isMatch(S.mode) && S.handNo > 0){
      const match = S;
      await CMG.adBreak();
      if (S !== match) throw ABORT;
    }
    return deal0.apply(this, arguments);
  };
}
