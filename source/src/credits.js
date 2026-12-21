
/* =========================================================
   CREDITS: a button at the end of Settings opens them in the same panel. Names and licences only:
   no addresses, links or emails (the Coolmath build must not carry any).
   ========================================================= */
{
  const credits = () => `
    <div class="credits">
      <p class="blead">Tilewind was made by Mithul Sathish.</p>
      <h3>Made with</h3>
      <p><b>three.js</b> draws the 3D table. MIT License.</p>
      ${window.Peer ? '<p><b>PeerJS</b> connects you to friends at the same table. MIT License.</p>' : ''}
      <h3>Fonts</h3>
      <p><b>Fraunces</b>, <b>Cormorant Garamond</b>, <b>Lato</b> and <b>Yuji Boku</b>. Each is shared under the SIL Open Font License 1.1.</p>
      <h3>Sound</h3>
      <p>Kimiko Ishizaka plays Variation 1 from J. S. Bach’s <i>Goldberg Variations</i>. The 2012 Open Goldberg recording is in the public domain (CC0).</p>
      <div class="sbtns" style="margin-top:18px"><button class="tbtn" data-credback>Back to Settings</button></div>
    </div>`;
  const drawTab0 = drawTab;
  drawTab = function(){
    drawTab0.apply(this, arguments);
    const el = $('#bbody'); if (!el || bookTab !== 'settings') return;
    el.insertAdjacentHTML('beforeend', `<div class="sbtns" style="margin-top:18px;justify-content:flex-start"><button class="tbtn" data-credits>Credits</button></div>`);
    el.querySelector('[data-credits]').onclick = () => {
      snd('pick'); const h = el.closest('.book') && el.closest('.book').querySelector('.phead h2');
      el.innerHTML = credits(); el.scrollTop = 0; if (h) h.textContent = 'Credits';
      const back = el.querySelector('[data-credback]');
      back.onclick = () => { snd('pick'); if (h) h.textContent = 'Settings'; drawTab(); };
      back.focus({ preventScroll: true });
    };
  };
}
