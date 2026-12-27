/* =========================================================
   THE TABLE, IN 3D. Game state never lives here: sync() reads S and
   moves objects toward where the rules say they are, on springs.
   Main scene: the table, wall, discards, opponents, melds.
   Hand scene: your tiles on a wooden rack, drawn over the bottom strip.
   ========================================================= */
const V = (() => {
const T3 = window.THREE;
const TW = 1, TL = 1.33, TH = 0.7, DEG = Math.PI / 180;
let renderer = null, canvas = null, W = 1, H = 1, handH = 0, stripH = 0, rows = 1, ok = false, mode = 'none';
let slowUntil = 0, tier = 1, qHold = 0, qF = [], qAt60 = false, tableScale = 1, roomOn = true, fps30 = false, softGL = false, pxCap = 2, theme = null, weakGpu = false, shadowDirty = 2, driftOnly = false, lastDraw = 0;
const par = { x: 0, z: 0, tx: 0, tz: 0 };
let cos = { back: null, lamp: null, tint: 0xffffff, light: false }, settle = 0, settleV = 0, flick = 0;
let running = false, lastT = 0, needFrame = false;
let booting = true, hurryUntil = 0, expo = 1, expoT = 1, expoK = 1.6, dip = 0, dipT = 0, dipCb = null, rackY = 0, camInit = false, flipF = -1, flipWind = null;
const discT = new T3.Vector3(); let discSet = false;
const prof = { on: false, label: '', sync: false, frames: [] };
const scene = new T3.Scene(), hscene = new T3.Scene();
const cam = new T3.PerspectiveCamera(28, 1, 1, 600), hcam = new T3.PerspectiveCamera(22, 1, .5, 400);
const tmpV = new T3.Vector3(), tmpV2 = new T3.Vector3(), tmpQ = new T3.Quaternion(), tmpQ2 = new T3.Quaternion(), tmpE = new T3.Euler(0, 0, 0, 'YXZ');
const rand = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const STILL_ORDER = [...Array(144).keys()].sort((a, b) => rand(a + 7) - rand(b + 7));

/* ---------- geometry ---------- */
function roundedBox(w, h, d, seg, r){
  seg = seg * 2 + 1; r = Math.min(w / 2, h / 2, d / 2, r);
  const g = new T3.BoxGeometry(1, 1, 1, seg, seg, seg); // indexed: each vertex is moved once, and drawn for every triangle that shares it
  const pos = g.attributes.position.array, nor = g.attributes.normal.array, uv = g.attributes.uv.array;
  const box = new T3.Vector3(w, h, d).divideScalar(2).subScalar(r);
  const p = new T3.Vector3(), n = new T3.Vector3(), half = .5 / seg;
  for (let i = 0, j = 0; i < pos.length; i += 3, j += 2){
    p.fromArray(pos, i); n.copy(p);
    n.x -= Math.sign(n.x) * half; n.y -= Math.sign(n.y) * half; n.z -= Math.sign(n.z) * half; n.normalize();
    pos[i] = box.x * Math.sign(p.x) + n.x * r; pos[i + 1] = box.y * Math.sign(p.y) + n.y * r; pos[i + 2] = box.z * Math.sign(p.z) + n.z * r;
    nor[i] = n.x; nor[i + 1] = n.y; nor[i + 2] = n.z;
    // world-ish UVs so wood grain runs along the long axis
    uv[j] = pos[i] * .18 + pos[i + 1] * .05; uv[j + 1] = pos[i + 2] * .18 + pos[i + 1] * .3;
  }
  return g;
}
function merge(geos){
  let count = 0, icount = 0; for (const g of geos){ count += g.attributes.position.count; icount += g.index ? g.index.count : g.attributes.position.count; }
  const P = new Float32Array(count * 3), N = new Float32Array(count * 3), U = new Float32Array(count * 2), I = new (count > 65535 ? Uint32Array : Uint16Array)(icount);
  const out = new T3.BufferGeometry(); let o = 0, io = 0;
  geos.forEach((g, i) => {
    const c = g.attributes.position.count;
    P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3);
    if (g.attributes.uv) U.set(g.attributes.uv.array, o * 2);
    const ic = g.index ? g.index.count : c;
    for (let k = 0; k < ic; k++) I[io + k] = o + (g.index ? g.index.array[k] : k);
    out.addGroup(io, ic, i); o += c; io += ic;
  });
  out.setAttribute('position', new T3.BufferAttribute(P, 3)); out.setAttribute('normal', new T3.BufferAttribute(N, 3)); out.setAttribute('uv', new T3.BufferAttribute(U, 2)); out.setIndex(new T3.BufferAttribute(I, 1));
  out.computeBoundingSphere(); out.computeBoundingBox();
  return out;
}
const IVORY_H = TH * .6, JADE_H = TH - IVORY_H, SEAM_Y = TH / 2 - IVORY_H;
let bodyGeo, rimGeo, faceGeos = [], shadowGeo;

/* ---------- textures made in canvas ---------- */
function canvasTex(w, h, draw, srgb = true){
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new T3.CanvasTexture(c); if (srgb) t.colorSpace = T3.SRGBColorSpace;
  t.wrapS = t.wrapT = T3.RepeatWrapping; t.anisotropy = aniso(); return t;
}
/* sharp textures at a slant cost many reads a pixel: the Low look keeps them for the tile faces only */
const aniso = face => tier ? renderer.capabilities.getMaxAnisotropy() : face ? Math.min(4, renderer.capabilities.getMaxAnisotropy()) : 1;
/* a sine from a table, for the textures made while the game loads (Math.sin a million times was most of the load) */
const SINT = new Float32Array(4096); for (let i = 0; i < 4096; i++) SINT[i] = Math.sin(i / 4096 * Math.PI * 2);
const fsin = a => SINT[(a * 651.8986469 | 0) & 4095];
function heightToNormal(ctx, w, h, field, strength){
  const img = ctx.createImageData(w, h), d = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++){
    const i = y * w + x, l = field[y * w + (x + w - 1) % w], r = field[y * w + (x + 1) % w], u = field[((y + h - 1) % h) * w + x], dn = field[((y + 1) % h) * w + x];
    let nx = (l - r) * strength, ny = (u - dn) * strength, nz = 1; const len = Math.hypot(nx, ny, nz); nx /= len; ny /= len; nz /= len;
    d[i * 4] = (nx * .5 + .5) * 255; d[i * 4 + 1] = (ny * .5 + .5) * 255; d[i * 4 + 2] = (nz * .5 + .5) * 255; d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}
function feltNormal(){
  return canvasTex(512, 512, (ctx, w, h) => {
    const f = new Float32Array(w * h);
    for (let i = 0; i < f.length; i++) f[i] = Math.random();
    // a little blur, then fibres: short streaks in random directions
    for (let pass = 0; pass < 2; pass++){ const g = f.slice(); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++){ let s = 0; for (let k = -1; k <= 1; k++) s += g[y * w + (x + k + w) % w] + g[((y + k + h) % h) * w + x]; f[y * w + x] = s / 6; } }
    for (let n = 0; n < 9000; n++){ const x = Math.random() * w, y = Math.random() * h, a = Math.random() * Math.PI, L = 3 + Math.random() * 6; for (let s = 0; s < L; s++){ const xi = Math.floor(x + Math.cos(a) * s + w) % w, yi = Math.floor(y + Math.sin(a) * s + h) % h; f[yi * w + xi] += .35; } }
    heightToNormal(ctx, w, h, f, 2.2);
  }, false);
}
function feltColor(n = 1024){
  // fine fibre noise, plus slow patches where the nap has been brushed one way or the other
  return canvasTex(n, n, (ctx, w, h) => {
    const img = ctx.createImageData(w, h), d = img.data, N = 14, lo = new Float32Array((N + 1) * (N + 1));
    for (let i = 0; i < lo.length; i++) lo[i] = Math.random();
    // This texture is square. Smooth each axis once and interpolate the
    // 15 control points once per scanline, leaving only one mix per pixel.
    const cell = new Uint8Array(n), fraction = new Float32Array(n), row = new Float32Array(N + 1);
    for (let i = 0; i < n; i++){
      const q = i / n * N, f = q - Math.floor(q);
      cell[i] = Math.floor(q); fraction[i] = f * f * (3 - 2 * f);
    }
    for (let y = 0; y < h; y++){
      const start = cell[y] * (N + 1), fy = fraction[y];
      for (let j = 0; j <= N; j++) row[j] = lo[start + j] * (1 - fy) + lo[start + j + N + 1] * fy;
      for (let x = 0; x < w; x++){
        const j = cell[x], fx = fraction[x], patch = row[j] + (row[j + 1] - row[j]) * fx;
        const v = 214 + patch * 24 + Math.random() * 17, i = (y * w + x) * 4;
        d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  });
}
function scratchTex(){
  // roughness only: hairline scratches and handling wear that show up in the highlight and nowhere else
  return canvasTex(512, 512, (ctx, w, h) => {
    const img = ctx.createImageData(w, h), d = img.data;
    for (let i = 0; i < w * h; i++){ const v = 226 + Math.random() * 22; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
    ctx.putImageData(img, 0, 0);
    for (let n = 0; n < 260; n++){
      const x = Math.random() * w, y = Math.random() * h, a = Math.random() * 6.28, L = 12 + Math.random() * 70, v = Math.random() < .5 ? 255 : 170 + Math.random() * 40;
      ctx.strokeStyle = `rgba(${v},${v},${v},${.25 + Math.random() * .45})`; ctx.lineWidth = .5 + Math.random() * .7;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + Math.cos(a) * L * .5 + (Math.random() - .5) * 8, y + Math.sin(a) * L * .5 + (Math.random() - .5) * 8, x + Math.cos(a) * L, y + Math.sin(a) * L); ctx.stroke();
    }
  }, false);
}
function woodTex(base = [64, 38, 22], lo = tier === 0){
  // The grain varies slowly along the boards. Keep the full line count
  // across the grain on Low, but sample half as often along it.
  const W0 = 1024, H0 = 512, w = lo ? 256 : W0, h = lo ? 256 : H0;
  return canvasTex(w, h, (ctx, w, h) => {
    const img = ctx.createImageData(w, h), d = img.data;
    const ph = Array.from({ length: 6 }, () => Math.random() * 6.28);
    // everything that depends on x alone, once a column; sin(a + b) split so the slanted term needs no sine a pixel
    const A = new Float32Array(w), B = new Float32Array(w), SX = new Float32Array(w), CX = new Float32Array(w);
    for (let x = 0; x < w; x++){ const X = x * (W0 / w); A[x] = Math.sin(X * .004 + ph[0]) * 18 + Math.sin(X * .013 + ph[1]) * 5; B[x] = Math.sin(X * .002 + ph[3]) * 2; SX[x] = Math.sin(X * .0011 + ph[2]); CX[x] = Math.cos(X * .0011 + ph[2]); }
    const r0 = base[0] * 1.25, r1 = base[1] * 1.25, r2 = base[2] * 1.25;
    for (let y = 0; y < h; y++){
      const Y = y * (H0 / h), sy = Math.sin(Y * .01), cy = Math.cos(Y * .01);
      for (let x = 0; x < w; x++){
        const warp = A[x] + (SX[x] * cy + CX[x] * sy) * 9;
        const g = fsin((Y + warp) * .16 + B[x]), g2 = g * g, g4 = g2 * g2, ring = g4 * g4, fleck = Math.random() * .06;
        const f = .86 + .12 * fsin((Y + warp * .5) * .045 + ph[4]) - ring * .2 - fleck;
        const i = (y * w + x) * 4; d[i] = r0 * f; d[i + 1] = r1 * f; d[i + 2] = r2 * f; d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  });
}
function shadowTex(){
  // contact shadow: a wide soft falloff, and a tight dark line right where the tile meets the felt
  return canvasTex(256, 256, (ctx, w, h) => {
    const box = (x, y, bw, bh, r) => { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, bw, bh, r) : ctx.rect(x, y, bw, bh); ctx.fill(); };
    ctx.filter = 'blur(20px)'; ctx.fillStyle = 'rgba(0,0,0,.62)'; box(58, 50, 140, 156, 18);
    ctx.filter = 'blur(6px)'; ctx.fillStyle = 'rgba(0,0,0,.6)'; box(55, 47, 146, 162, 12);
  }, false);
}

/* ---------- the face atlas: 42 faces drawn once, plus a carving map ---------- */
let atlasTex, bumpTex, CW = 512, CH = 680, COLS = 8, AW, AH;
// The final six empty cells fit 12 half-width helper labels per row.
const helperX = t => (2 + t % 12 / 2) * CW;
const helperY = t => 5 * CH + Math.floor(t / 12) * Math.floor(CH / 3);
async function buildAtlas(){
  const small = tier === 0 || Math.min(innerWidth, innerHeight) < 560 || renderer.capabilities.maxTextureSize < 4096;
  // The SVG's native size still gives nearly two texels per rack pixel
  // on Low. Keep the old power-of-two width for WebGL 1 mipmaps.
  if (renderer.capabilities.maxTextureSize < 2048){ CW = 128; CH = 170; }
  else if (!tier && renderer.capabilities.isWebGL2){ CW = 200; CH = 266; }
  else if (small){ CW = 256; CH = 340; }
  else if (tier === 2 && renderer.capabilities.maxTextureSize >= 8192){ CW = 768; CH = 1020; }
  AW = CW * COLS; AH = CH * 6;
  // Paint the unnumbered art once on its permanent canvas. The table
  // texture is composed from it, saving a full atlas copy at startup.
  atlasBase = document.createElement('canvas'); atlasBase.width = AW; atlasBase.height = AH;
  const g = atlasBase.getContext('2d', { willReadFrequently: small });
  g.fillStyle = IVORY; g.fillRect(0, 0, AW, AH);
  // all 42 faces in one SVG, so the lettering fonts are read once rather than 42 times (this was most of the load time)
  const cellsF = [];
  for (let t = 0; t < 42; t++) cellsF.push(`<svg x="${(t % COLS) * CW}" y="${Math.floor(t / COLS) * CH}" width="${CW}" height="${CH}" viewBox="0 0 200 266" preserveAspectRatio="none"><rect width="200" height="266" fill="${IVORY}"/>${faceArt(t)}</svg>`);
  // Include the helper labels in the same SVG. This avoids decoding the
  // embedded font twice and retaining a second full-size SVG image.
  const cells = [];
  for (let t = 0; t < 31; t++){
    const x = helperX(t), y = helperY(t), txt = t < 27 ? String(t % 9 + 1) : 'ESWN'[t - 27];
    const col = t < 27 ? ['#600F0D', '#09193A', '#05351E'][Math.floor(t / 9)] : '#101010';
    // in the band the picture leaves free at the top (see composeAtlas), so it never touches a dot or a stick
    cells.push(`<text x="${x + CW * .05}" y="${y + CH * .18}" fill="${col}" stroke="${col}" stroke-width="${CW * .012}" stroke-linejoin="round" font-family="TWserif" font-weight="700" font-size="${CW * (t < 27 ? .31 : .29)}">${txt}</text>`);
  }
  cellsF.push(`<g style="font-variant-numeric:lining-nums;font-feature-settings:'lnum'">${cells.join('')}</g>`);
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${AW}" height="${AH}" viewBox="0 0 ${AW} ${AH}"><style>${FONT_CSS}</style>${cellsF.join('')}</svg>`);
  await img.decode();
  const c = document.createElement('canvas'); c.width = AW; c.height = AH;
  c.getContext('2d', { willReadFrequently: small });
  atlasTex = new T3.CanvasTexture(c); atlasTex.colorSpace = T3.SRGBColorSpace; atlasTex.anisotropy = aniso(true);
  bumpSmall = small; bumpTex = new T3.CanvasTexture(document.createElement('canvas')); bumpTex.anisotropy = atlasTex.anisotropy;
  window.TW_atlas = c;
  g.filter = 'saturate(1.25) contrast(1.06)'; g.drawImage(img, 0, 0); g.filter = 'none';
  composeAtlas(helpersOn);
}
/* Tile helpers: a number in the corner of every suit tile and a letter on every wind, printed into the face itself
   so they read the same on the rack, in the discards and in the melds */
let atlasBase = null, helpersOn = false;
/* carving: ink sits slightly below the ivory, with a soft edge. Made from the faces as they are drawn, helpers or not */
let bumpSmall = false;
function makeBump(c, into){
  const bw = AW / 2, bh = AH / 2, b = document.createElement('canvas'); b.width = bw; b.height = bh;
  const bg = b.getContext('2d'); bg.drawImage(c, 0, 0, bw, bh);
  const id = bg.getImageData(0, 0, bw, bh), d = id.data;
  for (let i = 0; i < d.length; i += 4){
    const dist = Math.max(0, Math.abs(d[i] - 239) + Math.abs(d[i + 1] - 230) + Math.abs(d[i + 2] - 210) - 26);
    const v = 255 - Math.min(1, dist / 100) * 210; d[i] = d[i + 1] = d[i + 2] = v;
  }
  bg.putImageData(id, 0, 0);
  const b2 = into || document.createElement('canvas'); b2.width = bw; b2.height = bh; const g2 = b2.getContext('2d');
  g2.filter = bumpSmall ? 'blur(.6px)' : 'blur(1.1px)'; g2.drawImage(b, 0, 0); g2.filter = 'none';
  return b2;
}
/* with the helper numbers on, each suit and wind picture is drawn a fifth smaller, at the bottom of its face, and the number
   sits in the band left free above it: the number never touches a dot, a stick or a sign */
const HB = .2; let ivoryPx = null, bumpArt = null;
function syncBump(){
  // Low never samples the carving map. Defer its readback and blur until
  // a richer tier is requested, including when helpers change mid-game.
  if (!tier || helpersOn === bumpArt) return;
  makeBump(atlasTex.image, bumpTex.image); bumpTex.needsUpdate = true; bumpArt = helpersOn;
}
function composeAtlas(on){
  const c = window.TW_atlas; if (!c || !atlasBase) return;
  const g = c.getContext('2d'); g.save(); g.filter = 'none';
  if (!on) g.drawImage(atlasBase, 0, 0);
  else {
    // Cells 0–30 are replaced below. Copy only the remaining tail of row
    // four and the final two rows, which include the source labels.
    g.drawImage(atlasBase, 7*CW, 3*CH, CW, CH, 7*CW, 3*CH, CW, CH);
    g.drawImage(atlasBase, 0, 4*CH, AW, 2*CH, 0, 4*CH, AW, 2*CH);
    if (!ivoryPx){ const q = atlasBase.getContext('2d').getImageData(3, 3, 1, 1).data; ivoryPx = `rgb(${q[0]},${q[1]},${q[2]})`; }
    for (let t = 0; t < 31; t++){
      const x = (t % COLS) * CW, y = Math.floor(t / COLS) * CH, k = 1 - HB;
      g.fillStyle = ivoryPx; g.fillRect(x, y, CW, CH);
      g.drawImage(atlasBase, x, y, CW, CH, x + CW * HB / 2, y + CH * HB, CW * k, CH * k);
      const hh = Math.ceil(CH * HB);
      g.drawImage(atlasBase, helperX(t), helperY(t), CW / 2, hh, x, y, CW / 2, hh);
    }
  }
  g.restore();
  atlasTex.needsUpdate = true; syncBump();
  wake();
}
function setHelpers(on){ on = !!on; if (on === helpersOn && atlasBase) return; helpersOn = on; composeAtlas(on); }
function faceGeo(t){
  const fw = .88, fh = fw * 266 / 200;
  const g = new T3.PlaneGeometry(fw, fh); g.rotateX(-Math.PI / 2); g.translate(0, TH / 2 + .0015, 0);
  const uv = g.attributes.uv, col = t % COLS, row = Math.floor(t / COLS);
  for (let i = 0; i < uv.count; i++){
    const u = uv.getX(i), v = uv.getY(i);
    uv.setXY(i, (col * CW + 3 + u * (CW - 6)) / AW, 1 - (row * CH + 3 + (1 - v) * (CH - 6)) / AH);
  }
  return g;
}

/* ---------- materials ---------- */
const M = {};
function makeMaterials(){
  const lo = tier === 0;
  M.ivory = new T3.MeshPhysicalMaterial({ color: 0xEFE6D2, roughness: .42, clearcoat: .38, clearcoatRoughness: .26, envMapIntensity: .6, specularIntensity: .55, sheen: .35, sheenColor: new T3.Color(0xE8B98A), sheenRoughness: .5 });
  M.jade = new T3.MeshPhysicalMaterial({ color: 0x1d4734, roughness: .36, clearcoat: .9, clearcoatRoughness: .2, envMapIntensity: .35 });
  M.seam = new T3.MeshStandardMaterial({ color: 0x1a1d18, roughness: .85 });
  // Matte ink keeps the lamp out of the picture when a tile tilts up. The rounded ivory edges stay glossy.
  M.face = new T3.MeshPhysicalMaterial({ color: 0xffffff, map: atlasTex, bumpMap: bumpTex, bumpScale: 2.2, roughness: 1, envMapIntensity: .55, specularIntensity: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  M.rim = new T3.MeshBasicMaterial({ color: 0xD9AE55, side: T3.BackSide });
  M.rimSoft = new T3.MeshBasicMaterial({ color: 0xC9A24A, side: T3.BackSide, transparent: true, opacity: .75 });
  M.rimDead = new T3.MeshBasicMaterial({ color: 0x9CC4DA, side: T3.BackSide, transparent: true, opacity: .85 });
  M.shadow = new T3.MeshBasicMaterial({ map: shadowTex(), color: 0x000000, transparent: true, depthWrite: false, opacity: .5 });
  M.shadow.map.wrapS = M.shadow.map.wrapT = T3.ClampToEdgeWrapping;
  const fc = feltColor(lo ? 512 : 1024); fc.repeat.set(1, 1);
  M.felt = new T3.MeshPhysicalMaterial({ color: 0x1D4636, map: fc, roughness: 1, sheen: 1, sheenColor: new T3.Color(0x5a9a78), sheenRoughness: .48, normalScale: new T3.Vector2(1.1, 1.1), envMapIntensity: .12 });
  M.felt.userData.ambK = .6; // the Low look's cloth: its sheen and soft highlight are gone, so it takes more of the plain light
  const wood = woodTex([74, 44, 26]); wood.repeat.set(.4, .5); woodDark = wood;
  M.bone = new T3.MeshPhysicalMaterial({ color: 0xE9DFC8, roughness: .45, clearcoat: .3, clearcoatRoughness: .4, envMapIntensity: .4 });
  M.walnut = new T3.MeshPhysicalMaterial({ color: 0xffffff, map: wood, roughness: .5, clearcoat: .3, clearcoatRoughness: .4, envMapIntensity: .4 });
  const rackWood = woodTex([118, 74, 42]); rackWood.repeat.set(.5, 1.4);
  let rackPale = null; // the pale rack and the light rail are made the first time a table or a rack asks for them
  M.rackMaps = { dark: rackWood, get light(){ if (!rackPale){ rackPale = woodTex([196, 158, 108]); rackPale.repeat.set(.5, 1.4); } return rackPale; } };
  M.rack = new T3.MeshPhysicalMaterial({ color: 0xffffff, map: rackWood, roughness: .4, clearcoat: .6, clearcoatRoughness: .3, envMapIntensity: .45 });
  M.brass = new T3.MeshStandardMaterial({ color: 0xC9A24A, metalness: .9, roughness: .42, envMapIntensity: 1.1 });
  // The room and finish textures are created by applyTier when first needed.
}
/* the fine detail only the High and Medium looks can show: scratches in the gloss, the fibres of the felt */
let richDone = false;
function richMaps(){
  if (richDone || !M.ivory) return; richDone = true;
  buildBackdrop();
  const sc = scratchTex(); sc.repeat.set(3, 3);
  for (const m of [M.ivory, M.jade]){ m.roughnessMap = sc; m.clearcoatRoughnessMap = sc; m.needsUpdate = true; }
  M.brass.roughnessMap = sc; M.brass.needsUpdate = true;
  const fn = feltNormal(); fn.repeat.set(7, 7); M.felt.normalMap = fn; M.felt.needsUpdate = true;
}
const BODY_MATS = () => [M.ivory, M.jade, M.seam];
let woodDark, woodLight = null;
const lightWood = () => { if (!woodLight){ woodLight = woodTex([150, 108, 66]); woodLight.repeat.set(.4, .5); } return woodLight; };

/* ---------- the Low look: plain lit materials in place of the physically based ones ----------
   Every glossy surface becomes Phong (one highlight, no reflections of the room), every matte one Lambert. They share
   their colours with the rich materials, so a new table or a new rack changes both; maps and glow are copied each frame. */
const LITE = new Map();
function liteOf(m){
  if (!m || !m.isMeshStandardMaterial) return m;
  let l = LITE.get(m); if (l) return l;
  // The printed face already has its final ink and paper colors. On Low, sample it
  // directly so a bright overhead lamp can't wash out tiny circles or numbers.
  if (m.map === atlasTex){
    l = new T3.MeshBasicMaterial({ map: atlasTex, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    l.userData.k = 1;
    l.onBeforeCompile = (sh, r) => {
      m.onBeforeCompile(sh, r); // apply the atlas offsets to instanced tiles
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', 'diffuseColor *= texture2D(map, vMapUv, -.6);');
    };
    l.customProgramCacheKey = () => m.customProgramCacheKey() + 'Ink';
    LITE.set(m, l); return l;
  }
  const metal = m.metalness > .5, gloss = metal || m.roughness < .6 || (m.userData.cc != null ? m.userData.cc : m.clearcoat) > 0;
  const o = { map: m.map, transparent: m.transparent, opacity: m.opacity, side: m.side, depthWrite: m.depthWrite, polygonOffset: m.polygonOffset, polygonOffsetFactor: m.polygonOffsetFactor, polygonOffsetUnits: m.polygonOffsetUnits, emissiveMap: m.emissiveMap, emissiveIntensity: m.emissiveIntensity, bumpMap: m.bumpMap, bumpScale: m.bumpScale };
  if (gloss){ const sh = Math.max(8, Math.min(90, 2 / Math.pow(Math.max(.2, m.roughness), 4) - 2)); l = new T3.MeshPhongMaterial(Object.assign(o, { shininess: sh, specular: metal ? m.color.clone().multiplyScalar(.75) : new T3.Color(.05, .05, .05).multiplyScalar(1 + (m.userData.cc != null ? m.userData.cc : m.clearcoat) * 1.5) })); }
  else l = new T3.MeshLambertMaterial(o);
  l.userData.k = metal ? .55 : 1; // a metal shows its colour in reflections the Low look does not draw: some of it goes to plain colour instead
  if (l.userData.k === 1) l.color = m.color; else l.color.copy(m.color).multiplyScalar(l.userData.k);
  l.emissive = m.emissive; l.name = m.name;
  // the soft light the room's reflections gave each surface comes back as plain ambient light, in the same measure as each surface took it
  const amb = { value: m.userData.ambK != null ? m.userData.ambK : m.envMapIntensity != null ? m.envMapIntensity : 1 };
  const prev = Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile') ? m.onBeforeCompile : null, key = (prev ? m.customProgramCacheKey() : '') + 'L';
  l.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.uniforms.uAmbK = amb;
    sh.fragmentShader = 'uniform float uAmbK;\n' + sh.fragmentShader.replace('vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );', 'vec3 irradiance = getAmbientLightIrradiance( ambientLightColor ) * uAmbK;');
  };
  l.customProgramCacheKey = () => key;
  LITE.set(m, l); return l;
}
function syncLite(){
  for (const [m, l] of LITE){
    if (l.map !== m.map){ l.map = m.map; l.needsUpdate = true; }
    l.emissiveIntensity = m.emissiveIntensity; l.opacity = m.opacity;
    if (l.userData.k !== 1) l.color.copy(m.color).multiplyScalar(l.userData.k);
  }
}
/* put an object in the current look: its own rich material, or the plain stand-in. The rich one is kept on the object */
function dress(o){
  if (!o.material) return;
  let rich = o.userData.rich;
  if (!rich){ if (![].concat(o.material).some(m => m.isMeshStandardMaterial)) return; rich = o.userData.rich = o.material; }
  const cast = tier > 0;
  [].concat(rich).forEach(m => {
    if (m.isMeshPhysicalMaterial){ const u = m.userData; if (u.cc == null){ u.cc = m.clearcoat; u.sh = m.sheen; } m.clearcoat = cast ? u.cc : 0; m.sheen = cast ? u.sh : 0; }
    m.needsUpdate = true;
  });
  o.material = tier === 0 ? (Array.isArray(rich) ? rich.map(liteOf) : liteOf(rich)) : rich;
}
/* the room's reflections, made the first time a look needs them (the Low look never does; the tile pictures do) */
let envTex = null, glUnavailable = false;
function envMap(){ if (!envTex && !glUnavailable){ const pm = new T3.PMREMGenerator(renderer); envTex = pm.fromScene(roomEnv(), .04).texture; pm.dispose(); } return envTex; }
/* ---------- a soft room for reflections (after three.js RoomEnvironment, MIT) ---------- */
function roomEnv(){
  const s = new T3.Scene(), box = new T3.BoxGeometry(); box.deleteAttribute('uv');
  const room = new T3.Mesh(box, new T3.MeshStandardMaterial({ side: T3.BackSide, color: 0x6b6258 }));
  room.position.set(-.757, 13.219, .717); room.scale.set(31.713, 28.305, 28.591); s.add(room);
  const pl = new T3.PointLight(0xffffff, 700, 28, 2); pl.position.set(.418, 16.199, .3); s.add(pl);
  const area = (x, y, z, sx, sy, sz, i, col = 0xffffff) => { const m = new T3.MeshBasicMaterial({ color: col }); m.color.multiplyScalar(i); const o = new T3.Mesh(box, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); s.add(o); };
  area(-16.1, 14.4, 8.2, .1, 2.4, 2.7, 22, 0xffe2b8); area(14.9, 12.2, -1.8, .15, 4.2, 6.3, 6, 0xcfdde8); area(-.46, 8.9, 14.5, 4.4, 5.4, .09, 9); area(0, 20, 0, 1, .1, 1, 40, 0xffe2b8);
  return s;
}

/* ---------- scenes ---------- */
const seatLines = [], patches = []; let hotMark = null, pointer = null, newRing = null, rackGlow = null; const PATCH_A = .16;
/* a seat's felt patch covers just the rows its throws fill (one at the start), so the colour sits under that player's tiles */
function setPatchRows(s, rows){
  const m = patches[s]; if (!m || m.userData.rows === rows) return; m.userData.rows = rows;
  const d = rows * DROW - .06; m.geometry.dispose(); m.geometry = new T3.ShapeGeometry(rrect(DCOLS * DSTEP + 2 * PATCH_M, d + 2 * PATCH_M, .4), 4);
  const [x, z] = seatXZ(s, DOFF, DIN + d / 2); m.position.set(x, .004, z); wake();
}
/* a rounded rectangle, centred, for flat marks on the cloth */
function rrect(w, h, r){ const s = new T3.Shape(), x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s; }
let spot, hspot, hemiMain, turnSpot, felt, floor, rail, rackGroup, rackBars = [], tipDot, rackLedge;
const plaques = [], lampCol = new T3.Color(0xFFE2B8), warmCol = new T3.Color(0xFFC98A);
let marker = null, dealerDisc = null, warm = 0, warmT = 0, turnI = 0, turnIT = 0; const turnPos = new T3.Vector3(0, 0, 9), turnPosT = new T3.Vector3(0, 0, 9);
const KEY_T = 11.5, KEY_H = 5, ambs = [];
const lightsFor = (sc, isHand) => {
  const key = new T3.SpotLight(0xFFE2B8, isHand ? KEY_H : KEY_T, 0, isHand ? .7 : .46, isHand ? 1 : .85, 0); // v11: one lamp over the table, the rail and room fall away into the dark
  if (isHand){ key.position.set(-7, 10, 16); key.target.position.set(0, 0, 0); }
  else { key.position.set(-5, 38, 9); key.target.position.set(0, 0, 1); }
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -.0003; key.shadow.normalBias = .02; key.shadow.blurSamples = 16;
  key.shadow.camera.near = isHand ? 4 : 18; key.shadow.camera.far = isHand ? 40 : 75; key.shadow.radius = 4;
  sc.add(key, key.target);
  const hemi = new T3.HemisphereLight(0xb9cad8, 0x2c4a3a, isHand ? .35 : .24); sc.add(hemi); if (!isHand) hemiMain = hemi;
  const fill = new T3.DirectionalLight(0xa9bccd, isHand ? .2 : .18); fill.position.set(10, 8, 14); sc.add(fill);
  const amb = new T3.AmbientLight(0xfff0dc, 0); amb.userData.lo = isHand ? 1.25 : 1; sc.add(amb); ambs.push(amb); // the Low look has no room reflections: this light stands in for the glow they give
  return key;
};
/* ---------- v12: the room. A wood floor, a rug under the table, paper screens lit from behind on three walls,
   and a cup of tea on each corner of the rail. Built with Math.random held aside, so the seeded game is untouched. ---------- */
const quietly = f => { const r = Math.random; let q = 7; Math.random = () => (q = (q * 16807) % 2147483647) / 2147483647; try { return f(); } finally { Math.random = r; } };
const room = { cups: [], walls: [], groups: [] };
function planksTex(){
  return canvasTex(1024, 1024, (g, w, h) => {
    const rows = 8, ph = h / rows;
    for (let r = 0; r < rows; r++){
      let x = -rand(r * 7.3) * 400;
      while (x < w){
        const len = 380 + rand(x * .01 + r * 13.1) * 420, k = r * 31 + Math.round(x);
        const t = .78 + rand(k * .37) * .3;
        g.fillStyle = `rgb(${Math.round(70 * t)},${Math.round(46 * t)},${Math.round(30 * t)})`; g.fillRect(x, r * ph, len, ph);
        for (let i = 0; i < 26; i++){ const yy = r * ph + rand(k + i * 3.1) * ph; g.fillStyle = `rgba(${rand(k + i) > .5 ? '30,18,10' : '120,84,52'},${.08 + rand(k + i * 1.7) * .12})`; g.fillRect(x, yy, len, 1 + rand(k + i * 2.3) * 2.2); }
        g.fillStyle = 'rgba(10,6,3,.85)'; g.fillRect(x, r * ph, 3, ph); x += len;
      }
      g.fillStyle = 'rgba(10,6,3,.9)'; g.fillRect(0, r * ph, w, 3);
    }
  });
}
function rugTex(){
  return canvasTex(1024, 1024, (g, w) => {
    g.fillStyle = '#121725'; g.fillRect(0, 0, w, w);
    g.fillStyle = '#421611'; g.fillRect(96, 96, w - 192, w - 192);
    const gold = 'rgba(160,122,64,.7)';
    g.strokeStyle = gold; g.lineWidth = 3; g.strokeRect(24, 24, w - 48, w - 48); g.strokeRect(96, 96, w - 192, w - 192);
    // a small key-fret band between the two rules
    g.lineWidth = 3.5; g.lineCap = 'square';
    const band = (x0, y0, len, horiz) => { const st = 30; for (let i = 0; i < Math.floor(len / st); i++){ const a = i * st; const P = (u, v) => horiz ? [x0 + a + u, y0 + v] : [x0 + v, y0 + a + u]; g.beginPath(); [[3, 26], [3, 4], [25, 4], [25, 20], [11, 20], [11, 12], [18, 12]].forEach(([u, v], j) => { const [X, Y] = P(u, v); j ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.stroke(); } };
    band(46, 44, w - 92, true); band(46, w - 74, w - 92, true); band(44, 76, w - 152, false); band(w - 74, 76, w - 152, false);
    for (let i = 0; i < 12000; i++){ g.fillStyle = `rgba(${rand(i) > .5 ? '0,0,0' : '255,240,220'},${.03 + rand(i * 1.3) * .05})`; g.fillRect(rand(i * 2.1) * w, rand(i * 3.7) * w, 2, 2); }
  });
}
function shojiTex(){
  return canvasTex(512, 1024, (g, w, h) => {
    g.fillStyle = '#E9C88E'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 400; i++){ g.fillStyle = `rgba(150,100,40,${.03 + rand(i * 5.1) * .05})`; g.fillRect(rand(i * 1.9) * w, rand(i * 2.7) * h, 1 + rand(i) * 30, 1); } // paper fibres
    const lat = '#24170E';
    g.fillStyle = lat; g.fillRect(0, 0, 26, h); g.fillRect(w - 26, 0, 26, h); g.fillRect(0, 0, w, 26); g.fillRect(0, h - 26, w, 26);
    for (let i = 1; i < 4; i++) g.fillRect(i * w / 4 - 5, 0, 10, h);
    for (let j = 1; j < 9; j++) g.fillRect(0, j * h / 9 - 5, w, 10);
  });
}
function buildBackdrop(){ quietly(() => {
  const FY = -3.5;
  // the floor: planks, not a stretched grain
  const pl = planksTex(); pl.repeat.set(9, 9);
  M.floor = new T3.MeshStandardMaterial({ map: pl, color: 0x9a8a7c, roughness: .55 });
  floor = new T3.Mesh(new T3.PlaneGeometry(400, 400), M.floor);
  floor.rotation.x = -Math.PI / 2; floor.position.y = FY; floor.receiveShadow = true; floor.renderOrder = 3; scene.add(floor);
  const rt = rugTex(); const rug = new T3.Mesh(new T3.PlaneGeometry(64, 64), new T3.MeshStandardMaterial({ map: rt, roughness: 1, color: 0xb8b0a8 }));
  rug.rotation.x = -Math.PI / 2; rug.position.y = FY + .03; rug.receiveShadow = true; rug.renderOrder = 2; scene.add(rug); room.rug = rug;
  // three walls of paper screens, lit from the far side, on a dark wooden skirting
  const st = shojiTex(), D = 40, HGT = 40;
  const paper = new T3.MeshStandardMaterial({ map: st, emissive: 0xffffff, emissiveMap: st, emissiveIntensity: .55, roughness: .9, color: 0x9a8a78 });
  const dark = new T3.MeshStandardMaterial({ map: woodDark, color: 0x6a5a50, roughness: .6 });
  for (const [x, z, ry, len] of [[0, -D, 0, 2 * D], [-D, 0, Math.PI / 2, 2 * D], [D, 0, -Math.PI / 2, 2 * D]]){
    const g = new T3.Group(); g.position.set(x, FY, z); g.rotation.y = ry;
    const t = st.clone(); t.needsUpdate = true; t.repeat.set(len / 9, 1);
    const m = paper.clone(); m.map = t; m.emissiveMap = t;
    const screen = new T3.Mesh(new T3.PlaneGeometry(len, HGT - 9), m); screen.position.y = 6 + (HGT - 9) / 2; g.add(screen);
    const skirt = new T3.Mesh(new T3.BoxGeometry(len, 6, 1.2), dark); skirt.position.set(0, 3, .6); g.add(skirt);
    const beam = new T3.Mesh(new T3.BoxGeometry(len, 3, 1.6), dark); beam.position.set(0, HGT - 1.5, .8); g.add(beam);
    scene.add(g); room.walls.push(m); room.groups.push(g);
  }
}); }
function buildCups(){ quietly(() => {
  // tea: a celadon cup on each corner of the rail
  const prof = [[0, 0], [.42, 0], [.46, .05], [.5, .12], [.6, .5], [.66, .78], [.62, .8], [.55, .52], [.44, .14], [0, .14]].map(([x, y]) => new T3.Vector2(x, y));
  const cupGeo = new T3.LatheGeometry(prof, tier ? 40 : 24), cel = new T3.MeshPhysicalMaterial({ color: 0x9DB8A0, roughness: .22, clearcoat: 1, clearcoatRoughness: .1, envMapIntensity: .9, side: T3.DoubleSide });
  const teaM = new T3.MeshPhysicalMaterial({ color: 0x5a2e0c, roughness: .08, clearcoat: 1, transmission: 0, envMapIntensity: 1 });
  // Four cups share one draw, and all four tea surfaces share another.
  const cups = new T3.InstancedMesh(cupGeo, cel, 4);
  const tea = new T3.InstancedMesh(new T3.CircleGeometry(.56, tier ? 32 : 24).rotateX(-Math.PI / 2), teaM, 4);
  cups.castShadow = true; cups.receiveShadow = true;
  const matrix = new T3.Matrix4().makeScale(1.05, 1.05, 1.05);
  for (let i = 0; i < 4; i++){
    const x = (i & 1) ? -13.95 : 13.95, z = (i & 2) ? -13.95 : 13.95;
    cups.setMatrixAt(i, matrix.setPosition(x, .77, z));
    tea.setMatrixAt(i, matrix.setPosition(x, .77 + .58 * 1.05, z));
  }
  scene.add(cups, tea); room.cups.push(cups, tea);
}); }
function buildTable(){
  scene.background = new T3.Color(0x0b0a08); scene.fog = new T3.Fog(0x0b0a08, 70, 150);
  spot = lightsFor(scene, false);
  felt = new T3.Mesh(new T3.PlaneGeometry(26.6, 26.6), M.felt); felt.rotation.x = -Math.PI / 2; felt.receiveShadow = true; scene.add(felt);
  // walnut rail: four boards, grain running along each one
  rail = new T3.Group();
  const longBar = roundedBox(29.4, .8, 1.5, 2, .16), sideBar = roundedBox(26.4, .8, 1.5, 2, .16);
  // Bake each board's transform into the vertices, preserving wood UVs.
  const border = new T3.Mesh(merge([
    longBar.clone().translate(0, .36, 13.95),
    longBar.rotateY(Math.PI).translate(0, .36, -13.95),
    sideBar.clone().rotateY(Math.PI / 2).translate(13.95, .36, 0),
    sideBar.rotateY(-Math.PI / 2).translate(-13.95, .36, 0)
  ]), M.walnut);
  border.castShadow = border.receiveShadow = true;
  rail.add(border);
  scene.add(rail);
  // The apron only shows around the edge. A solid box would shade a second
  // tabletop of wood just behind the felt, even on devices with no early Z.
  const sides = new T3.BoxGeometry(29.8, 3.4, 29.8);
  sides.setIndex(Array.from(sides.index.array).filter(i => !sides.attributes.normal.getY(i)));
  const lip = new T3.RingGeometry(13 * Math.SQRT2, 14.9 * Math.SQRT2, 4, 1, Math.PI / 4);
  lip.rotateX(-Math.PI / 2).translate(0, 1.7, 0);
  const uv = lip.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) - .5) * Math.SQRT2 + .5, (uv.getY(i) - .5) * Math.SQRT2 + .5);
  const apron = new T3.Mesh(merge([sides, lip]), M.walnut); apron.position.y = -1.72; rail.add(apron);
  // a second, small lamp that follows whoever is to play
  turnSpot = new T3.SpotLight(0xFFD9A0, 0, 0, .15, 1, 0); turnSpot.position.set(0, 26, 0); scene.add(turnSpot, turnSpot.target);
  // score plaques: lacquer on brass, one on the rail in front of each seat
  const plaqueBase = roundedBox(8.6, .24, 1.44, 2, .08), plaqueTop = new T3.PlaneGeometry(8.44, 1.3);
  for (let s = 0; s < 4; s++){
    const g = new T3.Group(), [x, z] = seatXZ(s, 0, 13.95);
    const base = new T3.Mesh(plaqueBase, M.brass); base.castShadow = true; base.receiveShadow = true;
    const c = document.createElement('canvas'), ps = tier === 0 ? .5 : 1; c.width = 1024 * ps; c.height = 160 * ps; // the Low look: half size, a quarter of the pixels to send each time the score counts
    const tex = new T3.CanvasTexture(c); tex.colorSpace = T3.SRGBColorSpace; tex.anisotropy = aniso(true);
    const mat = new T3.MeshPhysicalMaterial({ map: tex, roughness: .62, clearcoat: .25, clearcoatRoughness: .5, envMapIntensity: .35, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0 });
    const top = new T3.Mesh(plaqueTop, mat); top.rotation.x = -Math.PI / 2; top.position.y = .122; top.receiveShadow = true;
    // the others' plaques stand on the rail like desk name plates, tipped up toward the middle so they show over their tiles
    const tip = s === 0 ? 0 : (s === 2 ? 1 : -1) * (s === 2 ? 56 : 30) * DEG, y0 = .83 + Math.sin(Math.abs(tip)) * .7, [ix, iz] = seatXZ(s, 0, 13.95 - (1 - Math.cos(tip)) * .7);
    g.add(base, top); g.position.set(ix, y0, iz); g.rotation.order = 'YXZ'; g.rotation.y = (s === 2 ? 0 : s * 90) * DEG; g.rotation.x = tip; g.visible = false; scene.add(g);
    plaques.push({ g, base, top, c, tex, mat, key: '', tip, y0 });
  }
  // a felt patch in the seat's colour under each seat's discards; the seat to play shows brighter. Flat, unlit, no shadows
  for (let s3 = 0; s3 < 4; s3++){
    const m = new T3.Mesh(new T3.ShapeGeometry(rrect(DCOLS * DSTEP + 2 * PATCH_M, DOUT - DIN + 2 * PATCH_M, .4), 4), new T3.MeshBasicMaterial({ color: new T3.Color(SEAT[s3].bright), transparent: true, opacity: PATCH_A, depthWrite: false }));
    const [x, z] = seatXZ(s3, DOFF, (DIN + DOUT) / 2); m.rotation.order = 'YXZ'; m.rotation.set(-Math.PI / 2, s3 * 90 * DEG, 0); m.position.set(x, .004, z); m.visible = false; scene.add(m); patches.push(m);
  }
  // a brass chevron on the cloth beside the marker, pointing at whoever is to play
  {
    const sh = new T3.Shape(); sh.moveTo(0, .5); sh.lineTo(.66, -.2); sh.lineTo(.4, -.2); sh.lineTo(0, .2); sh.lineTo(-.4, -.2); sh.lineTo(-.66, -.2); sh.closePath();
    const m = new T3.Mesh(new T3.ShapeGeometry(sh), new T3.MeshBasicMaterial({ color: 0xE9C46E, transparent: true, opacity: 0, depthWrite: false, side: T3.DoubleSide }));
    m.rotation.x = Math.PI / 2; m.position.set(0, .012, 2.45); m.scale.setScalar(1.45); pointer = new T3.Group(); pointer.add(m); pointer.visible = false; pointer.userData.m = m; scene.add(pointer);
  }
  // a gold ring on the cloth round the newest throw
  {
    const sh = rrect(TW + .62, TL + .62, .26); sh.holes.push(rrect(TW + .16, TL + .16, .1));
    newRing = new T3.Mesh(new T3.ShapeGeometry(sh, 4), new T3.MeshBasicMaterial({ color: 0xF2CF74, transparent: true, opacity: .95, depthWrite: false }));
    newRing.rotation.order = 'YXZ'; newRing.visible = false; scene.add(newRing);
  }
  // the round marker: a bone disc in a brass ring at the centre of the table
  {
    const g = new T3.Group();
    const ring = new T3.Mesh(new T3.CylinderGeometry(2.2, 2.28, .3, 72), M.brass); ring.position.y = .15; ring.castShadow = true; ring.receiveShadow = true;
    const c = document.createElement('canvas'); c.width = c.height = tier === 0 ? 256 : 512;
    const tex = new T3.CanvasTexture(c); tex.colorSpace = T3.SRGBColorSpace; tex.anisotropy = aniso(true);
    const top = new T3.Mesh(new T3.CircleGeometry(2.08, 64), new T3.MeshPhysicalMaterial({ map: tex, roughness: .4, clearcoat: .4, clearcoatRoughness: .35, envMapIntensity: .4 })); top.rotation.x = -Math.PI / 2; top.position.y = .302; top.receiveShadow = true;
    g.add(ring, top); g.visible = false; g.scale.setScalar(.6); scene.add(g); marker = { g, top, c, tex, key: '' };
    const dc = document.createElement('canvas'); dc.width = dc.height = 128; const dg = dc.getContext('2d');
    dg.fillStyle = '#E9DFC8'; dg.fillRect(0, 0, 128, 128); dg.fillStyle = '#B3261E'; dg.font = "84px TWbrush"; dg.textAlign = 'center'; dg.textBaseline = 'middle'; dg.fillText('莊', 64, 68);
    const dt = new T3.CanvasTexture(dc); dt.colorSpace = T3.SRGBColorSpace;
    const d = new T3.Group(), body = new T3.Mesh(new T3.CylinderGeometry(.46, .46, .2, 40), M.bone); body.castShadow = true;
    const face = new T3.Mesh(new T3.CircleGeometry(.4, 40), new T3.MeshPhysicalMaterial({ map: dt, roughness: .4, clearcoat: .4 })); face.rotation.x = -Math.PI / 2; face.position.y = .102;
    d.add(body, face); d.visible = false; scene.add(d); dealerDisc = d;
  }
}
/* a computer player's portrait for its plaque: the SVG from the characters, drawn into a picture once per seat and kept.
   A real person at a table with friends keeps their own name and no portrait */
const FACES = {};
function plaqueFace(s){
  const c = window.TW_chars?.CHARS[s];
  return c && S.players[s].name === c.short ? loadPortrait(s) : null;
}
function loadPortrait(s){
  const C = window.TW_chars;
  if (!C) return null;
  const f = FACES[s];
  if (f) return f.ok ? f.img : null;
  const img = new Image(), rec = FACES[s] = { img, ok: false };
  img.onload = () => { rec.ok = true; const P = plaques[s]; if (P){ P.bgKey = ''; P.key = ''; if (S && S.mode !== 'lesson' && mode === 'game'){ drawPlaque(s); wake(); } } };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(C.charOf(s).svg('idle').replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" '));
  return null;
}
function drawPlaque(s){
  const P = plaques[s], p = S.players[s], w = (s - S.dealer + 4) % 4, portrait = W < H * .9, on = S.turn === s;
  P.s = s; if (P.shown == null || P.who !== p.name) P.shown = p.score; P.who = p.name; P.target = p.score;
  if (P.wind != null && P.wind !== w && fixIn > .5 && !reduced() && P.flipF == null){ P.flipF = 0; P.flipTo = w; wake(); }
  if (P.flipF != null && P.flipF < .5) return;
  P.wind = w;
  const key = [P.shown, w, portrait, on, theme && theme.id, p.name].join();
  if (P.key === key) return; P.key = key;
  const g = P.c.getContext('2d'), a = SEAT[s], ps = P.c.width / 1024;
  g.setTransform(ps, 0, 0, ps, 0, 0);
  // v11: an ebony plate set in brass, the name and score gilded, the seat's colour only on a small lacquer seal
  // the plate, the grain and the seal are drawn once for each wind and kept: while a score counts only the lettering is drawn again
  const face = plaqueFace(s), bk = w + ':' + P.c.width + ':' + (face ? s : '');
  if (P.bgKey !== bk){
    const b = P.bg || (P.bg = document.createElement('canvas')); b.width = P.c.width; b.height = P.c.height; const bg = b.getContext('2d'); bg.setTransform(ps, 0, 0, ps, 0, 0);
    bg.fillStyle = '#16110D'; bg.fillRect(0, 0, 1024, 160);
    for (let i = 0; i < 60; i++){ bg.fillStyle = `rgba(90,62,40,${.05 + rand(i * 3 + s * 211) * .06})`; bg.fillRect(0, rand(i * 3 + 1 + s * 211) * 160, 1024, 1 + rand(i * 3 + 2 + s * 211) * 2); } // fixed grain: never draws on the game's random numbers
    bg.strokeStyle = 'rgba(214,180,106,.55)'; bg.lineWidth = 3; bg.strokeRect(8, 8, 1008, 144);
    bg.fillStyle = a.lac; bg.fillRect(22, 22, 116, 116);
    bg.fillStyle = '#F4EAD5'; bg.textBaseline = 'middle'; bg.font = "92px TWbrush"; bg.textAlign = 'center'; bg.fillText(WIND_HAN[w], 80, 84);
    if (face){ bg.save(); bg.beginPath(); bg.arc(214, 80, 60, 0, 7); bg.closePath(); bg.fillStyle = 'rgba(214,180,106,.7)'; bg.fill(); bg.beginPath(); bg.arc(214, 80, 56, 0, 7); bg.clip(); bg.drawImage(face, 158, 24, 112, 112); bg.restore(); } // the player's portrait beside the wind
    P.bgKey = bk;
  }
  g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(P.bg, 0, 0); g.setTransform(ps, 0, 0, ps, 0, 0);
  g.textBaseline = 'middle';
  const gold = on ? '#F2D58E' : '#CFAE66';
  const nx = face ? 298 : 170;
  g.fillStyle = gold; g.font = "600 74px TWdisplay"; g.textAlign = 'left'; g.fillText(s === 0 ? 'You' : p.name, nx, 86, 610 - nx);
  g.font = "600 104px TWdisplay"; g.textAlign = 'right'; g.fillText(String(P.shown), 992, 88);
  if (on){ g.fillStyle = gold; g.fillRect(nx, 132, 120, 5); }
  P.tex.needsUpdate = true; plaqueLight(s); // the gilt carries a little self-light so the far plaque still reads under the lamp; the seat to play glows
}
function drawMarker(force){
  const left = S.wall.length, key = [S.roundWind, S.handNo, S.totalHands, left, S.mode, S.turn === -1].join();
  if (!force && marker.wind != null && marker.wind !== S.roundWind && fixIn > .5 && !reduced()){ if (flipF < 0){ flipF = 0; flipWind = S.roundWind; wake(); } return; }
  if (!force && flipF >= 0 && flipF < .5) return;
  if (marker.key === key) return; marker.key = key; marker.wind = S.roundWind;
  const g = marker.c.getContext('2d'), ms = marker.c.width / 512; g.setTransform(ms, 0, 0, ms, 0, 0);
  g.fillStyle = '#E9DFC8'; g.fillRect(0, 0, 512, 512);
  g.strokeStyle = '#B3261E'; g.lineWidth = 5; g.beginPath(); g.arc(256, 256, 232, 0, 7); g.stroke();
  g.fillStyle = '#B3261E'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = "216px TWbrush"; g.fillText(WIND_HAN[S.roundWind], 256, 180);
  g.fillStyle = '#2A2117'; // v11: the tiles left in the wall are told here, on the marker, not on a tag over the table
  if (left > 0 && S.turn !== -1){ g.font = "600 112px TWdisplay"; g.fillText(String(left), 256, 362); g.font = "600 40px TWdisplay"; g.globalAlpha = .62; g.fillText(S.totalHands > 1 ? 'left  \u00b7  hand ' + (S.handNo + 1) + '/' + S.totalHands : 'tiles left', 256, 440); g.globalAlpha = 1; }
  else if (S.totalHands > 1){ g.font = "600 118px TWdisplay"; g.fillText((S.handNo + 1) + '/' + S.totalHands, 256, 380); g.font = "600 44px TWdisplay"; g.globalAlpha = .62; g.fillText('hand', 256, 458); g.globalAlpha = 1; }
  else { g.font = "600 70px TWdisplay"; g.fillText(['East', 'South', 'West', 'North'][S.roundWind], 256, 392); }
  marker.tex.needsUpdate = true;
}
function buildRack(){
  hscene.background = null;
  hspot = lightsFor(hscene, true);
  rackGroup = new T3.Group(); hscene.add(rackGroup);
  const ledge = new T3.Mesh(roundedBox(60, .6, 9, 2, .12), M.walnut); ledge.position.set(0, -.3, 2.1); ledge.receiveShadow = true; hscene.add(ledge); rackLedge = ledge;
  { const uv = ledge.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * .1 + 1.25); uv.needsUpdate = true; } // v10: the grain no longer wraps, so no seam down the middle of the board (edited in place: no new objects)
  tipDot = new T3.Mesh(new T3.CylinderGeometry(.075, .075, .03, 20), M.brass); tipDot.visible = false; hscene.add(tipDot);
  // on your turn the ledge in front of your tiles lights up: a warm glow laid on the wood, added light, no shadows
  const gc = document.createElement('canvas'); gc.width = 256; gc.height = 64; const gg = gc.getContext('2d');
  const gv = gg.createLinearGradient(0, 0, 0, 64); gv.addColorStop(0, 'rgba(255,255,255,1)'); gv.addColorStop(.45, 'rgba(255,255,255,.45)'); gv.addColorStop(1, 'rgba(255,255,255,0)');
  gg.fillStyle = gv; gg.fillRect(0, 0, 256, 64); gg.globalCompositeOperation = 'destination-in';
  const gh = gg.createLinearGradient(0, 0, 256, 0); gh.addColorStop(0, 'rgba(0,0,0,0)'); gh.addColorStop(.12, 'rgba(0,0,0,1)'); gh.addColorStop(.88, 'rgba(0,0,0,1)'); gh.addColorStop(1, 'rgba(0,0,0,0)');
  gg.fillStyle = gh; gg.fillRect(0, 0, 256, 64);
  const gt = new T3.CanvasTexture(gc); gt.colorSpace = T3.SRGBColorSpace;
  rackGlow = new T3.Mesh(new T3.PlaneGeometry(1, 1), new T3.MeshBasicMaterial({ map: gt, color: 0xFFA640, transparent: true, opacity: 0, blending: T3.AdditiveBlending, depthWrite: false }));
  rackGlow.rotation.x = -Math.PI / 2; rackGlow.position.set(0, .012, 1.3); rackGlow.visible = false; rackGroup.add(rackGlow);
}
function rackBar(len){
  const bar = new T3.Mesh(merge([
    roundedBox(len, .26, 1.25, 2, .06).translate(0, .13, .05),
    roundedBox(len, 1.05, .2, 2, .06).rotateX(-.26).translate(0, .55, -.62),
    roundedBox(len, .12, .14, 2, .04).translate(0, .29, .6)
  ]), M.rack);
  bar.castShadow = bar.receiveShadow = true;
  return bar;
}

/* ---------- tiles ---------- */
const tiles = []; // by id: main-scene objects
const hand = new Map(); // id -> hand-scene objects (created when needed)
const typeOf0 = id => id < 136 ? Math.floor(id / 4) : 34 + (id - 136);
const TY = Array.from({ length: 144 }, (_, id) => typeOf0(id)); // the face each id shows; at a table with friends ids are dealt at random
const typeOf = id => TY[id];
function retype(id, t){
  if (t == null || t < 0 || TY[id] === t) return; TY[id] = t;
  const o = tiles[id]; if (o){ tableTilesDirty = true; o.t = t; o.face.geometry = faceGeos[t]; }
  const h = hand.get(id); if (h){ rackTilesDirty = true; h.t = t; h.face.geometry = faceGeos[t]; }
}
function resetTypes(){ for (let id = 0; id < 144; id++) retype(id, typeOf0(id)); }
function makeTileMesh(t, batched = false){
  const g = new T3.Group();
  const body = new T3.Mesh(bodyGeo, BODY_MATS()); body.castShadow = true; body.receiveShadow = true;
  const face = new T3.Mesh(faceGeos[t], M.face); face.receiveShadow = true;
  const rim = new T3.Mesh(rimGeo, M.rim); rim.visible = false; rim.scale.set(1.055, 1.07, 1.045);
  g.rotation.order = 'YXZ';
  if (batched){ // drawn by the batch below. The body and face are kept off the group, so the frame does not work out
    // their place every time: picking copies the group's place into the body just before it asks what was touched
    body.visible = face.visible = false; g.add(rim);
    for (const m of [rim, body, face]){ m.updateMatrix(); m.matrixAutoUpdate = false; }
  } else g.add(rim, body, face);
  return { g, body, face, rim };
}
/* ---------- every tile in one draw: the bodies, the faces and the contact shadows each go to the GPU as a single
   instanced draw (three for the bodies' ivory, back and seam), not one draw per tile. 700 draws a frame became 5. ---------- */
let mainB = null, handB = null;
// The table and the rack move independently. Repack each batch only after
// its layout, type, visibility or pose changes.
let tableTilesDirty = true, rackTilesDirty = true;
// The rack uses the same ink and ivory as the table. Selection lifts the tile and adds a rim.
function instFace(){
  const out = M.face.clone();
  out.onBeforeCompile = sh => {
    sh.vertexShader = 'attribute vec2 aFace;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv += aFace;\n#endif\n#ifdef USE_BUMPMAP\nvBumpMapUv += aFace;\n#endif');
  };
  out.customProgramCacheKey = () => 'twf';
  return out;
}
// A distant tile on Low needs the silhouette of the rounded corners, but
// not six complete faces on each of its three layers. Two bevelled caps
// share their outer edges with the seam. No hidden faces between layers.
function tableTileGeometry(){
  const geo = new T3.BufferGeometry(), xyz = [], norms = [], uvs = [], indices = [];
  const r = .078, x = TW / 2 - r, z = TL / 2 - r;
  const corners = [[-x,-z], [-x,z], [x,z], [x,-z]];
  const sides = [[0,-1], [-1,0], [-1,0], [0,1], [0,1], [1,0], [1,0], [0,-1]];
  function vertex(x, y, z, nx, ny, nz){
    xyz.push(x,y,z); norms.push(nx,ny,nz);
    uvs.push(x * .18 + y * .05, z * .18 + y * .3);
  }
  function ring(y){
    const first = xyz.length / 3;
    sides.forEach(([nx,nz], i) => {
      const [cx,cz] = corners[i >> 1];
      vertex(cx + nx*r, y, cz + nz*r, nx, 0, nz);
    });
    return first;
  }
  function strip(upper, lower){
    for (let i = 0; i < 8; i++){
      const j = (i + 1) % 8;
      indices.push(upper+i, lower+i, upper+j, lower+i, lower+j, upper+j);
    }
  }
  function layer(sign, material){
    const start = indices.length, base = xyz.length / 3;
    for (const [cx,cz] of corners) vertex(cx, sign * TH/2, cz, 0, sign, 0);
    const edge = ring(sign * (TH/2 - r)), seam = ring(SEAM_Y + sign * .0175);
    indices.push(base, base+1, base+2, base, base+2, base+3);
    for (let i = 0; i < 4; i++){
      const a = base+i, b = edge+i*2, j = (i+1) % 4, c = edge+j*2;
      indices.push(a,b,b+1, a,b+1,c, a,c,base+j);
    }
    strip(edge, seam);
    if (sign < 0) for (let k = start; k < indices.length; k += 3){
      const tmp = indices[k]; indices[k] = indices[k+1]; indices[k+1] = tmp;
    }
    geo.addGroup(start, indices.length - start, material);
    return seam;
  }
  const top = layer(1, 0), bottom = layer(-1, 1), start = indices.length;
  strip(top, bottom); geo.addGroup(start, indices.length - start, 2);
  geo.setAttribute('position', new T3.Float32BufferAttribute(xyz, 3));
  geo.setAttribute('normal', new T3.Float32BufferAttribute(norms, 3));
  geo.setAttribute('uv', new T3.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}
function makeBatch(sc, shadows, geo){
  const N = 144, bg = new T3.BufferGeometry(), fg = faceGeos[0].clone();
  for (const k of ['position', 'normal', 'uv']) bg.setAttribute(k, geo.attributes[k]);
  bg.setIndex(geo.index); for (const gr of geo.groups) bg.addGroup(gr.start, gr.count, gr.materialIndex);
  const body = new T3.InstancedMesh(bg, BODY_MATS(), N), face = new T3.InstancedMesh(fg, instFace(), N);
  body.instanceMatrix.setUsage(T3.DynamicDrawUsage); face.instanceMatrix = body.instanceMatrix;
  const aFace = new T3.InstancedBufferAttribute(new Float32Array(N * 2), 2).setUsage(T3.DynamicDrawUsage); fg.setAttribute('aFace', aFace);
  body.castShadow = body.receiveShadow = true; face.receiveShadow = true;
  const B = { body, face, aFace, sh: null, fullBody: bg };
  if (shadows){ B.sh = new T3.InstancedMesh(shadowGeo, M.shadow, N); B.sh.instanceMatrix.setUsage(T3.DynamicDrawUsage); B.sh.renderOrder = 1; }
  for (const m of [body, face, B.sh]) if (m){ m.frustumCulled = false; m.count = 0; sc.add(m); }
  return B;
}
// Both batches have space for 144 tiles, but the rack usually needs only 14.
// Three.js r158 takes an update range in array elements, starting at zero.
function uploadInstances(attribute, count){
  if (!count) return;
  attribute.updateRange.count = count * attribute.itemSize;
  attribute.needsUpdate = true;
}
const backs = new Array(144);
function fillBatch(B, list){
  const mA = B.body.instanceMatrix.array, fA = B.aFace.array, sA = B.sh && B.sh.instanceMatrix.array;
  let k = 0, j = 0, down = 0;
  for (const o of list){
    if (!o.g.visible) continue;
    const m = o.g.matrixWorld.elements;
    if (sA){
      if (o.zone === 'pile' && o.pos.y <= Y_UNDER) continue;
      // During a wash or deal, cull as soon as the highest corner sinks into
      // the cloth. Use the transformed half extents, including the printed face.
      if (m[13] < 0 && m[13] + Math.abs(m[1])*TW/2 + Math.abs(m[5])*(TH/2 + .002) + Math.abs(m[9])*TL/2 <= 0) continue;
      if (o.shadow.visible){ sA.set(o.shadow.matrixWorld.elements, j * 16); j++; }
      // The camera is always above the table. Append fully face-down tiles
      // after all the others so the face draw can skip the entire wall.
      if (m[5] < 0 && Math.abs(m[4]) + Math.abs(m[6]) < 1e-8){ backs[down++] = m; continue; }
    }
    mA.set(m, k * 16);
    const t = o.t; fA[k * 2] = (t % COLS) * CW / AW; fA[k * 2 + 1] = -Math.floor(t / COLS) * CH / AH;
    k++;
  }
  B.face.count = k; B.face.visible = k > 0;
  uploadInstances(B.aFace, k);
  for (let i = 0; i < down; i++) mA.set(backs[i], k++ * 16);
  B.body.count = k; B.body.visible = k > 0;
  uploadInstances(B.body.instanceMatrix, k);
  if (sA){ B.sh.count = j; B.sh.visible = j > 0; uploadInstances(B.sh.instanceMatrix, j); }
}
function newState(o){
  // apply() owns these transforms. Leave settled tiles and their shadows alone.
  o.g.matrixAutoUpdate = false;
  if (o.shadow) o.shadow.matrixAutoUpdate = false;
  return Object.assign(o, { pos: new T3.Vector3(), vel: new T3.Vector3(), rot: new T3.Vector3(), rvel: new T3.Vector3(), sc: 1, sv: 0,
    tgt: null, via: null, wait: 0, active: false, landSnd: null });
}
function buildTiles(){
  for (let id = 0; id < 144; id++){
    const t = typeOf(id), m = makeTileMesh(t, true);
    m.g.visible = false; scene.add(m.g);
    const sh = new T3.Mesh(shadowGeo, M.shadow); sh.rotation.order = 'YXZ'; sh.visible = false; sh.renderOrder = 1; sh.layers.set(1); scene.add(sh); // placed by the motion code, drawn by the batch
    tiles.push(newState({ id, t, ...m, shadow: sh, where: 'none', xferAt: 0 }));
  }
}
function handTile(id){
  let h = hand.get(id);
  if (!h){ h = newState({ id, t: typeOf(id), ...makeTileMesh(typeOf(id), true) }); h.g.visible = false; hscene.add(h.g); hand.set(id, h); }
  return h;
}

/* ---------- poses ---------- */
function seatXZ(s, u, v){ const a = s * 90 * DEG; return [u * Math.cos(a) + v * Math.sin(a), -u * Math.sin(a) + v * Math.cos(a)]; }
function pose(s, u, v, y, rx, yawExtra = 0, sc = 1, jit = 0){
  const [x, z] = seatXZ(s, u, v);
  return { x: x + (rand(jit * 3.1) - .5) * .028, y, z: z + (rand(jit * 5.7) - .5) * .05, rx, ry: s * 90 * DEG + yawExtra + (rand(jit * 1.3) - .5) * 2.2 * DEG, rz: 0, sc };
}
const LIE = TH / 2, STAND = TL / 2, UP = 90 * DEG, DOWN = 180 * DEG;
const SIDE_ORDER = [0, 3, 2, 1]; // walls clockwise from yours: you, left, top, right
/* the table, laid out so a beginner can read it. Each seat throws into its own grid of six directly in front of it, in the
   order thrown: the first row nearest the centre, left to right as that player sees it, three rows deep, on a felt patch in the
   seat's colour. The grids sit just off centre (DOFF) so their corners clear each other. Behind each grid the wall (drawn a
   little small, it is only the supply), then that player's row: hidden tiles standing, sets lying face up at its right end.
   Your own sets lie on the near edge of the cloth, to the right, beside your rack. */
const DS = 1.55, DCOLS = 6, DSTEP = TW * 1.02 * DS, DROW = TL * DS + .06, DOFF = .9, DOUT = 10.55, DIN = DOUT - 3 * DROW;
const WS = .86, WALL_V = 11.25, HAND_V = 12.75, ROW_V = 12.51, MS = .9, PATCH_M = .12;
function discardSlot(i, n){
  const rows = Math.max(3, Math.ceil(n / DCOLS)), k = rows > 3 ? 3 / rows : 1; // a very long hand packs a fourth row into the same space
  const row = Math.floor(i / DCOLS), col = i % DCOLS;
  return { u: DOFF + (col - (DCOLS - 1) / 2) * DSTEP * k, v: DIN + TL * DS * k / 2 + row * DROW * k, s: DS * k };
}
let narrow = false; // a tall phone: the frame ends just past the side players' melds
function wallPose(g, level, jit){
  const side = SIDE_ORDER[Math.floor(g / 18)], j = g % 18, v = narrow && side % 2 ? 12.1 : WALL_V;
  return pose(side, WALL_V + .26 - j * 1.03 * WS, v, (LIE + level * (TH + .004)) * WS, DOWN, 0, WS, jit);
}
function slotStack(k, dealer, handNo){
  const g0 = SIDE_ORDER.indexOf(dealer) * 18 + 3 + (handNo * 5) % 11;
  return { g: (g0 + Math.floor(k / 2)) % 72, top: k % 2 === 0 };
}

/* ---------- hand layout (rack) ---------- */
const HAND_GAP = .62, HSTEP = 1.04, LEAN = 13 * DEG;
let handLayout = { rows: 1, width: 15.6 };
/* your sets stand on the rack to the right of your hand, a little smaller and apart, face to you: rackSetW is the room they take */
let rackSetW = 0; const RS_SC = .86, RS_STEP = HSTEP * RS_SC, RS_GAP = .85, RS_SEP = .3;
function handSlots(n, loose){
  // returns [{x, y, z, row}] for n tiles; the last `loose` tiles (a fresh draw, or tiles not yet placed) sit apart on the right
  loose = +loose || 0; const out = [], first = n - loose;
  if (rows === 1){
    const w = (n - 1) * HSTEP + (loose && first > 0 ? HAND_GAP : 0);
    for (let i = 0; i < n; i++) out.push({ x: -w / 2 + i * HSTEP + (loose && first > 0 && i >= first ? HAND_GAP : 0), z: 0, row: 0 });
  } else {
    // two rows: the back row takes the first tiles, the front row the rest, the new tile and your sets, the two about as wide
    const top = Math.max(0, Math.min(first, Math.ceil((n * HSTEP + (loose ? HAND_GAP : 0) + rackSetW) / 2 / HSTEP)));
    for (let i = 0; i < n; i++){
      const r = i < top ? 0 : 1, k = r ? i - top : i, cnt = r ? n - top : top, gap = r && loose && first > top;
      const w = (cnt - 1) * HSTEP + (gap ? HAND_GAP : 0) - (r ? 0 : 0);
      out.push({ x: -w / 2 + k * HSTEP + (gap && i >= first ? HAND_GAP : 0), z: r ? 0 : -1.3, row: r });
    }
  }
  for (const o of out){ o.y = (o.row === 0 && rows === 2 ? .98 : 0) + .26 + Math.cos(LEAN) * STAND + .01; if (o.row === rows - 1) o.x -= rackSetW / 2; }
  return out;
}
function layoutRack(){
  for (const b of rackBars){ rackGroup.remove(b); b.geometry.dispose(); }
  rackBars = [];
  const len = rows === 1 ? 16.4 : 8.9;
  if (rackGlow) rackGlow.scale.set(len * 1.04, 1.4, 1);
  const a = rackBar(len); rackGroup.add(a); rackBars.push(a);
  if (rows === 2){ const b = rackBar(len); b.position.set(0, .98, -1.3); const riser = new T3.Mesh(roundedBox(len, .98, 1.2, 2, .06), M.rack); riser.position.set(0, .49, -1.3); riser.castShadow = riser.receiveShadow = true; rackGroup.add(riser); rackBars.push(riser); rackGroup.add(b); rackBars.push(b); }
  rackGroup.traverse(dress);
}

/* ---------- motion: authored tweens ----------
   Every move is a short, timed tween with a fixed ease: no springs, no overshoot, no wobble. A path is one of
   'line'   straight, eased in and out (small nudges, re-sorts, the wall settling)
   'lift'   straight over the cloth with a low hump, turning on the way (a throw, a claim, a hand laid open)
   'under'  sinks into the table where it is and rises where it goes, like an automatic table (to or from the wall)
   'sink'   down into the table and stays there (the tiles being washed)
   A tile that is retargeted mid-move starts its new tween from where it is. Anything that sets o.tgt directly
   (a drag, a hover) is followed with an exponential ease that never passes its mark. */
const Y_UNDER = -1.25, RACK_DROP = 2.7;
const EASE = {
  io: u => u < .5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2,
  out: u => 1 - Math.pow(1 - u, 3),
  soft: u => 1 - Math.pow(1 - u, 2),
  in: u => u * u
};
const tq = new T3.Quaternion(), tq2 = new T3.Quaternion();
function quatOf(rx, ry, rz, q){ tmpE.set(rx, ry, rz, 'YXZ'); return q.setFromEuler(tmpE); }
function setTarget(o, p, opts = {}){
  const prev = o.tgt;
  o.tgt = p; o.active = true;
  // unwrap angles so a tile turns the short way round
  for (const k of ['rx', 'ry', 'rz']){ const cur = o.rot[k === 'rx' ? 'x' : k === 'ry' ? 'y' : 'z']; p[k] += Math.round((cur - p[k]) / (2 * Math.PI)) * 2 * Math.PI; }
  o.landSnd = opts.snd || null;
  o.wait = opts.wait || 0;
  o.via = null;
  if (!prev && !opts.keepPos){ o.tw = null; snap(o); wake(); return; }
  const rm = reduced(), d = Math.hypot(p.x - o.pos.x, p.y - o.pos.y, p.z - o.pos.z);
  let path = opts.path || (opts.arc || opts.hop ? 'lift' : 'line');
  if (o.pos.y < -.05 && p.y >= 0) path = 'under'; // it is hidden under the cloth: it can only come up where it goes
  const flips = Math.cos(o.rot.x) * Math.cos(p.rx) < -.3 || Math.abs(Math.cos(o.rot.x) - Math.cos(p.rx)) > .6; // turning over, or standing up / lying down
  if (path === 'lift' && !flips && !opts.lift && Math.hypot(p.x - o.pos.x, p.z - o.pos.z) < 1) path = 'line'; // a small step (a tile raised, a lifted discard) just moves
  let lift = opts.lift != null ? opts.lift : path === 'lift' ? Math.min(1, .3 + d * .045) : 0;
  if (flips && path !== 'under' && path !== 'sink') lift = Math.max(lift, .55); // room to turn without cutting the cloth
  let dur = opts.dur || (path === 'line' ? Math.min(.3, .16 + d * .025) : path === 'lift' ? Math.min(.38, .25 + d * .012) : path === 'sink' ? .22 : 0);
  const tw = { path, t: 0, ease: opts.ease || (path === 'sink' ? 'in' : 'io'), p0: o.pos.clone(), q0: quatOf(o.rot.x, o.rot.y, o.rot.z, new T3.Quaternion()), s0: o.sc, lift: rm && path !== 'arch' ? Math.min(lift, .6) : lift, rEnd: opts.rEnd || .8 };
  tw.hz = opts.humpZ || 0;
  if (path === 'under' || path === 'swap'){
    // under: down into the cloth here, up there. swap: shrinks away here, grows in there (a hand laid open)
    tw.ts = path === 'swap' ? (o.g.visible && o.sc > .05 ? (opts.sinkDur || .14) : 0) : o.pos.y < -.05 || !o.g.visible ? 0 : (opts.sinkDur || .16); tw.th = opts.dwell || 0; tw.tr = opts.riseDur || (path === 'swap' ? .3 : .24);
    dur = tw.ts + tw.th + tw.tr;
  }
  if (rm){ dur *= .6; if (tw.th) tw.th *= .3; }
  tw.dur = Math.max(.05, path === 'under' || path === 'swap' ? tw.ts + tw.th + tw.tr : dur);
  o.tw = tw;
  wake();
}
function snap(o){
  const p = o.tgt; o.pos.set(p.x, p.y, p.z); o.rot.set(p.rx, p.ry, p.rz); o.sc = p.sc; o.vel.set(0, 0, 0); o.rvel.set(0, 0, 0); o.sv = 0; o.via = null; o.vias = null; o.tw = null; apply(o);
}
function apply(o){
  o.g.position.copy(o.pos); o.g.rotation.set(o.rot.x, o.rot.y, o.rot.z, 'YXZ'); o.g.scale.setScalar(o.sc);
  if (o.fx){ // a press or a shake, added on top of where the tile is
    const f = o.fx, u = Math.min(1, f.t / f.dur);
    if (f.kind === 'shake') o.g.position.x += Math.sin(u * Math.PI * 4) * (1 - u) * .07;
    else o.g.position.y += Math.sin(u * Math.PI) * .09;
  }
  o.g.updateMatrix();
  if (o.shadow){
    tableTilesDirty = true;
    const show = o.g.visible && o.tgt && o.tgt.y < 1.0 && o.pos.y < 3 && o.pos.y > .2;
    o.shadow.visible = !!show;
    if (show){
      const standing = Math.abs(Math.cos(o.rot.x)) < .5;
      const lift = Math.max(0, o.pos.y - (standing ? STAND : LIE));
      o.shadow.position.set(o.pos.x + lift * .32, .006, o.pos.z + lift * .22); o.shadow.rotation.set(-Math.PI / 2, o.rot.y, 0, 'YXZ');
      o.shadow.scale.set(o.sc * 1.0, o.sc * (standing ? .62 : 1), 1);
      o.shadow.visible = lift < 2.6;
      o.shadow.scale.multiplyScalar(lift < .9 ? 1 + lift * .3 : 1.27 * (2.6 - lift) / 1.7); // grows in as a tile comes down, never pops
      o.shadow.updateMatrix();
    }
  } else rackTilesDirty = true;
}
let landClock = 0;
function landed(o){
  const k = o.landSnd; o.landSnd = null; if (!k) return;
  const now = performance.now(); if (now - landClock > 28){ snd(k); landClock = now; }
  if (k === 'kong' && !reduced()){ settleV -= .25; flick = .6; } // only a kong gets a touch of weight; a pung or chow lands on its sound alone
}
function handOver(o){ // your tile leaves the rack: the table takes it over where it is on the screen
  const pm = o.pendingMain, h = hand.get(o.id); o.pendingMain = null;
  if (h && h.g.visible){ fromHandToMain(h, o); rackTilesDirty = true; h.g.visible = false; h.active = false; h.tgt = null; h.tw = null; }
  o.g.visible = !pm.hide; o.tgt = null; o.where = 'main'; o.zone = pm.zone;
  setTarget(o, pm.pose, pm.opts);
}
function step(o, dt){
  if (!o.active) return false;
  if (o.wait > 0){ o.wait -= dt; return true; }
  if (o.pendingMain){ handOver(o); labelsDirty = true; }
  const t = o.tgt; let moving = false;
  if (o.fx){ o.fx.t += dt; if (o.fx.t >= o.fx.dur) o.fx = null; moving = true; }
  const tw = o.tw;
  if (tw && t){
    tw.t += dt; const u = Math.min(1, tw.t / tw.dur);
    if (tw.path === 'arch'){
      // up out of the row, across above it, down into place: a tile that passes others never goes through them
      const D = tw.dur, a = Math.min(1, tw.t / (D * .3)), m = EASE.io(Math.min(1, Math.max(0, (tw.t - D * .3) / (D * .4)))), d = Math.min(1, Math.max(0, (tw.t - D * .7) / (D * .3)));
      const up = EASE.io(a) * (1 - EASE.io(d)), p0 = tw.p0;
      o.pos.set(p0.x + (t.x - p0.x) * m, p0.y + (t.y - p0.y) * m + tw.lift * up, p0.z + (t.z - p0.z) * m);
      tq.copy(tw.q0).slerp(quatOf(t.rx, t.ry, t.rz, tq2), m); tmpE.setFromQuaternion(tq, 'YXZ'); o.rot.set(tmpE.x, tmpE.y, tmpE.z);
      o.sc = tw.s0 + (t.sc - tw.s0) * m;
    } else if (tw.path === 'swap'){
      const ts = tw.ts, rise0 = ts + tw.th;
      if (tw.t < ts){ o.sc = tw.s0 * (1 - EASE.in(tw.t / ts)); }
      else if (tw.t < rise0){ o.sc = .001; o.pos.set(t.x, t.y, t.z); o.rot.set(t.rx, t.ry, t.rz); }
      else { const k = EASE.out(Math.min(1, (tw.t - rise0) / tw.tr)); o.pos.set(t.x, t.y - .25 * (1 - k), t.z); o.rot.set(t.rx, t.ry, t.rz); o.sc = Math.max(.001, t.sc * k); }
    } else if (tw.path === 'under'){
      const ts = tw.ts, tr = tw.tr, rise0 = ts + tw.th;
      if (tw.t < ts){ const k = EASE.in(tw.t / ts); o.pos.set(tw.p0.x, tw.p0.y + (Y_UNDER - tw.p0.y) * k, tw.p0.z); }
      else if (tw.t < rise0){ o.pos.set(t.x, Y_UNDER, t.z); o.rot.set(t.rx, t.ry, t.rz); o.sc = t.sc; }
      else { const k = EASE.out(Math.min(1, (tw.t - rise0) / tr)); o.pos.set(t.x, Y_UNDER + (t.y - Y_UNDER) * k, t.z); o.rot.set(t.rx, t.ry, t.rz); o.sc = t.sc; }
    } else {
      const e = EASE[tw.ease](u), p0 = tw.p0;
      o.pos.set(p0.x + (t.x - p0.x) * e, p0.y + (t.y - p0.y) * e + tw.lift * 4 * e * (1 - e), p0.z + (t.z - p0.z) * e + tw.hz * 4 * e * (1 - e));
      const er = EASE[tw.ease](Math.min(1, u / tw.rEnd));
      tq.copy(tw.q0).slerp(quatOf(t.rx, t.ry, t.rz, tq2), er); tmpE.setFromQuaternion(tq, 'YXZ'); o.rot.set(tmpE.x, tmpE.y, tmpE.z);
      o.sc = tw.s0 + (t.sc - tw.s0) * e;
    }
    if (u >= 1){ snap(o); landed(o); labelsDirty = true; if (o.hideAfter){ o.hideAfter = false; o.g.visible = false; o.tgt = null; } } else moving = true;
  } else if (t){
    // following a target set directly (a drag, a hover): ease toward it, never past it
    const k = 1 - Math.exp(-dt * (drag && drag.id === o.id ? 26 : 18));
    o.pos.x += (t.x - o.pos.x) * k; o.pos.y += (t.y - o.pos.y) * k; o.pos.z += (t.z - o.pos.z) * k;
    o.rot.x += (t.rx - o.rot.x) * k; o.rot.y += (t.ry - o.rot.y) * k; o.rot.z += (t.rz - o.rot.z) * k; o.sc += (t.sc - o.sc) * k;
    const err = Math.abs(t.x - o.pos.x) + Math.abs(t.y - o.pos.y) + Math.abs(t.z - o.pos.z) + Math.abs(t.rx - o.rot.x) + Math.abs(t.ry - o.rot.y) + Math.abs(t.rz - o.rot.z) + Math.abs(t.sc - o.sc);
    if (err > .001) moving = true; else { o.pos.set(t.x, t.y, t.z); o.rot.set(t.rx, t.ry, t.rz); o.sc = t.sc; if (o.landSnd) landed(o); }
  }
  apply(o);
  if (!moving){ o.active = false; return false; }
  return true;
}

/* ---------- whose turn, the newest throw, the win: marks on the table ----------
   The seat to play: its plaque glows (two gentle pulses when the turn arrives, then steady) and the others dim; its felt
   patch brightens; a brass chevron by the marker turns to point at it; on your turn the ledge before your rack lights.
   All flat, unlit and shadowless: nothing here adds a shadow caster or a lit draw, and none of it keeps the frame running. */
const TFX = { glow: -1, point: -1, g: [0, 0, 0, 0], any: 0, anyT: 0, pulse0: -1e9, pulse: 0, ang: 0, angT: 0, pa: 0, paT: 0 };
let swell = 0, swellT = 0;
function setTurnFx(glow, point){
  if (glow !== TFX.glow){ TFX.glow = glow; if (glow >= 0 && tier > 0 && !reduced()) TFX.pulse0 = performance.now(); }
  TFX.anyT = glow >= 0 ? 1 : 0;
  if (point >= 0){
    const a = point * 90 * DEG; if (TFX.point < 0 || TFX.pa < .02){ TFX.ang = a; } // appears already pointing the right way
    TFX.angT = a + Math.round((TFX.ang - a) / (2 * Math.PI)) * 2 * Math.PI;
  }
  TFX.point = point; TFX.paT = point >= 0 ? 1 : 0;
  wake(true);
}
function plaqueLight(s){
  const P = plaques[s]; if (!P || !P.mat) return;
  const g = TFX.g[s], base = s === 0 ? .05 : .3, top = s === 0 ? .3 : .8, dim = 1 - .4 * TFX.any * (1 - g);
  P.mat.emissiveIntensity = (base + (top - base) * g + TFX.pulse * g * (s === 0 ? .22 : .35)) * dim;
  P.mat.color.setScalar(dim);
}
function boardFx(dt, now){
  let busy = false;
  const ease = (v, t, k) => { const d = t - v; if (Math.abs(d) < .004) return t; busy = true; return v + d * Math.min(1, dt * k); };
  const game = mode === 'game' && S && S.mode !== 'lesson';
  // plaques and patches
  const pt = (now - TFX.pulse0) / 1000, pulse = pt >= 0 && pt < 2.4 ? .5 - .5 * Math.cos(pt / 1.2 * 2 * Math.PI) : 0;
  if (pulse || TFX.pulse){ busy = true; }
  TFX.pulse = pulse; TFX.any = ease(TFX.any, TFX.anyT, 6);
  for (let s = 0; s < 4; s++){
    TFX.g[s] = ease(TFX.g[s], s === TFX.glow ? 1 : 0, 6); plaqueLight(s);
    const m = patches[s]; if (m){ m.visible = game && dealPhase === 0; m.material.opacity = PATCH_A + .13 * TFX.g[s] + .05 * pulse * TFX.g[s]; }
  }
  // the chevron
  if (pointer){
    TFX.pa = ease(TFX.pa, game && dealPhase === 0 ? TFX.paT : 0, 7);
    if (Math.abs(TFX.angT - TFX.ang) > .002){ busy = true; TFX.ang += (TFX.angT - TFX.ang) * Math.min(1, dt * (reduced() ? 30 : 9)); } else TFX.ang = TFX.angT;
    pointer.visible = TFX.pa > .01; pointer.rotation.y = TFX.ang; pointer.userData.m.material.opacity = .92 * TFX.pa;
    const sc = 1 + .12 * pulse; pointer.scale.set(sc, 1, sc);
  }
  // the ledge before your rack, and the rack's wood, warm up on your turn
  if (rackGlow){ const a = warm * .85; rackGlow.visible = a > .01 && handH > 0; rackGlow.material.opacity = a; M.rack.emissive.setRGB(.34 * warm, .16 * warm, .04 * warm); }
  // the wall a lesson asks you to tap: a gold frame on the cloth round it, breathing gently
  { const on = hotIds.size && mode === 'game' && S && S.mode === 'lesson';
    if (on){
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, any = false;
      for (const id of hotIds){ const o = tiles[id]; if (!o || !o.g.visible || !o.tgt || o.tw) continue; any = true; const hx = TW * o.tgt.sc / 2, hz = TL * o.tgt.sc / 2; x0 = Math.min(x0, o.tgt.x - hx); x1 = Math.max(x1, o.tgt.x + hx); z0 = Math.min(z0, o.tgt.z - hz); z1 = Math.max(z1, o.tgt.z + hz); }
      if (any){
        const k = [x0, x1, z0, z1].map(v => v.toFixed(2)).join();
        if (!hotMark){ hotMark = new T3.Mesh(new T3.BufferGeometry(), new T3.MeshBasicMaterial({ color: 0xF2CF74, transparent: true, opacity: .9, depthWrite: false })); hotMark.rotation.x = -Math.PI / 2; scene.add(hotMark); }
        if (hotMark.userData.k !== k){ hotMark.userData.k = k; const w = x1 - x0 + .5, d = z1 - z0 + .5, sh = rrect(w + .56, d + .56, .34); sh.holes.push(rrect(w, d, .18)); hotMark.geometry.dispose(); hotMark.geometry = new T3.ShapeGeometry(sh, 4); hotMark.position.set((x0 + x1) / 2, .006, (z0 + z1) / 2); }
        // Keep the cue bright and let the whole table sleep between taps on Low.
        hotMark.visible = true;
        if (!tier || reduced()) hotMark.material.opacity = 1;
        else { hotMark.material.opacity = .65 + .35 * (.5 + .5 * Math.sin(now / 260)); busy = true; }
      } else if (hotMark) hotMark.visible = false;
    } else if (hotMark && hotMark.visible){ hotMark.visible = false; busy = true; }
  }
  // the ring round the newest throw, once it has come to rest
  if (newRing){
    const ld = game || (S && S.mode === 'lesson') ? S.lastDiscard : null, o = ld && mode === 'game' && S.turn !== -1 ? tiles[ld.id] : null;
    const show = !!(o && o.g.visible && !flying(o.id) && o.zone === 'disc');
    newRing.visible = show;
    if (show && newRing.userData.from !== ld.from){ newRing.userData.from = ld.from; newRing.material.color.set(SEAT[ld.from] ? SEAT[ld.from].bright : 0xF2CF74); } // the ring takes the thrower's colour
    if (show){ newRing.position.set(o.pos.x, .007, o.pos.z); newRing.rotation.set(-Math.PI / 2, o.rot.y, 0, 'YXZ'); newRing.scale.setScalar(o.sc); }
  }
  // the lamp swells a little while a winning hand is shown
  { const was = swell; swell = ease(swell, swellT, 2.2); if (swell !== was || (swell && !flick)){ spot.intensity = KEY_T * (1 + flick * .22 + swell * .3); if (!flick) spot.color.copy(lampCol).lerp(warmCol, swell * .45); } }
  return busy;
}
/* Reuse the full-exposure 3D portraits from the score card. A single screen-space
   tray stays sharp even when the table below it is rendered at reduced resolution. */
async function winBeat(){
  if (!ok || mode !== 'game' || window.TW_fast || !S || !S.groups) return;
  const groups = S.groups.filter(g => g.ids.length);
  if (!groups.length) return;
  const stage = document.createElement('div');
  stage.className = 'win-stage';
  // The space between sets is a quarter tile. Include it when fitting long hands with Kongs.
  const units = groups.reduce((n, g) => n + g.ids.length, 0) + (groups.length - 1) * .25;
  stage.style.setProperty('--units', units);
  stage.innerHTML = '<div class="win-tray">' + groups.map(g =>
    '<div>' + g.ids.map(id => tileHTML(typeOf(id), winMark && id === winMark.id ? 'winning' : '')).join('') + '</div>'
  ).join('') + '</div>';
  $('#strokes').prepend(stage);
  try { await pause(1900); } finally { leave(stage); }
}

/* ---------- camera ---------- */
let playX = 9.75, playZ = 11.4, frameKey = '', lessonKey = '', pushZoom = .14, push = 0, pushV = 0, pushT = 0, pushX = 0, pushZ = 0, tableView = false;
const cv = { R: 70, tilt: 20 * DEG, tx: 0, tz: 0 }, ct = { R: 70, tilt: 20 * DEG, tx: 0, tz: 0 }, cvV = { R: 0, tilt: 0, tx: 0, tz: 0 };
function placeCam(c, R, tx, tz, ox = 0, oz = 0, tilt = cv.tilt){ c.position.set(tx + ox, R * Math.cos(tilt), tz + R * Math.sin(tilt) + oz); c.lookAt(tx, 0, tz); c.updateMatrixWorld(); }
/* what the camera must show: a set of points, and how much of the screen they may use. The camera always draws the whole
   canvas; the rack, the strip under the rail and the HUD bands are kept clear by margins, so when one of them changes size
   the camera eases to its new frame instead of the picture jumping. */
const box = (x0, x1, z0, z1, y1 = .8) => { const out = []; for (const x of [x0, x1]) for (const z of [z0, z1]) for (const y of [0, y1]) out.push([x, y, z]); return out; };
let lessonPts = null, lessonTop = 0, lessonAt = 0;
function frameBox(aspect){ // in table view a phone zooms onto the four discard grids
  const portrait = aspect < .9;
  if (mode !== 'game') return { pts: box(-14.7, 14.7, -14.7, 14.7), fx: portrait ? 1.32 : .7, yt: portrait ? 1.32 : .7, yb: portrait ? -1.32 : -.7, tilt: portrait ? 44 : aspect > 1.9 ? 60 : 58, home: true };
  if (S && S.mode === 'lesson'){
    // the lesson's own frame: its tiles, under the lesson card, nearly from above
    let pts = box(-6, 6, -1, 5);
    if (lessonPts && lessonPts.length){ // the outermost corners in every direction: enough to frame them exactly, few enough to be quick
      const keep = new Set();
      for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) for (const c of [-1, 0, 1]){ if (!a && !b && !c) continue; let best = null, bv = -1e9; for (const q of lessonPts){ const v = a * q[0] + b * q[1] * 2 + c * q[2]; if (v > bv){ bv = v; best = q; } } keep.add(best); }
      pts = [...keep];
    }
    // The draw wall and the ring around a throw extend beyond the tiles' faces.
    const ringSpace = portrait && S.players[0].hand.length;
    return { pts, fx: ringSpace ? .84 : .94, top: lessonTop, bot: 10, tilt: portrait ? 9 : 30, cx: true };
  }
  if (tableView) return portrait ? { pts: box(-7.75, 7.75, -7.75, 7.75), tilt: .5 } : { pts: box(-10.2, 10.2, -10.2, 10.2), fx: .98, tilt: .5 };
  if (portrait) return { pts: box(-playX, playX, -15.6, aspect > .7 ? Math.max(playZ, 14.4) : playZ), tilt: 13, top: 50 }; // a phone: as wide as the played tiles reach; a tablet held upright has room for your plaque above the rack
  // a wider screen shows the whole table, every plaque on it, under the hand pill at the top; the camera height is the one
  // that shows the discards biggest
  return { pts: box(-14.75, 14.75, -14.75, 14.75, 1.9), tilt: [34, 50], top: 50, bot: 4 };
}
// Resizing and starting a hand can request the same fit repeatedly. Only the
// projection search is cached. Apply the target and any requested snap each time.
const cameraFits = new Map();
function fitCamera(snapNow = true){
  const usable = Math.max(1, H - handH - stripH), aspect = W / usable, b = frameBox(aspect);
  narrow = mode === 'game' && aspect < .9;
  const key = JSON.stringify([W, H, handH, stripH, b]);
  let pick = cameraFits.get(key);
  if (!pick){
    pick = solveCamera(b);
    if (cameraFits.size >= 8) cameraFits.delete(cameraFits.keys().next().value);
    cameraFits.set(key, pick);
  }
  Object.assign(ct, { R: pick.R, tilt: pick.tilt, tx: pick.tx, tz: pick.tz }); if (snapNow){ Object.assign(cv, ct); cvV.R = cvV.tilt = cvV.tx = cvV.tz = 0; }
  cam.aspect = W / H; cam.clearViewOffset(); cam.updateProjectionMatrix();
  updateCam(); wake();
}
function solveCamera(b){
  const test = new T3.PerspectiveCamera(28, W / H, 1, 600); test.updateProjectionMatrix();
  const yb0 = b.home ? b.yb : -1 + 2 * (handH + stripH + (b.bot || 0)) / H, yt0 = b.home ? b.yt : 1 - 2 * (b.top || 0) / H, fx = b.fx || 1;
  const pts = b.pts.map(p => new T3.Vector3(p[0], p[1], p[2]));
  // The fit search tries thousands of positions at each tilt. Project its fixed points
  // directly along the camera's right, up and depth axes instead of rebuilding matrices.
  const fxCam = test.projectionMatrix.elements[0], fyCam = test.projectionMatrix.elements[5];
  const fit = tilt => {
    const sin = Math.sin(tilt), cos = Math.cos(tilt);
    const points = pts.map(p => ({ x: p.x, up: p.y * sin - p.z * cos, along: p.y * cos + p.z * sin }));
    // The projected height is independent of tx, so center vertically once,
    // then horizontally. Each search only needs the bounds on its own axis.
    const bounds = (R, tx, tz, horizontal) => {
      let min = 9, max = -9;
      const depth = R + tz * sin;
      for (const p of points){
        const v = (horizontal ? fxCam * (p.x - tx) : fyCam * (p.up + tz * cos)) / (depth - p.along);
        min = Math.min(min, v); max = Math.max(max, v);
      }
      return { min, max };
    };
    let lo = 8, hi = 500, best = null;
    for (let i = 0; i < 32; i++){
      const R = (lo + hi) / 2;
      let a = -40, c = 40;
      for (let j = 0; j < 22; j++){
        const m = (a + c) / 2, y = bounds(R, 0, m, false);
        if ((y.min + y.max) / 2 < (yb0 + yt0) / 2) a = m; else c = m;
      }
      const tz = (a + c) / 2;
      let tx = 0;
      if (b.cx){
        a = -30; c = 30;
        for (let j = 0; j < 20; j++){
          const m = (a + c) / 2, x = bounds(R, m, tz, true);
          if ((x.min + x.max) / 2 > 0) a = m; else c = m;
        }
        tx = (a + c) / 2;
      }
      const x = bounds(R, tx, tz, true), y = bounds(R, tx, tz, false);
      const ok = x.min >= -fx && x.max <= fx && y.min >= yb0 && y.max <= yt0;
      if (ok){ hi = R; best = { R, tx, tz }; } else lo = R;
    }
    return best || { R: hi, tx: 0, tz: 0 };
  };
  let pick;
  if (Array.isArray(b.tilt)){
    // the camera height that shows a tile in the far and the near discards biggest
    const far = new T3.Vector3(0, .5, -7.4), near = new T3.Vector3(0, .5, 7.4), a = new T3.Vector3(), c = new T3.Vector3();
    const area = (f, tilt, o) => { placeCam(test, f.R, f.tx, f.tz, 0, 0, tilt); a.copy(o).project(test); c.copy(o).add(new T3.Vector3(1, 0, 1.33)).project(test); return Math.abs((c.x - a.x) * (c.y - a.y)); };
    let bestS = -1;
    for (let t = b.tilt[0]; t <= b.tilt[1]; t += 2){ const f = fit(t * DEG), sc = Math.sqrt(area(f, t * DEG, far) * area(f, t * DEG, near)); if (sc > bestS){ bestS = sc; pick = Object.assign({ tilt: t * DEG }, f); } }
  } else pick = Object.assign({ tilt: b.tilt * DEG }, fit(b.tilt * DEG));
  return pick;
}
function setTableView(on){ on = !!on; if (on === tableView || mode !== 'game') return tableView; tableView = on; fitCamera(false); return on; }
/* looking around: off by default. A tap on a seat's plaque (or keys 1 2 3) glides to that seat's discards; a drag on empty felt
   turns the view within limits; the wheel or a pinch zooms within limits; a double tap, key 0 or My seat comes back. The rack is
   drawn by its own camera, so no view can lose it, and the tilt never passes 52 degrees, so the view never goes under the table. */
const LOOK0 = { yaw: 0, tilt: 0, zoom: 1, px: 0, pz: 0 };
const look = Object.assign({}, LOOK0), lookT = Object.assign({}, LOOK0), lookV = { yaw: 0, tilt: 0, zoom: 0, px: 0, pz: 0 };
let lookSeat = 0, orbit = null, lastTapAt = 0, lastTapXY = null;
const clampLook = () => {
  lookT.yaw = Math.max(-.7, Math.min(.7, lookT.yaw)); lookT.zoom = Math.max(.5, Math.min(1.12, lookT.zoom));
  const base = ct.tilt; lookT.tilt = Math.max(-base + .5 * DEG, Math.min(52 * DEG - base, lookT.tilt));
};
function lookAtSeat(pi){
  if (mode !== 'game' || !S) return;
  if (pi === 0 || pi == null || pi === lookSeat){ lookHome(); return; }
  const [x, z] = seatXZ(pi, 0, 5.4);
  Object.assign(lookT, { yaw: 0, tilt: (narrow ? 2 : 10) * DEG - ct.tilt, zoom: narrow ? .74 : .6, px: x - ct.tx, pz: z - ct.tz });
  if (narrow){ lookT.px *= .55; }
  lookSeat = pi; clampLook(); wake(); lookChanged();
}
function lookHome(){ Object.assign(lookT, LOOK0); lookSeat = 0; wake(); lookChanged(); }
const lookAway = () => Math.abs(lookT.yaw) > .02 || Math.abs(lookT.tilt) > .01 || Math.abs(lookT.zoom - 1) > .02 || Math.abs(lookT.px) + Math.abs(lookT.pz) > .05;
function lookChanged(){ if (typeof onLook === 'function') onLook(lookAway(), lookSeat); }
// The illustrated title covers the table. Only Collection previews reveal it.
const coveredHome = () => mode === 'home' && !document.body.classList.contains('peeking');
let homeWarmed = false, homeYaw = 0;
function updateCam(){
  const g = mode === 'game';
  const R = cv.R * (1 - pushZoom * push) * (g ? look.zoom : 1), tilt = cv.tilt + (g ? look.tilt : 0), yaw = (g ? look.yaw : 0) + homeYaw;
  const tx = cv.tx + pushX * push + (g ? look.px : 0), tz = cv.tz + pushZ * push + (mode === 'home' ? (W < H ? 3.5 : 2.4) : 0) + (g ? look.pz : 0);
  const oz = R * Math.sin(tilt);
  cam.position.set(tx + oz * Math.sin(yaw) + par.x, R * Math.cos(tilt), tz + oz * Math.cos(yaw) + par.z);
  cam.lookAt(tx, 0, tz); cam.updateMatrixWorld();
  if (scene.fog){ scene.fog.near = R + 45; scene.fog.far = R + 175; } // only the room past the table falls into the dark
}
function fitHand(){
  if (!handH){ return; }
  hcam.aspect = W / handH; hcam.fov = Math.min(22, Math.max(2.5, 2 * Math.atan(Math.tan(13 * DEG) / hcam.aspect) / DEG));
  const fovR = hcam.fov * DEG, needW = (rows === 1 ? 16.6 : 9.2), needH = rows === 1 ? 2.45 : 4.1;
  const d = Math.max(needW / (2 * Math.tan(fovR / 2) * hcam.aspect), needH / (2 * Math.tan(fovR / 2))) / .97;
  const el = 31 * DEG, cy = rows === 1 ? .92 : 1.45, cz = rows === 1 ? .1 : -.55;
  hcam.position.set(0, cy + d * Math.sin(el), cz + d * Math.cos(el)); hcam.lookAt(0, cy, cz);
  hcam.setViewOffset(W, handH, 0, -(H - handH), W, H); hcam.updateProjectionMatrix(); hcam.updateMatrixWorld();
}

/* ---------- resizing ---------- */
function computeHandH(){
  if (mode !== 'game'){ handH = 0; stripH = 0; rows = 1; return; }
  // a lesson step with nothing on your rack gives the rack's space to the table (once the last tile has left it)
  if (S && S.mode === 'lesson' && !S.players[0].hand.length && ![...hand.values()].some(h => h.g.visible)){ handH = 0; stripH = W < 720 ? 98 : 58; rows = 1; return; }
  const big = typeof settings !== 'undefined' && settings.big;
  let tw = Math.min(W * .94 / 15.9, big ? 74 : 66, H * (big ? .097 : .088)); rows = 1; // big tiles: a bigger hand, but never at the cost of a table too small to read
  if (tw < (big ? 44 : 36) && W < H){ rows = 2; tw = Math.min(W * .94 / 8.9, 56, H * .062); }
  handH = Math.round(tw * (rows === 1 ? 2.3 : 3.75));
  stripH = W < 720 ? 98 : 58; // phones: room for the coach line under the rail, so it never sits on your score plaque
}
function resize(){
  if (!renderer) return;
  if (rail) frameRoom();
  W = innerWidth; H = innerHeight;
  // Entering the lesson, changing hands and opening settings all reflow the
  // rack. Do not reallocate the GPU drawing buffer for a layout-only change.
  const ratio = Math.min(devicePixelRatio || 1, pxCap);
  renderer.getSize(tmpV2);
  if (renderer.getPixelRatio() !== ratio || tmpV2.x !== W || tmpV2.y !== H)
    renderer.setDrawingBufferSize(W, H, ratio);
  if (tableCopy && (tier || tableCopy.image.width !== canvas.width || tableCopy.image.height !== canvas.height)){
    if (lowMat.uniforms.t.value === tableCopy) lowMat.uniforms.t.value = null;
    tableCopy.dispose(); tableCopy = null; tableValid = false;
  }
  canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  const oldRows = rows, oldH = handH; computeHandH(); if (rows !== oldRows || !rackBars.length) layoutRack();
  rackGroup.visible = handH > 0; rackLedge.visible = handH > 0; rackLedge.position.z = rows === 1 ? 2.1 : 1.3;
  if (handH > 0 && !oldH && camInit && !reduced()){ rackY = -3.2; rackGroup.position.y = rackY; rackLedge.position.y = -.3 + rackY; } // the rack slides up into view
  fitCamera(!camInit); camInit = true; fitHand();
  document.documentElement.style.setProperty('--handH', handH + 'px'); document.documentElement.style.setProperty('--stripH', stripH + 'px');
  if (S && mode === 'game' && lastHandKey !== null) sync();
  invalidate(); positionLabels();
}

/* ---------- render loop: only while something moves ---------- */
// Only the rack may reuse a settled table. Any other wake, including resize,
// a changed camera, a new throw or WebGL context recovery, invalidates it.
let tableCopy = null, tableValid = false;
function wake(camOnly, rackOnly = false){
  if (!rackOnly) tableValid = false;
  if (!camOnly) shadowDirty = 2;
  needFrame = true;
  if (!running && ok){ running = true; lastT = performance.now(); requestAnimationFrame(frame); }
}
function invalidate(){ wake(); }
// On slow WebGL 2 devices an entire deal can be queued behind the first
// wall frame. Only replace intermediate poses within the same phase.
// Entering a new phase or returning control to the player always draws.
let dealFence = null, submittedPhase = 0, skippedMs = 0;
function clearDealFence(){
  if (dealFence) renderer.getContext().deleteSync(dealFence);
  dealFence = null;
}
function dealFrameReady(){
  if (!dealFence) return true;
  const gl = renderer.getContext();
  // Never wait for the GPU on the main thread. A failed or lost sync
  // object also releases the gate. Each deal phase has its own timer.
  if (dealPhase === submittedPhase && tier === 0 &&
      gl.clientWaitSync(dealFence, 0, 0) === gl.TIMEOUT_EXPIRED) return false;
  clearDealFence();
  return true;
}
function recordDealFrame(slowDeal){
  if (dealPhase && dealPhase !== 'wash' && !tier && (slowDeal || fps30) &&
      !NOGL && !glUnavailable && renderer.capabilities.isWebGL2){
    const gl = renderer.getContext();
    dealFence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    submittedPhase = dealPhase;
  }
}
function frame(now){
  // Warm the renderer once on the title, then leave the GPU asleep. This
  // includes cosmetic changes, pointer motion and returning from a match.
  if (coveredHome() && homeWarmed){
    needFrame = running = driftOnly = window.TW_busy = false;
    return;
  }
  // A Collection preview with only the camera moving never needs more than 30 fps.
  if (driftOnly && !needFrame && now - lastDraw < 31){ requestAnimationFrame(frame); return; }
  // a machine that cannot hold 60 draws an even 30 instead of a ragged 40: every other screen refresh
  // Limit the opening burst on devices already identified as slow. Waiting
  // for the automatic quality check lets whole walls of tiles queue up.
  const slowDeal = dealPhase && tier === 0 && window.TW_auto && lowGuess();
  if ((fps30 || slowDeal) && now - lastDraw < 24 && !window.TW_fast){ requestAnimationFrame(frame); return; }
  // This draw satisfies the pending wake. Only a new wake during the frame
  // or ongoing motion should request another full redraw.
  needFrame = false;
  lastDraw = now;
  // time runs by the clock: a slow frame moves everything further, nothing goes into slow motion. Eases take the whole step;
  // the springs (camera, look, push, settle) take it in pieces of a thirtieth of a second, so they stay steady
  // A wake during an input task can be later than the browser's timestamp
  // for its first animation frame. Never rewind a tile or the camera.
  now = Math.max(now, lastT);
  const raw = now - lastT, dt = Math.min(.5, raw / 1000), nsp = Math.max(1, Math.ceil(dt / .034)), ds = dt / nsp; lastT = now;
  let busy = false, rackMoving = false;
  const slow = now < slowUntil ? .32 : now < hurryUntil ? 2.6 : 1;
  // the lamp: warms up at the start, dips while a table is changed
  if (Math.abs(expo - expoT) > .002){ expo += (expoT - expo) * Math.min(1, dt * expoK); busy = true; } else expo = expoT;
  if (dipT !== dip){ const sp = dt / (dipT > dip ? .2 : .32); dip = dipT > dip ? Math.min(dipT, dip + sp) : Math.max(dipT, dip - sp); if (dip >= 1 && dipCb){ const cb = dipCb; dipCb = null; cb(); dipT = 0; } busy = true; }
  renderer.toneMappingExposure = Math.max(.02, expo * (1 - dip * .62));
  if (rackY){ shadowDirty = 2; }
  if (Math.abs(rackY) > .002){ rackY += (0 - rackY) * Math.min(1, dt * 7); rackGroup.position.y = rackY; rackLedge.position.y = -.3 + rackY; busy = true; } else if (rackY){ rackY = 0; rackGroup.position.y = 0; rackLedge.position.y = -.3; }
  if (dealerDisc && dealerDisc.position.distanceToSquared(discT) > .0004){ shadowDirty = 2; dealerDisc.position.lerp(discT, Math.min(1, dt * 3.2)); dealerDisc.position.y = .86 + Math.sin(Math.min(1, dealerDisc.position.distanceTo(discT) / 6) * Math.PI) * .8; busy = true; }
  if (flipF >= 0){ shadowDirty = 2; flipF += dt / .62; if (flipF >= .5 && flipWind != null){ marker.key = ''; flipWind = null; drawMarker(true); } if (flipF >= 1){ flipF = -1; marker.g.rotation.x = 0; marker.g.position.y = 0; } else { marker.g.rotation.x = Math.sin(flipF * Math.PI) * Math.PI / 2; marker.g.position.y = Math.sin(flipF * Math.PI) * .9; } busy = true; }
  for (const P of plaques){ if (P.flipF != null){ shadowDirty = 2; P.flipF += dt / .5; if (P.flipF >= .5 && P.wind !== P.flipTo){ P.wind = P.flipTo; P.key = ''; if (S) drawPlaque(P.s); } if (P.flipF >= 1){ P.flipF = null; P.g.rotation.x = P.tip; } else P.g.rotation.x = P.tip + Math.sin(P.flipF * Math.PI) * Math.PI / 2 * (P.s === 0 ? -1 : 1); busy = true; } }
  for (const P of plaques){ if (P.shown != null && P.shown !== P.target){ const d = P.target - P.shown, st = Math.sign(d) * Math.max(1, Math.round(Math.abs(d) * Math.min(1, dt * 7))); P.shown = Math.abs(st) >= Math.abs(d) ? P.target : P.shown + st; P.key = ''; if (P.s != null && S) drawPlaque(P.s); busy = true; } }
  const sub = window.TW_fast ? 30 : 1, h = window.TW_fast ? .016 : dt / sub * slow; // tweens are timed, so one step a frame is exact
  // lamps ease toward whoever is to play
  const lampStep = Math.min(1, dt * (tier ? 5 : 12));
  if (Math.abs(warm - warmT) > .004){
    warm += (warmT - warm) * lampStep;
    hspot.color.copy(lampCol).lerp(warmCol, warm * .55); hspot.intensity = KEY_H + warm * 1.3;
    rackMoving = true;
  }
  if (Math.abs(turnI - turnIT) > .004 || turnPos.distanceToSquared(turnPosT) > .0004){
    turnI += (turnIT - turnI) * lampStep; turnPos.lerp(turnPosT, lampStep);
    turnSpot.intensity = turnI * 1.5; turnSpot.target.position.copy(turnPos); turnSpot.position.set(turnPos.x * .8, 26, turnPos.z * .8);
    busy = true;
  }
  if (!(drag && drag.moved) && (Math.abs(cv.R - ct.R) > .01 || Math.abs(cv.tilt - ct.tilt) > .0005 || Math.abs(cv.tz - ct.tz) > .003 || Math.abs(cv.tx - ct.tx) > .003 || Math.abs(cvV.R) > .01)){
    // A slow frame while the first table loads must not consume the whole pullback from the lesson.
    const w = reduced() ? 14 : 6.2, cameraStep = Math.min(ds, .08 / nsp);
    for (let i = 0; i < nsp; i++) for (const k of ['R', 'tilt', 'tx', 'tz']){ const a = w * w * (ct[k] - cv[k]) - 2 * w * cvV[k]; cvV[k] += a * cameraStep; cv[k] += cvV[k] * cameraStep; }
    busy = true;
  } else if (!(drag && drag.moved)){ Object.assign(cv, ct); cvV.R = cvV.tilt = cvV.tx = cvV.tz = 0; }
  { let mv = false; const w = reduced() ? 16 : 7.5; for (const k in look){ const d = lookT[k] - look[k]; if (Math.abs(d) > .0004 || Math.abs(lookV[k]) > .0004){ if (orbit && (k === 'yaw' || k === 'tilt')){ look[k] = lookT[k]; lookV[k] = 0; } else { for (let i = 0; i < nsp; i++){ const a = w * w * (lookT[k] - look[k]) - 2 * w * lookV[k]; lookV[k] += a * ds; look[k] += lookV[k] * ds; } } mv = true; } else { look[k] = lookT[k]; lookV[k] = 0; } } if (mv){ busy = true; labelsDirty = true; } }
  if (Math.abs(par.x - par.tx) > .002 || Math.abs(par.z - par.tz) > .002){ const k = Math.min(1, dt * 4); par.x += (par.tx - par.x) * k; par.z += (par.tz - par.z) * k; busy = true; }
  for (let s = 0; s < sub; s++){
    for (const o of tiles){ if (o.pendingHand && readyToXfer(o, now)) doXfer(o); if (o.active) shadowDirty = 2; if (step(o, h)) busy = true; }
    for (const o of hand.values()){ if (o.active) shadowDirty = 2; if (step(o, h)) rackMoving = true; }
  }
  // camera push (held still while a tile is being dragged)
  if (!(drag && drag.moved) && (Math.abs(push - pushT) > .0004 || Math.abs(pushV) > .0004)){ for (let i = 0; i < nsp; i++){ const a = 9 * (pushT - push) - 6 * pushV; pushV += a * ds; push += pushV * ds; } busy = true; }
  for (const o of tiles) if (o.pendingHand) busy = true;
  if (fixtures(dt)){ busy = true; shadowDirty = 2; }
  if (!(drag && drag.moved) && (Math.abs(settle) > .0005 || Math.abs(settleV) > .0005)){ for (let i = 0; i < nsp; i++){ settleV += (-140 * settle - 23.7 * settleV) * ds; settle += settleV * ds; } busy = true; } else { settle = 0; settleV = 0; }
  if (flick > .004){ flick *= Math.exp(-dt * 4.5); spot.intensity = KEY_T * (1 + flick * .22 + swell * .3); spot.color.copy(lampCol).lerp(warmCol, Math.min(1, flick * .8)); busy = true; } else if (flick){ flick = 0; spot.intensity = KEY_T * (1 + swell * .3); spot.color.copy(lampCol).lerp(warmCol, swell * .45); }
  // Settle the turn light quickly on Low so it does not keep redrawing
  // the board behind the player's hand after every claim.
  if (boardFx(!tier && !swell && !swellT ? dt * 2 : dt, now)) busy = true;
  const drift = mode === 'home' && !coveredHome() && tier > 0 && !reduced() && !window.TW_fast && !document.hidden;
  { const tgt = drift ? Math.sin(now / 11000) * (W < H ? .12 : .3) : 0, d = tgt - homeYaw; if (Math.abs(d) > .0004){ homeYaw += d * Math.min(1, dt * (drift ? 3 : 2.4)); if (!drift) busy = true; } else homeYaw = tgt; }
  updateCam(); cam.position.y += settle; cam.updateMatrixWorld();
  // Advance every tween and hand transfer above, even when the previous
  // pose is still rendering. Measure intervals between actual draws.
  if (!dealFrameReady()){
    skippedMs += raw;
    window.TW_busy = true;
    requestAnimationFrame(frame);
    return;
  }
  const elapsed = raw + skippedMs;
  skippedMs = 0;
  const c0 = prof.on ? performance.now() : 0;
  rawAvg = rawAvg * .8 + Math.min(elapsed, 250) * .2; // how long frames have been taking lately (the smaller table is only for when they are slow)
  draw(busy || drift || (tier > 0 && rackMoving), rackMoving);
  busy ||= rackMoving;
  recordDealFrame(slowDeal);
  if (prof.on){ if (prof.sync){ const g = renderer.getContext(), px = new Uint8Array(4); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); } prof.frames.push({ l: prof.label, raw:elapsed, cost: performance.now() - c0, js: c0 - now }); }
  window.TW_busy = busy;
  checkFramePace(now, elapsed, busy, drift, slowDeal);
  driftOnly = drift && !busy && !needFrame;
  if (busy || needFrame || drift){ needFrame = false; requestAnimationFrame(frame); }
  else running = false;
  if (labelsDirty || busy) positionLabels();
}
function checkFramePace(now, raw, busy, drift, slowDeal){
  // hold the frame rate: give up shadow quality first, resolution last
  // judged on the middle frame of about half a second of motion, so one slow frame (a shader being built) does not count, and a slow machine is answered in a second, not ten
  // the title screen's slow drift is judged too, against 30 a second (it is drawn at 30): a phone that cannot manage that steps down before the first game
  const judged = busy || drift;
  // Don't classify deliberately paced deal frames as missed 60 Hz
  // refreshes or carry them into a measurement of the following turn.
  const at60 = busy && !fps30 && !slowDeal;
  if (judged && qAt60 !== at60){ qF = []; qAt60 = at60; }
  if (judged && !window.TW_fast && raw < 5000 && window.TW_auto !== false && now > qHold && !document.hidden){
    qF.push(raw);
    const sum = qF.reduce((a, b) => a + b, 0);
    if (qF.length >= 30 || (qF.length >= 8 && sum > 450) || (qF.length >= 3 && sum > 1500)){ // very slow frames (a second each) are answered after three, not left alone
      const mid = qF.slice().sort((a, b) => a - b)[qF.length >> 1]; qF = [];
      if (mid > (at60 ? 21 : 40)){
        // Below 15 fps, a cap alone cannot help. Give a struggling Low
        // device the smaller moving table in the current deal or claim.
        if (tier === 0 && mid > 66 && (roomOn || tableScale > .76)){
          fps30 = true; window.TW_fps30 = true; setRoom(false); setTableScale(.75); perfSave();
        } else stepDown();
        qHold = now + 700;
      }
    }
  } else if (!judged) qF = [];
}
function detectTier(){
  const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
  const mobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) < 820);
  const cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || (mobile ? 4 : 8), maxTex = renderer.capabilities.maxTextureSize;
  window.TW_gpu = gpu;
  weakGpu = isWeak(gpu); softGL = /SwiftShader|llvmpipe|Software|Basic Render/i.test(gpu);
  if (lowGuess() || maxTex < 4096) return 0;
  if (mobile) return cores >= 6 && mem >= 4 && !weakMobile(gpu) ? 1 : 0; // most phones and tablets: the Low look, sharp enough on their small screens
  if (weakGpu || /Iris|Arc|Apple GPU|Adreno \(TM\) [3-5]/i.test(gpu) && cores <= 4) return 1;
  return cores >= 8 && mem >= 8 && maxTex >= 8192 ? 2 : 1;
}
/* the graphics of an everyday phone or tablet: Mali up to the G68, Adreno below the 640, PowerVR */
const weakMobile = gpu => /Mali-(T|G[1-6]\d\b|4\d\d)|Adreno \(TM\) ([1-5]\d\d|6[0-3]\d)\b|PowerVR/i.test(gpu);
/* graphics built into the processor of an older or cheaper laptop (Intel HD and UHD, small Radeon parts) */
const isWeak = gpu => /Intel|Mali|PowerVR|Adreno|Radeon\(TM\) (R[2-5]|Vega [3-8]\b)|Radeon Graphics|AMD Radeon\(TM\) Graphics/i.test(gpu) && !/Iris|Arc/i.test(gpu);
/* a slow machine, known before the table is built: software drawing, a Chromebook, two cores or little memory */
function lowGuess(gpu){
  if (gpu == null) gpu = window.TW_gpu || '';
  const cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 8;
  return /SwiftShader|llvmpipe|Software|Basic Render|PowerVR/i.test(gpu) || /CrOS/.test(navigator.userAgent) || cores <= 2 || mem <= 2;
}
function gpuName(){ // read once from a throwaway context, so the main one can be made with or without smoothing
  try { const c = document.createElement('canvas'), g = c.getContext('webgl'); if (!g) return ''; const e = g.getExtension('WEBGL_debug_renderer_info'), n = e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : ''; const l = g.getExtension('WEBGL_lose_context'); if (l) l.loseContext(); return n; } catch (e){ return ''; }
}
/* the learned setting: a machine that had to step down last time starts there, so it does not stutter again for the first minute */
const PERF_KEY = 'tilewind.perf';
function perfSaved(){ try { const o = JSON.parse(localStorage.getItem(PERF_KEY) || 'null'); return o && o.gpu === (window.TW_gpu || '') && o.w === Math.round(screen.width * (devicePixelRatio || 1)) ? o : null; } catch (e){ return null; } }
function perfSave(){ try { localStorage.setItem(PERF_KEY, JSON.stringify({ gpu: window.TW_gpu || '', w: Math.round(screen.width * (devicePixelRatio || 1)), tier, px: pxCap, f30: fps30, ts: tableScale, room: roomOn })); } catch (e){} }
const PXQ = +new URLSearchParams(location.search).get('px') || 0; // test only: ?q=0&px=1 holds a resolution
/* the Low look's resolution: on a small sharp screen (a phone at 2x or 3x) about a laptop's worth of pixels, from 1x up to 1.5x, never the full 3x */
function lowPx(){ const css = Math.max(1, innerWidth * innerHeight); return Math.min(devicePixelRatio || 1, Math.max(1, Math.min(1.5, Math.floor(Math.sqrt(9e5 / css) * 8) / 8))); }
function startPx(){ if (PXQ) return PXQ; return tier === 2 ? 2 : tier === 1 ? (weakGpu ? 1.25 : 2) : softGL ? 1 : lowPx(); } // drawing in software (no graphics chip in use): three quarters resolution from the start
/* when frames run slow: soft filtered shadows go first, then resolution a quarter step at a time down to one pixel per pixel,
   then the Low look, then an even 30 frames a second, then the room round the table, then the table drawn at three quarters
   during long moves, and last a sharp phone's extra resolution. The canvas never drops below
   one pixel per pixel: tiles at rest, and your rack always, stay sharp. */
function stepDown(){
  const eff = Math.min(devicePixelRatio || 1, pxCap);
  const px = v => { pxCap = v; window.TW_px = pxCap; resize(); };
  if (tier === 2){ tier = 1; applyTier(true); }
  else if (tier === 1 && eff > 1.01){ px(Math.max(1, eff - .25)); }
  else if (tier === 1){ tier = 0; pxCap = Math.min(pxCap, lowPx()); applyTier(true); }
  else if (!fps30){ fps30 = true; window.TW_fps30 = true; }
  else if (roomOn){ setRoom(false); }
  else if (tableScale > .76){ setTableScale(.75); }
  else if (eff > 1.01){ px(Math.max(1, eff - .25)); } // a sharp phone screen gives up its extra sharpness last
  else return;
  perfSave();
}
/* three looks: High is soft filtered shadows, Medium is plain soft shadows, Low has contact shadows only,
   no clear coat or cloth sheen, and draws at one pixel per screen pixel or fewer. */
let lastCast = null;
const TEXS = () => { const out = new Set(); for (const sc of [scene, hscene]) sc.traverse(o => { if (o.material) for (const m of [].concat(o.userData.rich || o.material)) for (const k of ['map', 'normalMap', 'roughnessMap', 'bumpMap', 'emissiveMap']) if (m[k] && m[k].isCanvasTexture) out.add(m[k]); }); return out; };
function clearShadow(light){
  light.shadow.dispose();
  light.shadow.map = light.shadow.mapPass = null;
}
function applyTier(keepPx){
  const cast = tier > 0;
  // Tier changes keep the rack's original curves and the same face atlas.
  mainB.body.geometry = cast ? mainB.fullBody : (mainB.lowBody ||= tableTileGeometry());
  if (!keepPx) pxCap = startPx();
  renderer.shadowMap.type = tier === 2 ? T3.VSMShadowMap : T3.PCFSoftShadowMap; renderer.shadowMap.needsUpdate = true;
  for (const l of [spot, hspot]){
    l.castShadow = cast; const big = l === spot && tier === 2 ? 2048 : l === spot ? 2048 : 1024;
    l.shadow.mapSize.set(big, big); l.shadow.radius = tier === 2 ? (l === spot ? 5 : 3) : 1; l.shadow.bias = tier === 2 ? -.00012 : -.0003;
    clearShadow(l);
  }
  M.shadow.opacity = cast ? .5 : .78;
  if (cast){ syncBump(); richMaps(); }
  scene.environment = hscene.environment = cast ? envMap() : null;
  for (const sc of [scene, hscene]) sc.traverse(dress);
  for (const a of ambs) a.intensity = cast ? 0 : a.userData.lo;
  if (cast !== !!lastCast){ lastCast = cast; for (const t of TEXS()) { const want = t === atlasTex || t === bumpTex ? aniso(true) : aniso(); if (t.anisotropy !== want){ t.anisotropy = want; t.needsUpdate = true; } } }
  document.documentElement.classList.toggle('lite', !cast);
  shadowDirty = 2;
  window.TW_quality = tier; window.TW_px = pxCap;
  resize();
}
function setTier(t){ if (!ok) return; fps30 = false; window.TW_fps30 = false; setTableScale(1); setRoom(true); qHold = performance.now() + 1500; if (t === 'auto' || t == null){ tier = detectTier(); window.TW_auto = true; try { localStorage.removeItem(PERF_KEY); } catch (e){} } else { tier = +t; window.TW_auto = false; } applyTier(); }
/* the screen line above which the rack's board no longer covers the screen, edge to edge (or H when it does not reach both edges) */
function ledgeTop(){
  const y = rackLedge.position.y + .3, zb = rackLedge.position.z - 4.5 + .15, zf = rackLedge.position.z + 4.5;
  const a = screenXY(hcam, -30, y, zb), b = screenXY(hcam, 30, y, zb), f = screenXY(hcam, 0, y, zf);
  if (!(a.x <= 0 && b.x >= W && f.y >= H)) return H;
  return Math.max(0, Math.min(H, Math.ceil(Math.max(a.y, b.y)) + 3));
}
const NOGL = /[?&]nogl=1/.test(location.search); // test only: run every motion but skip drawing, for many windows on one machine
function draw(moving, rackMoving){
  if (glUnavailable) return;
  if (NOGL){ scene.updateMatrixWorld(); hscene.updateMatrixWorld(); cam.updateMatrixWorld(); hcam.updateMatrixWorld(); return; }
  renderer.setScissorTest(false); renderer.setViewport(0, 0, W, H);
  // Three clears color and depth when rendering the solid scene background.
  // The rack covers the scissored area and clears its own depth below.
  // shadows are drawn again only when something that casts one has moved; a camera move reuses them
  const sh = shadowDirty > 0; if (sh) shadowDirty--;
  if (tier === 0) syncLite();
  scene.updateMatrixWorld();
  if (tableTilesDirty){ fillBatch(mainB, tiles); tableTilesDirty = false; tableValid = false; }
  if (coveredHome()){
    // Warm all tile and rail programs by drawing a miniature table. Just
    // scissoring a blank corner leaves shader work until the first deal.
    const w = Math.min(W, 160), h = Math.min(H, 100);
    renderer.setViewport(0, 0, w, h);
    renderer.setScissor(0, 0, w, h); renderer.setScissorTest(true);
    renderer.render(scene, cam);
    renderer.setScissorTest(false); renderer.setViewport(0, 0, W, H);
    homeWarmed = true;
    return;
  }
  // The ledge behind the rack hides the bottom of the table.
  const cut = handH > 0 && rackLedge.visible ? ledgeTop() : H;
  renderer.shadowMap.needsUpdate = sh;
  // the smaller table only for a sustained move (not a single throw), held for the whole of it, and never again within a
  // second of coming back to sharp: so it does not blink between soft and sharp
  const t = performance.now();
  if (!moving){ if (smallOn){ smallOn = false; smallOff = t; } moveFrom = 0; }
  else {
    if (!moveFrom) moveFrom = t;
    // A deal always moves most of the table. On slow hardware don't wait for
    // another half-second of missed frames. Hold one scale until motion stops.
    const slowDeal = dealPhase && tier === 0 && (rawAvg > 66 || (fps30 && !roomOn) || (window.TW_auto && lowGuess()));
    if (!smallOn && tableScale < 1 && (slowDeal || rawAvg > 45) && (dealPhase || (t - moveFrom > 400 && t - smallOff > 1000))){
      smallOn = true; smallFlips++;
      motionScale = slowDeal ? Math.min(.55, tableScale) : tableScale;
    }
  }
  // Reuse a full-resolution GPU copy through the last frame of a rack
  // animation, including claims before the next discard is available.
  // Limit this to Low and at most 8 MiB, and never read pixels back to JS.
  const c = renderer.domElement;
  const stable = !tier && !moving && !dealPhase && mode === 'game' && handH > 0 &&
    (tableValid || rackMoving || S?.ui?.mode === 'discard') && c.width * c.height <= 2097152 && renderer.capabilities.isWebGL2;
  if (!stable) tableValid = false;
  if (tableValid){
    lowMat.uniforms.t.value = tableCopy;
    renderer.setScissor(0, H - cut, W, cut); renderer.setScissorTest(true);
    renderer.render(lowScene, lowCam); renderer.setScissorTest(false);
  } else if (smallOn && tableScale < 1) drawTableSmall(motionScale, cut);
  else {
    if (cut < H - 2){ renderer.setScissorTest(true); renderer.setScissor(0, H - cut, W, cut); }
    renderer.render(scene, cam);
    renderer.setScissorTest(false);
    if (stable){
      if (!tableCopy){
        prepareTableScale();
        tableCopy = new T3.FramebufferTexture(c.width, c.height);
        tableCopy.generateMipmaps = false;
      }
      renderer.copyFramebufferToTexture(tmpV2.set(0, 0, 0), tableCopy);
      tableValid = true;
    }
  }
  if (handH > 0){
    hscene.updateMatrixWorld();
    if (rackTilesDirty){ fillBatch(handB, hand.values()); rackTilesDirty = false; }
    renderer.clearDepth(); renderer.shadowMap.needsUpdate = sh; renderer.render(hscene, hcam);
  }
}
/* a slow machine draws the table at a lower resolution only while something moves, then stretches it to the screen.
   The frame where everything comes to rest is drawn in full, and the rack is always drawn in full, so every tile you
   read or count is sharp. The canvas itself never drops below one pixel per screen pixel. */
let lowTex = null, lowScene = null, lowCam = null, lowMat = null, motionScale = 1, smallOn = false, smallOff = 0, moveFrom = 0, smallFlips = 0, rawAvg = 0;
function prepareTableScale(){
  if (lowScene) return;
  lowMat = new T3.ShaderMaterial({ uniforms: { t: { value: null } }, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: 'uniform sampler2D t; varying vec2 v; void main(){ gl_FragColor = texture2D(t, v); }' }); // already in screen colours: copied as it is
  const q = new T3.Mesh(new T3.PlaneGeometry(2, 2), lowMat); q.frustumCulled = false; lowScene = new T3.Scene(); lowScene.add(q); lowCam = new T3.OrthographicCamera();
}
function drawTableSmall(sc, cut){
  const pr = renderer.getPixelRatio(), bw = Math.max(1, Math.floor(W * pr * sc)), bh = Math.max(1, Math.floor(H * pr * sc));
  if (!lowTex || lowTex.image.width !== bw || lowTex.image.height !== bh){
    if (lowTex) lowTex.dispose();
    lowTex = new T3.FramebufferTexture(bw, bh); lowTex.minFilter = lowTex.magFilter = T3.LinearFilter; lowTex.generateMipmaps = false;
    prepareTableScale();
  }
  lowMat.uniforms.t.value = lowTex;
  renderer.setViewport(0, 0, (bw + .5) / pr, (bh + .5) / pr);
  renderer.setScissorTest(true); renderer.setScissor(0, (H - cut) * sc, (bw + .5) / pr, cut * sc + 1);
  renderer.render(scene, cam);
  renderer.setScissorTest(false);
  renderer.copyFramebufferToTexture(tmpV2.set(0, 0, 0), lowTex);
  renderer.setViewport(0, 0, W, H);
  renderer.setScissor(0, H - cut, W, cut); renderer.setScissorTest(true);
  renderer.render(lowScene, lowCam); renderer.setScissorTest(false);
}
/* the room round the table (floor, rug, paper screens): the largest thing drawn after the cloth. The last-but-one step down puts it out */
function frameRoom(){
  // Only the close-up lesson needs uninterrupted felt. Keep the bright paper screens off the title's top edge.
  const lesson = mode === 'game' && S && S.mode === 'lesson';
  rail.visible = !lesson;
  if (floor) floor.visible = roomOn && !lesson;
  if (room.rug) room.rug.visible = roomOn && !lesson;
  felt.scale.setScalar(lesson ? 4 : 1);
  for (const g of room.cups) g.visible = !lesson;
  for (const g of room.groups) g.visible = roomOn && tier > 0 && mode === 'game' && !lesson;
}
function setRoom(on){ roomOn = !!on; window.TW_room = roomOn; frameRoom(); wake(); }
function setTableScale(v){ if (v !== tableScale) smallOn = false; tableScale = v; window.TW_tableScale = v; wake(); }
/* the shaders the title screen never uses (your rack, the plaques and marks of a game) are built while the title waits,
   so starting a lesson or a game does not stall while they are made */
// Never compile the entire hand during one input task. Start the rack first,
// then use spare time on the title for the remaining programs and portraits.
function prewarm(){
  if (!ok || NOGL || mode !== 'home') return;
  const work = [];
  if (!tier && tableScale < 1) work.push(() => {
    prepareTableScale();
    renderer.compile(lowScene, lowCam);
  });
  for (const o of [handB.body, handB.face, rackGroup, rackLedge, tipDot, rackGlow]){
    if (o) work.push(() => renderer.compile(o, hcam, hscene));
  }
  for (let s = 1; s < 4; s++) work.push(() => loadPortrait(s));
  for (const o of [...plaques.map(P => P.g), marker && marker.g, dealerDisc, pointer, newRing, ...patches]){
    if (o) work.push(() => renderer.compile(o, cam, scene));
  }
  let cost = 0;
  function step(deadline){
    if (mode !== 'home' || document.hidden || !ok) return;
    const start = performance.now();
    do {
      try { work.shift()(); } catch (e) { return; }
    } while (work.length && performance.now() - start < 5 && deadline?.timeRemaining() > 4);
    cost += performance.now() - start;
    if (work.length) schedule();
    else window.TW_prewarm = Math.round(cost);
  }
  function schedule(){
    if (window.requestIdleCallback) requestIdleCallback(step, { timeout: 500 });
    else setTimeout(step, 40);
  }
  schedule();
}
/* ---------- moving tiles between the table and the rack ---------- */
const fMain = () => (H / 2) / Math.tan(cam.fov * DEG / 2); // the table's camera draws the whole canvas
const fHand = () => (handH / 2) / Math.tan(hcam.fov * DEG / 2);
function screenOf(camera, p){ tmpV.copy(p).project(camera); return tmpV.clone(); }
function rayPoint(camera, ndc, dist){ const p = new T3.Vector3(ndc.x, ndc.y, .5).unproject(camera); return camera.position.clone().add(p.sub(camera.position).normalize().multiplyScalar(dist)); }
function relQuat(fromCam, toCam, q){ return toCam.quaternion.clone().multiply(fromCam.quaternion.clone().invert()).multiply(q); }
function fromHandToMain(h, m){
  h.g.updateMatrixWorld();
  const ndc = screenOf(hcam, h.pos), d = hcam.position.distanceTo(h.pos) * fMain() / Math.max(1, fHand());
  const p = rayPoint(cam, ndc, d), q = relQuat(hcam, cam, h.g.quaternion);
  tmpE.setFromQuaternion(q, 'YXZ');
  m.pos.copy(p); m.rot.set(tmpE.x, tmpE.y, tmpE.z); m.sc = 1; m.vel.set(0, 0, 0); m.rvel.set(0, 0, 0); m.sv = 0; m.via = null;
  apply(m);
}
// Match the table tile's projected centre, size and rotation in the rack camera before flying it into its slot.
function claimToRack(o, h, target){
  const p = new T3.Vector3(target.x, target.y, target.z), depth = -p.applyMatrix4(hcam.matrixWorldInverse).z;
  const scale = o.sc * fMain() * depth / (fHand() * -tmpV.copy(o.pos).applyMatrix4(cam.matrixWorldInverse).z);
  const ndc = screenOf(cam, o.pos);
  ndc.z = p.applyMatrix4(hcam.projectionMatrix).z;
  h.pos.copy(ndc.unproject(hcam));
  tmpE.setFromQuaternion(relQuat(cam, hcam, o.g.quaternion), 'YXZ');
  h.rot.set(tmpE.x, tmpE.y, tmpE.z); h.sc = scale;
  o.g.visible = o.shadow.visible = o.active = false; o.tw = null;
  h.g.visible = true; apply(h);
  setTarget(h, target, { keepPos: true, path: 'lift', dur: .55, lift: .65, snd: 'place' });
}
function doXfer(o){
  tableTilesDirty = true;
  // the tile has gone down into the table; it comes up into the rack from below the screen's edge
  const h = handTile(o.id), pz = o.pendingHand; o.pendingHand = null; h.hideAfter = false;
  o.g.visible = false; o.shadow.visible = false; o.active = false; o.tw = null;
  h.g.visible = true; h.tgt = Object.assign({}, pz, { y: pz.y - RACK_DROP }); snap(h); h.tgt = null;
  setTarget(h, pz, { keepPos: true, path: 'line', ease: 'out', dur: .26, snd: dealPhase === 2 ? 'deal' : 'place' });
  if (S && S.selected === o.id) updateHandFx(); // chosen while it was still on its way: it arrives raised
}
const readyToXfer = (o, now) => o.pendingHand && o.wait <= 0 && (!o.tw || now > o.exitBy);

/* ---------- page elements that follow the table ---------- */
let labelsDirty = true;
function positionLabels(){ labelsDirty = false; if (S && mode === 'game' && typeof placeFollowers === 'function') placeFollowers(); }

/* ---------- your rack order, with a dragged tile shown where it would land ---------- */
function rackOrder(){
  const o = handOrder(); // { ids, loose } from the match
  if (!(drag && drag.moved && drag.ins != null && o.ids.includes(drag.id))) return o;
  const n = o.ids.length, placed = o.ids.slice(0, n - o.loose).filter(x => x !== drag.id), loose = o.ids.slice(n - o.loose).filter(x => x !== drag.id);
  placed.splice(Math.min(drag.ins, placed.length), 0, drag.id);
  return { ids: placed.concat(loose), loose: loose.length };
}
/* the lesson's frame: every tile it shows, the lesson card above them. Within a step it only ever grows, so the camera does not
   move while the player works; with tiles on your rack it also keeps room for the first throws in front of you, Left and Right */
const LESSON_ROW = DIN + TL * DS / 2;
function lessonDiscard(seat){
  // Keep every symbol upright for the learner, with Mei on the left and Bao on the right.
  return { x: seat === 3 ? -3.4 : seat === 1 ? 3.4 : 0, y: LIE * DS, z: seat ? 1.6 : LESSON_ROW, rx: 0, ry: 0, rz: 0, sc: DS };
}
function lessonFrame(want){
  const L = LS, n = L && L.def ? L.def.n : 0, mine = S.players[0].hand.length > 0;
  const key = n + ':' + (mine ? 1 : 0), fresh = key !== lessonKey;
  const pts = fresh ? [] : (lessonPts || []).slice(), seen = new Set(pts.map(p => p.join())), add = (x, z, sc, y = LIE * sc, rx = 0) => { // the eight corners of the tile as it lies (tipped toward the camera or not)
    const c = Math.cos(rx), sn = Math.sin(rx);
    for (const ax of [-TW / 2, TW / 2]) for (const ay of [-TH / 2, TH / 2]) for (const az of [-TL / 2, TL / 2]){
      const p = [+(x + ax * sc).toFixed(2), +(y + (ay * c - az * sn) * sc).toFixed(2), +(z + (ay * sn + az * c) * sc).toFixed(2)], k = p.join(); if (!seen.has(k)){ seen.add(k); pts.push(p); }
    }
  };
  for (const w of want.values()) if (w.pose && (w.zone === 'lay' || w.zone === 'disc' || w.zone === 'meld' || w.zone === 'flower')) add(w.pose.x, w.pose.z, w.pose.sc, w.pose.y, Math.abs(Math.cos(w.pose.rx)) > .5 ? (Math.cos(w.pose.rx) > 0 ? w.pose.rx : w.pose.rx - Math.PI) : 0);
  if (mine){
    const own = lessonDiscard(0); add(own.x, own.z, own.sc);
    // Reserve both sides before a throw so the camera never recentres on the thrower.
    if (L && L.def && L.def.seats) for (const seat of [1, 3]){
      const p = lessonDiscard(seat); add(p.x, p.z, p.sc, p.y + .34); add(p.x, p.z, p.sc);
    }
  }
  const card = document.querySelector('#lesson'), body = card && !card.hidden ? card.querySelector('.lbody:not(.leaving)') || card : null, cb = body ? Math.max(0, body.getBoundingClientRect().bottom) : 0; // the step's own card, not the one fading out
  if (fresh){ lessonAt = performance.now(); setTimeout(() => { if (mode === 'game' && S && S.mode === 'lesson') sync(); }, 420); } // look again once the last step's card has gone
  const young = performance.now() - lessonAt < 900;
  // Reserve a second line before a throw. The task text expands when the claim buttons appear.
  const margin = L?.def.seats && W >= 720 ? 46 : 22;
  const top = fresh || young ? (cb ? cb + margin : 0) : cb > lessonTop ? cb + 22 : lessonTop;
  if (!pts.length) return;
  const sig = pts.length + ':' + top + ':' + pts.reduce((a, p) => a + p[0] * 3.1 + p[2] * 7.7, 0).toFixed(2);
  lessonKey = key; lessonPts = pts; lessonTop = top;
  if (sig !== lessonFrame.sig){ lessonFrame.sig = sig; fitCamera(false); }
}
/* ---------- reading the game state ----------
   Every tile is always somewhere on the table: in the wall, a hand, a set, the discards, or under the cloth while the tiles
   are washed, as in an automatic table. Nothing pops in or out; a tile that changes place travels there. Deal phases:
   'wash'  every tile goes down into the table where it lies
   1       the wall comes up, in one wave round the table
   2       tiles go out in fours to each seat: two stacks go down, four tiles come up in that seat's row; yours rise into the rack
   4       your tiles slide into order
   0       play */
const hotIds = new Set(); let rackOffT = 0, washT = 0, dealRunning = false, lastHandKey = null, dealPhase = 0, lastDiscardId = null, lastDiscardFrom = null, winMark = null, finishDeal = null;

const rimOn = new Set();
const RMQ = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
const reduced = () => RMQ.matches;
/* the deal goes out in packets of four: three rounds of four to each seat, then one each */
function packetOf(i){
  if (i >= 52) return { p: 16 + (i - 52), q: 0 };
  const r = Math.floor(i / 4), k = i % 4;
  return r < 12 ? { p: Math.floor(r / 4) * 4 + k, q: r % 4 } : { p: 12 + k, q: 0 };
}
const DEAL_GAP = .075; // seconds between packets
/* the wall is face down, so while it is built and dealt the tiles that go out can stand in the order they will be taken:
   each packet then leaves the wall as two whole stacks, in turn, the way a real deal does */
function dealSlots(){
  const m = new Map(); if (!S.dealt) return m;
  const ids = [...S.dealt.keys()].filter(id => S.slot.has(id));
  const slots = ids.map(id => S.slot.get(id)).sort((a, b) => a - b);
  const pk = id => { const d = packetOf(S.dealt.get(id)); return d.p * 8 + d.q; };
  ids.sort((a, b) => pk(a) - pk(b) || S.dealt.get(a) - S.dealt.get(b)).forEach((id, j) => m.set(id, slots[j]));
  return m;
}
let lastMeldKey = new Map(), lastRackIdx = new Map(), arrive = new Map(), arriveN = 0;
/* how a tile travels from one kind of place to another: to or from the wall it goes down into the table and comes up
   where it is wanted; within one place it slides; between places on the cloth it lifts a little and glides */
function pathOf(z0, z1){
  if (z1 === 'pile') return 'sink';
  if (!z0 || z0 === 'pile') return 'under';
  if ((z0 === 'wall') !== (z1 === 'wall')) return 'under';
  if (z0 === z1 && z1 !== 'lay') return 'line';
  return 'lift';
}
function sync(){
  tableTilesDirty = rackTilesDirty = true;
  if (!ok || mode !== 'game' || !S || !S.slot) return;
  const want = new Map(); // id -> {where, zone, pose, snd, wait, dwell}
  const key = S.handNo + ':' + S.dealer + ':' + S.slotKey;
  const fresh = key !== lastHandKey;
  // a new hand dealt over the last one: until the deal runs, the old tiles only go down into the cloth where they lie (no heap
  // shoved across the table to the new places)
  if (fresh && lastHandKey !== null && dealPhase === 0 && !autotest && S.mode !== 'lesson' && !dealRunning){
    dealPhase = 'wash'; clearTimeout(washT); washT = setTimeout(() => { if (dealPhase === 'wash' && !dealRunning){ dealPhase = 0; lastHandKey = null; sync(); } }, 4000);
  }
  if (fresh){ lastHandKey = key; pushT = 0; lastMeldKey = new Map(); arrive = new Map(); arriveN = 0; winMark = null; swellT = 0; }
  const lesson = S.mode === 'lesson', rm = reduced();
  if (dealPhase === 'wash'){
    for (const o of tiles) want.set(o.id, { where: 'main', zone: 'pile', pose: null, snd: null });
  } else {
    // the wall, with single tiles dropping to the bottom of their stack
    const stackCount = new Array(72).fill(0), stackOf = new Map(), vs = dealPhase === 1 || dealPhase === 2 ? dealSlots() : null;
    const wallIds = dealPhase === 1 ? [...S.slot.keys()] : S.wall.map(x => x.id);
    for (const id of wallIds){ const st = slotStack(vs && vs.has(id) ? vs.get(id) : S.slot.get(id), S.dealer, S.handNo); stackCount[st.g]++; stackOf.set(id, st); }
    for (const id of wallIds){
      const st = stackOf.get(id), side = Math.floor(st.g / 18);
      // built in one wave clockwise round the table, starting in front of you
      const g = (st.g - SIDE_ORDER.indexOf(0) * 18 + 72) % 72;
      want.set(id, { where: 'main', zone: 'wall', pose: wallPose(st.g, st.top && stackCount[st.g] === 2 ? 1 : 0, id), wait: dealPhase === 1 && !rm ? g * .0075 + (st.top ? .035 : 0) : 0, snd: dealPhase === 1 && st.top && st.g % 3 === 0 ? 'deal' : null });
    }
  }
  const dealing = dealPhase === 2 || dealPhase === 4;
  let xNeed = 0, zNeed = 0; const reach = (ps, pad) => { xNeed = Math.max(xNeed, Math.abs(ps.x) + pad); zNeed = Math.max(zNeed, ps.z + pad); return ps; };
  // the winning tile and who threw it: a tile drawn by the winner, or else the last throw on the table
  if (S.turn === -1 && S.reveal != null && S.groups && !winMark){
    const wp = S.players[S.reveal], self = wp.drawnId != null && wp.hand.some(x => x.id === wp.drawnId);
    winMark = { id: self ? wp.drawnId : lastDiscardId, from: self ? null : lastDiscardFrom };
  }
  if (dealPhase !== 1 && dealPhase !== 'wash'){
    S.players.forEach((p, pi) => {
      const winner = S.turn === -1 && S.reveal === pi && S.groups;
      const drawn = p.hand.find(x => x.id === p.drawnId);
      const dealt = id => { const i = S.dealt && S.dealt.get(id); return i == null ? null : packetOf(i); };
      const dwait = id => { const d = dealt(id); return d && !rm ? d.p * DEAL_GAP + d.q * .012 : 0; };
      // The winner's tiles sink out of play as the lit row appears over the table.
      if (!winner && pi === 0){
        // your rack, in the order you keep it; tiles not yet placed sit apart on the right
        let ord = rackOrder();
        // the deal brings each tile straight up into its place in your sorted rack, so no sort has to run after it
        const sets = p.melds.filter(m => m.tiles.length);
        rackSetW = sets.length ? RS_GAP + sets.reduce((a, m) => a + m.tiles.length * RS_STEP, 0) + RS_SEP * (sets.length - 1) : 0;
        const slots = handSlots(ord.ids.length, ord.loose);
        let right = -1e9;
        ord.ids.forEach((id, i) => {
          const sl = slots[i]; if (sl.row === rows - 1) right = Math.max(right, sl.x);
          want.set(id, { where: 'hand', zone: 'rack', i, pose: { x: sl.x, y: sl.y, z: sl.z, rx: UP - LEAN, ry: 0, rz: 0, sc: 1 }, wait: dealPhase === 2 ? dwait(id) : 0 });
        });
        if (sets.length){
          // the sets: from the right end of the hand's front row, a gap, then each set, the claimed tile where it was taken
          let x = (right > -1e8 ? right + HSTEP / 2 : -rackSetW / 2) + RS_GAP + RS_STEP / 2 - (right > -1e8 ? 0 : RS_GAP);
          const y = .26 + Math.cos(LEAN) * STAND * RS_SC + .01, k0 = 500;
          sets.forEach((m, mi) => {
            m.tiles.forEach((t, i) => {
              const down = m.concealed && m.type === 'kong' && (i === 0 || i === 3);
              want.set(t.id, { where: 'hand', zone: 'rackset', i: k0 + mi * 8 + i, set: true, pose: { x, y, z: .05, rx: UP - LEAN + (down ? Math.PI : 0), ry: 0, rz: 0, sc: RS_SC } });
              x += RS_STEP;
            });
            x += RS_SEP;
          });
        }
      }
      {
        // the player's row: flowers, the hidden tiles standing (not yours: those are on your rack), then the sets face up.
        // A new set: the claimed tile leads, the rest follow and lock on
        const fsc = .85, fst = TW * fsc * 1.04, mst = TW * MS * 1.03, side = narrow && pi % 2, rowV = side ? 11.22 : lesson && pi === 0 ? LESSON_ROW : ROW_V; // in the lesson your sets lie beside your first throw, where the lesson's camera looks
        // the others' sets and flowers lie behind their wall, so they are tipped up toward the middle of the table to be read over it
        const tip = pi && !side ? -20 * DEG : 0, lift = Math.sin(Math.abs(tip)) * TL / 2; // tipped tiles fit between the wall (11.82) and the rail (13.2): .9 size at 20 degrees takes 1.34
        let order = [];
        if (pi !== 0 && !winner){
          for (const x of p.hand) if (!arrive.has(x.id)){ const di = S.dealt && S.dealt.get(x.id); arrive.set(x.id, di != null && (dealing || fresh) ? di : 1000 + arriveN++); }
          const rest = p.hand.filter(x => x.id !== p.drawnId).sort((a, b) => arrive.get(a.id) - arrive.get(b.id)); order = drawn ? rest.concat([drawn]) : rest;
        }
        const fW = p.flowers.length * fst, hW = order.length * 1.02 + (drawn && pi !== 0 && !winner ? .3 : 0), mW = winner || pi === 0 ? 0 : p.melds.reduce((a, m) => a + m.tiles.length * mst, 0) + .25 * Math.max(0, p.melds.length - 1);
        let u;
        const end = lesson && pi === 0 ? 4.9 : pi === 0 && narrow ? 8.6 : 10.9;
        if (pi === 0 || side){ u = -end; } // yours (and, on a phone, the side players'): flowers from the left end, sets from the right end
        else u = -(fW + (fW ? .5 : 0) + hW + (mW ? .5 : 0) + mW) / 2;
        for (const f of p.flowers){ const ps = pose(pi, u + fst / 2, rowV, LIE * fsc + lift * fsc, tip, 0, fsc, f.id); want.set(f.id, { where: 'main', zone: 'flower', snd: 'place', hide: side, wait: dealPhase === 2 ? dwait(f.id) : 0, pose: side ? ps : reach(ps, .7) }); u += fst; } // a phone shows no side flowers: they would push the frame out
        if (fW) u += .5;
        order.forEach((x, i) => {
          const c = u + .51 + i * 1.02 + (drawn && i === order.length - 1 ? .3 : 0);
          want.set(x.id, { where: 'main', zone: 'hand', wait: dealPhase === 2 ? dwait(x.id) : 0, snd: null, hide: side, pose: pose(pi, c, HAND_V, STAND, UP, 0, 1, x.id) });
        });
        u += hW + (hW && mW ? .5 : 0);
        if (pi === 0 || side) u = end - mW;
        if (!winner && pi !== 0) p.melds.forEach((m, mi) => { // a winner's sets are with the winning hand; yours are on your rack
          const mk = pi + ':' + mi, mkey = m.type + m.tiles.length, isNew = !fresh && lastMeldKey.has(pi + ':n') && lastMeldKey.get(mk) !== mkey;
          lastMeldKey.set(mk, mkey);
          const lastI = m.tiles.length - 1;
          m.tiles.forEach((x, i) => {
            const down = m.concealed && m.type === 'kong' && (i === 0 || i === 3);
            const wt = !isNew || rm ? 0 : m.claimed === x.id ? 0 : .07 + i * .035;
            want.set(x.id, { where: 'main', zone: 'meld', wait: wt, snd: isNew ? (i === lastI ? (m.type === 'chow' ? 'chow' : m.type === 'kong' ? 'kong' : 'pung') : null) : 'place', pose: reach(pose(pi, u + mst / 2, rowV, LIE * MS + lift * MS, down ? DOWN - tip : tip, 0, MS, x.id), .7) });
            u += mst;
          });
          u += .25;
        });
        lastMeldKey.set(pi + ':n', true);
      }
      // discards: a grid of six per row in front of the player, in the order thrown
      setPatchRows(pi, Math.min(3, Math.max(1, Math.ceil(p.discards.length / DCOLS))));
      p.discards.forEach((d, i) => {
        const sl = discardSlot(i, p.discards.length);
        const lifted = S.ui && S.ui.mode === 'claim' && S.lastDiscard && S.lastDiscard.id === d.id;
        const landing = lesson ? lessonDiscard(pi) : reach(pose(pi, sl.u, sl.v, LIE * sl.s, 0, 0, sl.s, d.id), .9);
        if (lifted) landing.y += .34;
        want.set(d.id, { where: 'main', zone: 'disc', snd: 'place', pose: landing, lessonThrow: lesson && pi !== 0 });
      });
    });
  }
  if (!booting) expoT = lesson ? .88 : 1; // the lesson's lamp a touch lower: the pale faces held up to it washed out
  if (!lesson && dealPhase !== 1 && dealPhase !== 'wash'){
    const nx = Math.min(12.1, Math.max(7.2, xNeed)), nz = Math.max(11.4, Math.min(13.6, zNeed));
    if (Math.abs(nx - playX) > .25 || Math.abs(nz - playZ) > .25 || (fresh && (nx !== playX || nz !== playZ))){ playX = nx; playZ = nz; if (narrow) fitCamera(false); }
  }
  // the camera's frame follows the kind of table: a lesson, a real hand; and a lesson's frame its tiles, step by step
  {
    const fk = S.mode + (lesson ? ':' + (S.players[0].hand.length ? 1 : 0) : '');
    if (fk !== frameKey){ const was = frameKey; frameKey = fk; if (was){ clearTimeout(rackOffT); if (lesson && !S.players[0].hand.length) rackOffT = setTimeout(() => { rackOffT = 0; if (mode === 'game' && S && S.mode === 'lesson') resize(); }, 650); else resize(); } }
  }
  // The lesson lays loose tiles on the cloth. All unused tiles stay under it, even in a tall phone frame.
  if (S.lay && dealPhase !== 'wash'){
    // a lesson tile face up is tipped toward the camera, so its dots can be counted and its numerals read; it stands on its near edge
    const lt = Math.min(34 * DEG, ct.tilt + 14 * DEG);
    hotIds.clear(); const drawNow = !S.lastDiscard && S.players[0].drawnId == null && S.players[0].hand.length; // the wall to tap glows until you draw
    for (const L of S.lay){ if (L.wall && drawNow) hotIds.add(L.id); const sc = L.s || 1, tip = L.down || L.wall ? 0 : lt; want.set(L.id, { where: 'main', zone: 'lay', snd: L.snd === undefined ? 'place' : L.snd, pose: { x: L.x, y: LIE * sc + (L.lift || 0) + Math.sin(tip) * TL * sc / 2, z: L.z, rx: L.down ? DOWN : tip, ry: L.ry || 0, rz: 0, sc } }); }
  }
  if (lesson) lessonFrame(want);
  // apply
  const rackMoves = [], rackAll = []; let arrivals = 0, leaving = 0;
  for (const o of tiles){
    let w = want.get(o.id);
    const h = hand.get(o.id);
    if (!w) w = { where: 'main', zone: 'pile', pose: null, snd: null }; // never expected in play; it waits under the cloth rather than vanish
    if (w.where === 'main' && o.pendingMain){
      if (w.zone !== 'pile'){ o.pendingMain.pose = Object.assign({}, w.pose); o.pendingMain.hide = w.hide; continue; }
      o.pendingMain = null; o.wait = 0; o.active = false;
    }
    if (w.where === 'main'){
      if (w.zone === 'pile'){
        // washing: everything goes down into the table where it lies; your rack drops away below the screen
        if (o.where === 'hand' && h && h.g.visible){
          if (!h.sinking){ h.sinking = true; h.hideAfter = true; setTarget(h, Object.assign({}, h.tgt || {}, { x: h.pos.x, y: h.pos.y - RACK_DROP, z: h.pos.z, rx: h.rot.x, ry: h.rot.y, rz: h.rot.z, sc: h.sc }), { keepPos: true, path: 'line', ease: 'in', dur: .22 }); }
          o.g.visible = true; o.tgt = { x: 0, y: Y_UNDER, z: 10, rx: DOWN, ry: 0, rz: 0, sc: 1 }; snap(o);
        } else if (!o.g.visible || !o.tgt){ o.g.visible = true; o.tgt = { x: 0, y: Y_UNDER, z: 0, rx: DOWN, ry: 0, rz: 0, sc: 1 }; snap(o); }
        else if (o.tgt.y > Y_UNDER + .01){
          setTarget(o, { x: o.pos.x, y: Y_UNDER, z: o.pos.z, rx: o.rot.x, ry: o.rot.y, rz: o.rot.z, sc: o.sc }, { keepPos: true, path: 'sink', wait: rm ? 0 : Math.hypot(o.pos.x, o.pos.z) * .006 });
        }
        o.pendingHand = null; o.where = 'main'; o.zone = 'pile';
        continue;
      }
      if (o.where === 'hand' && h && h.g.visible && !h.sinking){
        // from your rack onto the table: it rises out of the rack first (the rack is drawn over the table, so it must clear it),
        // then the table takes it over exactly where it is on the screen and it glides down to its place
        const wt = w.wait || 0, up = rm || h.pos.y > 2.4 ? 0 : .12; // a tile dragged out is already clear of the rack
        if (up) setTarget(h, { x: h.pos.x, y: h.pos.y + 1.75, z: h.pos.z + .25, rx: h.rot.x, ry: h.rot.y, rz: h.rot.z, sc: h.sc }, { keepPos: true, path: 'line', ease: 'soft', dur: up, wait: wt });
        o.pendingHand = null; o.pendingMain = { pose: Object.assign({}, w.pose), hide: w.hide, zone: w.zone, opts: { keepPos: true, path: 'lift', ease: 'soft', lift: w.zone === 'disc' ? .3 : .45, dur: w.zone === 'disc' ? .3 : .34, rEnd: .7, snd: w.snd || 'place' } };
        o.wait = wt + up; o.active = true; o.tw = null; wake(); leaving++;
        continue;
      } else {
        if (h && h.sinking){ h.g.visible = false; h.active = false; h.tgt = null; h.tw = null; h.sinking = false; }
        const was = o.tgt, shown = o.g.visible;
        o.g.visible = !w.hide; o.pendingHand = null;
        if (w.lessonThrow && o.zone !== 'disc'){
          o.tgt = { ...w.pose, x: Math.sign(w.pose.x) * 12, y: 1.1 }; snap(o);
          setTarget(o, w.pose, { path: 'lift', ease: 'out', lift: .38, dur: .56, snd: w.snd });
        } else if (!was || !shown){ o.tgt = Object.assign({}, w.pose); snap(o); } // only ever at the very start, under the dark
        else if (moved(was, w.pose) || (o.pos.y < -.05 && w.pose.y > 0 && !o.tw)){
          const path = pathOf(o.zone, w.zone);
          const claim = w.zone === 'meld' && o.zone === 'disc'; // a claimed tile turns to its new owner as it lifts, then glides straight over
          setTarget(o, Object.assign({}, w.pose), { path: rm && path !== 'under' && path !== 'sink' && path !== 'swap' ? 'line' : path, snd: w.snd, keepPos: true, wait: w.wait || 0, dwell: w.dwell || 0, ease: w.zone === 'disc' && o.zone === 'hand' ? 'io' : undefined, rEnd: claim ? .3 : undefined, lift: claim ? .4 : undefined, dur: claim ? .42 : undefined });
        }
      }
      o.where = 'main'; o.zone = w.zone;
    } else { // into your rack
      const hh = handTile(o.id);
      if (o.pendingMain){ o.pendingMain = null; o.wait = 0; o.active = false; }
      hh.hideAfter = false; // a tile laid open, then back on the rack (a new deal): it stays
      if (hh.sinking){ hh.sinking = false; hh.g.visible = false; hh.active = false; hh.tgt = null; hh.tw = null; }
      if (o.where === 'main' && o.g.visible && o.zone === 'disc' && !dealPhase){
        claimToRack(o, hh, w.pose);
      } else if (o.where === 'main' && o.g.visible && !o.pendingHand){
        // down into the table where it is; it comes up into the rack from below
        o.pendingHand = w.pose; o.exitBy = performance.now() + 2600;
        const wt = w.wait || (dealPhase || rm ? 0 : Math.min(.3, arrivals++ * .035)); // several at once (a lesson, a resumed hand) come up in a short cascade
        if (o.pos.y < -.05){ o.tgt = { x: o.pos.x, y: Y_UNDER, z: o.pos.z, rx: o.rot.x, ry: o.rot.y, rz: o.rot.z, sc: o.sc }; o.tw = null; o.wait = wt; o.active = true; }
        else setTarget(o, { x: o.pos.x, y: Y_UNDER, z: o.pos.z, rx: o.rot.x, ry: o.rot.y, rz: o.rot.z, sc: o.sc }, { keepPos: true, path: 'sink', dur: .16, wait: wt });
        wake();
      } else if (o.pendingHand){ o.pendingHand = w.pose; }
      else {
        if (!hh.g.visible){ hh.g.visible = true; hh.tgt = Object.assign({}, w.pose); snap(hh); }
        const was = hh.tgt; rackAll.push({ hh, pose: w.pose });
        if (!(drag && drag.moved && drag.id === o.id) && (!was || moved(was, w.pose, true))){
          const prevI = lastRackIdx.get(o.id);
          rackMoves.push({ hh, pose: Object.assign({}, w.pose), i: w.i, prevI, wait: w.wait });
        }
      }
      hh.set = !!w.set; lastRackIdx.set(o.id, w.i);
      o.where = 'hand'; o.zone = 'rack';
    }
  }
  // the rack moves into its new order without a tile ever passing through another. The largest set of tiles that keep their
  // order (preferring those that stay put) slides along the row like cards closing up; every other tile lifts out of the row,
  // crosses above it and comes down into its gap, in as few height lanes as keep the lifted ones from crossing each other
  if (rackMoves.length){
    const movers = new Set(rackMoves.map(r => r.hh)), rowOf = z => Math.round(z / 1.3);
    const all = rackAll.map(r => ({ hh: r.hh, x0: r.hh.pos.x, x1: r.pose.x, r0: rowOf(r.hh.pos.z), r1: rowOf(r.pose.z), still: !movers.has(r.hh) }));
    const lane = new Map(); let lanes = 0;
    for (const row of new Set(all.map(e => e.r1))){
      const seq = all.filter(e => e.r1 === row && e.r0 === row).sort((a, b) => a.x0 - b.x0), n = seq.length, best = new Array(n), prev = new Array(n).fill(-1);
      for (let i = 0; i < n; i++){ best[i] = seq[i].still ? 3 : 1; for (let j = 0; j < i; j++) if (seq[j].x1 < seq[i].x1 - .01 && best[j] + (seq[i].still ? 3 : 1) > best[i]){ best[i] = best[j] + (seq[i].still ? 3 : 1); prev[i] = j; } }
      let k = -1; for (let i = 0; i < n; i++) if (k < 0 || best[i] > best[k]) k = i;
      for (; k >= 0; k = prev[k]) lane.set(seq[k].hh, 0);
    }
    const ends = []; // each lifted lane: the end x of its last tile, in order of where tiles start
    for (const e of all.filter(e => !lane.has(e.hh)).sort((a, b) => a.x0 - b.x0)){
      let L = ends.findIndex(x => x < e.x1 - .01); if (L < 0){ L = ends.length; ends.push(0); } ends[L] = e.x1; lane.set(e.hh, L + 1); lanes = Math.max(lanes, L + 1);
    }
    const D = lanes ? (rm ? .32 : .5) : 0, base = leaving && !rm ? .14 : 0;
    for (const r of rackMoves){
      const L = lane.get(r.hh) || 0, wait = r.wait > 0 ? r.wait : base;
      if (L) setTarget(r.hh, r.pose, { keepPos: true, path: 'arch', lift: 1.5 + .95 * Math.min(3, L - 1), dur: D, wait });
      else setTarget(r.hh, r.pose, { keepPos: true, path: 'line', ease: 'io', dur: lanes ? D * .44 : dealPhase === 4 ? .3 : .22, rEnd: 1, wait: wait + (lanes ? D * .28 : 0) });
    }
  }
  // highlights: last discard on the table; selection, hover and hint on the rack
  // the newest discard keeps a soft rim until the next one; tiles matching the one you hold up get a cool rim, so dead tiles show
  const ld = S.lastDiscard ? S.lastDiscard.id : null, dt = typeof deadType === 'function' ? deadType() : null, seen = new Set();
  if (dt != null) for (const p of S.players){ for (const d of p.discards) if (d.t === dt) seen.add(d.id); for (const m of p.melds) m.tiles.forEach((x, i) => { if (x.t === dt && !(m.concealed && m.type === 'kong' && (i === 0 || i === 3))) seen.add(x.id); }); }
  for (const o of tiles){
    const mat = lesson && LS?.group?.has(o.id) ? M.rim : o.id === ld ? (S.ui && S.ui.mode === 'claim' ? M.rim : M.rimSoft) : seen.has(o.id) ? M.rimDead : null;
    o.rim.visible = !!mat && o.g.visible; if (mat) o.rim.material = mat;
  }
  lastDiscardId = ld; if (S.lastDiscard) lastDiscardFrom = S.lastDiscard.from;
  // plaques, the round marker, the dealer's disc and the lamps
  fixT = lesson ? 0 : 1;
  if (!lesson){ for (let s = 0; s < 4; s++) drawPlaque(s); drawMarker(); }
  { const [dx, dz] = seatXZ(S.dealer, S.dealer === 2 ? 5.1 : -5.1, 13.95); discT.set(dx, .86, dz); if (!discSet || fixIn < .05){ dealerDisc.position.copy(discT); discSet = true; } }
  const myMove = !!(S.ui && (S.ui.mode === 'claim' || (S.turn === 0 && S.ui.mode === 'discard'))); // a throw or a call: your move
  { // whose turn: the plaque that glows and where the chevron points; after a win, at the winner, the chevron at who threw the tile
    const active = S.turn >= 0 && dealPhase === 0 && !lesson ? S.turn : -1, won = S.turn === -1 && S.reveal != null && winMark;
    setTurnFx(active >= 0 ? active : won ? S.reveal : -1, active >= 0 ? active : won ? (winMark.from != null ? winMark.from : S.reveal) : -1);
  }
  warmT = myMove ? 1 : 0; turnIT = S.turn >= 0 && dealPhase === 0 ? 1 : 0;
  if (S.turn >= 0){ const [tx, tz] = seatXZ(S.turn, 0, 8.2); turnPosT.set(tx, 0, tz); }
  updateHandFx();
  labelsDirty = true; wake();
}
function moved(a, b, exact){ const e = exact ? .0005 : .002; return Math.abs(a.x - b.x) > e || Math.abs(a.y - b.y) > e || Math.abs(a.z - b.z) > e || Math.abs(Math.cos(a.rx) - Math.cos(b.rx)) > .001 || Math.abs(Math.sin(a.ry - b.ry)) > .001 || Math.abs(a.sc - b.sc) > .001 || Math.abs(Math.cos(a.ry - b.ry) - 1) > .001; }

/* hover, selection, hint and the coach's brass dot */
let hoverId = null, focusId = null, drag = null, noClick = 0;
function updateHandFx(){
  if (!S) return;
  const ui = S.ui || {}, can = ui.mode === 'discard';
  let tipId = null;
  if (can && settings.coach && S.ui_tip != null){
    const me = S.players[0], drawn = me.hand.find(x => x.id === me.drawnId);
    if (drawn && drawn.t === S.ui_tip) tipId = drawn.id; else { const f = rackOrder().ids.find(id => typeOf(id) === S.ui_tip); if (f != null) tipId = f; }
  }
  tipDot.visible = false;
  for (const h of hand.values()){
    if (h.set){ h.rim.visible = false; continue; }
    if (!h.g.visible || !h.tgt || (drag && drag.moved && drag.id === h.id)) continue; // a set on the rack is not picked, lifted or thrown
    const base = h.base || (h.base = {});
    if (!h.tgt._b){ h.tgt._b = { y: h.tgt.y, rx: h.tgt.rx }; }
    const b = h.tgt._b, pk = ui.mode === 'chowpick' && ui.need && ui.need.has(h.t), sel = S.selected === h.id || pk, hint = S.hintId === h.id || !!ui.examples?.includes(h.t), hov = (can || ui.mode === 'chowpick') && (hoverId === h.id || focusId === h.id);
    const y = b.y + (sel ? TL * .35 : hint ? .16 : hov ? .12 : 0), rx = b.rx - (sel ? 10 * DEG : 0); // chosen: up by a third of its height; under the pointer: a little
    if (Math.abs(h.tgt.y - y) > 1e-4 || Math.abs(h.tgt.rx - rx) > 1e-4){ h.tgt.y = y; h.tgt.rx = rx; h.active = true; }
    h.rim.visible = sel || hint; h.rim.material = sel ? M.rim : M.rimSoft;
    if (h.id === tipId){ tipDot.visible = true; tipDot.position.set(h.tgt.x, b.y - Math.cos(LEAN) * STAND + .09, h.tgt.z + .6); }
  }
  wake(false, true);
}
function pick(ev){
  if (!handH || mode !== 'game') return null;
  const r = canvas.getBoundingClientRect(), nx = (ev.clientX - r.left) / r.width * 2 - 1, ny = -((ev.clientY - r.top) / r.height * 2 - 1);
  const ray = new T3.Raycaster(); ray.setFromCamera({ x: nx, y: ny }, hcam);
  const objs = [...hand.values()].filter(h => h.g.visible && !h.set).map(h => (h.body.matrixWorld.copy(h.g.matrixWorld), h.body));
  const hit = ray.intersectObjects(objs, false)[0];
  if (hit) for (const h of hand.values()) if (h.body === hit.object) return h.id;
  // a tile still on its way into the rack (just drawn, or sliding to a new place) answers a tap on the place it is going to
  const cand = [];
  for (const o of tiles) if (o.pendingHand) cand.push([o.id, o.pendingHand]);
  for (const h of hand.values()) if (h.g.visible && !h.set && h.tgt && (h.tw || h.wait > 0)) cand.push([h.id, h.tgt._b ? Object.assign({}, h.tgt, h.tgt._b) : h.tgt]);
  let best = null, bd = 1e9;
  for (const [id, q] of cand){
    const c = screenXY(hcam, q.x, q.y, q.z), e = screenXY(hcam, q.x + TW / 2, q.y, q.z), t = screenXY(hcam, q.x, q.y + STAND, q.z);
    const hw = Math.abs(e.x - c.x) * 1.05, hh = Math.abs(t.y - c.y) * 1.15, d = Math.abs(ev.clientX - c.x);
    if (d < hw && Math.abs(ev.clientY - c.y) < hh && d < bd){ bd = d; best = id; }
  }
  return best;
}

/* ---------- home: a still life for Collection previews ---------- */
let fixIn = 0, fixT = 0;
function stillLife(){
  rackTilesDirty = true;
  const show = new Map();
  const picks = [[36, -3.1, .4, -14], [72, -1.95, .1, -6], [124, -.8, 0, 0], [128, .37, .05, 6], [108, 1.55, .2, 12], [16, 2.75, .55, 18]];
  for (const [id, x, z, a] of picks) show.set(id, { x, y: LIE, z: z + 1, rx: 0, ry: -a * DEG, rz: 0, sc: 1 });
  let k = 0;
  for (const o of tiles){
    const h = hand.get(o.id);
    if (h){ h.g.visible = false; h.active = false; h.tgt = null; h.tw = null; h.sinking = false; }
    o.rim.visible = false; o.pendingHand = o.pendingMain = null;
    o.wait = 0; o.active = false; o.landSnd = null; o.where = 'main';
    o.g.visible = true; o.shown = false; o.zone = show.has(o.id) ? 'lay' : 'wall';
  }
  for (const id of STILL_ORDER){
    const o = tiles[id], p = show.get(id);
    if (p) o.tgt = p;
    else {
      const st = slotStack(k++, 0, 1);
      o.tgt = wallPose(st.g, st.top ? 1 : 0, id);
    }
    snap(o);
  }
  lastHandKey = null; lastDiscardId = null; lastRackIdx = new Map();
  fixT = 0; turnIT = 0; warmT = 0; swellT = 0; if (!booting) expoT = 1; winMark = null; setTurnFx(-1, -1); wake();
}
function fixtures(dt){ // plaques sink into the rail, the marker and the dealer's disc are lifted away
  if (Math.abs(fixIn - fixT) < .002){ if (fixIn !== fixT){ fixIn = fixT; } else return false; }
  else fixIn += (fixT - fixIn) * Math.min(1, dt * 6);
  const e = fixIn;
  plaques.forEach((P, s) => { P.g.visible = e > .01; P.g.position.y = P.y0 - (1 - e) * 1.5; });
  if (marker){ marker.g.visible = e > .01; marker.g.scale.setScalar(.6 * Math.max(.001, e)); dealerDisc.visible = e > .01; dealerDisc.scale.setScalar(Math.max(.001, e)); }
  return true;
}

/* ---------- tables: felt, rail, tile backs and the lamp ---------- */
/* a new table: the lamp dips, the table changes in the dark, the lamp comes back */
const RAIL_K = new T3.Color(0xd8c8bc), RACK_K = new T3.Color(0x8a6a58);
function applyTheme(th, now){
  if (!ok){ theme = th; return; }
  if (coveredHome()){ dip = dipT = 0; dipCb = null; }
  else if (!now && !booting && theme && !reduced()){ dipCb = () => applyTheme(th, true); dipT = 1; wake(); return; }
  theme = th;
  M.felt.color.set(th.felt).multiplyScalar(.58); M.felt.sheenColor.set(th.sheen).multiplyScalar(.5); // v11: the cloth sits deeper under the lamp
  M.walnut.map = th.wood === 'light' ? lightWood() : woodDark; M.walnut.color.set(th.rail).multiply(RAIL_K); M.walnut.needsUpdate = true;
  M.jade.color.set(cos.back != null ? cos.back : th.back).multiplyScalar(.68);
  M.rack.map = cos.light ? M.rackMaps.light : M.rackMaps.dark; M.rack.color.set(cos.tint).multiply(RACK_K); M.rack.needsUpdate = true;
  lampCol.set(cos.lamp != null ? cos.lamp : th.lamp); spot.color.copy(lampCol); hspot.color.copy(lampCol).lerp(warmCol, warm * .55);
  scene.background.set(th.room); scene.fog.color.set(th.room); hemiMain.groundColor.set(th.ground);
  for (const P of plaques) P.key = '';
  if (S && mode === 'game') sync();
  invalidate();
}

/* ---------- touching the table: drag a tile out, tap anything to ask what it is ---------- */
function handPoint(ev, h){
  const r = canvas.getBoundingClientRect(), nx = (ev.clientX - r.left) / r.width * 2 - 1, ny = -((ev.clientY - r.top) / r.height * 2 - 1);
  const ray = new T3.Raycaster(); ray.setFromCamera({ x: nx, y: ny }, hcam);
  const n = hcam.getWorldDirection(new T3.Vector3()), plane = new T3.Plane().setFromNormalAndCoplanarPoint(n, drag.origin);
  return ray.ray.intersectPlane(plane, new T3.Vector3());
}
/* drag along the rack to rearrange, drag up and out onto the table to throw */
const canThrow = () => S && S.ui && S.ui.mode === 'discard' && (typeof lessonAllows !== 'function' || lessonAllows('throw'));
const canArrange = () => !dealPhase && S && S.turn !== -1 && mode === 'game' && handH > 0 && !(S.ui && (S.ui.mode === 'read' || S.ui.mode === 'chowpick')) && (typeof lessonAllows !== 'function' || lessonAllows('arrange'));
function dragStart(ev){
  if (!canArrange()) return;
  const id = pick(ev); if (id === null) return;
  const h = hand.get(id); if (!h || !h.tgt) return;
  if (!reduced()){ h.fx = { kind: 'press', t: 0, dur: .16 }; h.active = true; wake(false, true); } // a rack-only press can reuse the settled table
  drag = { id, x0: ev.clientX, y0: ev.clientY, moved: false, origin: h.pos.clone(), home: Object.assign({}, h.tgt), lastY: ev.clientY, lastT: performance.now(), vy: 0, ins: null, out: false };
  try { canvas.setPointerCapture(ev.pointerId); } catch(e){}
}
function insertAt(ev){
  // which gap in the rack is nearest the pointer
  const o = handOrder(), n = o.ids.length, others = o.ids.slice(0, n - o.loose).filter(x => x !== drag.id).length;
  const loose = o.ids.slice(n - o.loose).filter(x => x !== drag.id).length, slots = handSlots(others + 1 + loose, loose);
  let best = 0, bd = 1e9;
  for (let k = 0; k <= others; k++){ const sl = slots[k], p = screenXY(hcam, sl.x, sl.y, sl.z), d = Math.abs(p.x - ev.clientX) + (rows === 2 ? Math.abs(p.y - ev.clientY) * .8 : 0); if (d < bd){ bd = d; best = k; } }
  return best;
}
function dragMove(ev){
  if (!drag) return false;
  if (!drag.moved && Math.hypot(ev.clientX - drag.x0, ev.clientY - drag.y0) < 9) return true;
  const h = hand.get(drag.id); if (!h){ drag = null; return false; }
  if (!drag.moved){ drag.moved = true; cancelHold(); snd('pick'); h.rim.visible = true; h.rim.material = M.rim; }
  const p = handPoint(ev, h); if (!p) return true;
  const now = performance.now(), dtm = Math.max(1, now - drag.lastT);
  drag.vy = drag.vy * .6 + (ev.clientY - drag.lastY) / dtm * .4; drag.lastY = ev.clientY; drag.lastT = now;
  const out = ev.clientY < H - handH - 4 && canThrow();
  const ins = out ? null : insertAt(ev);
  if (ins !== drag.ins || out !== drag.out){ drag.ins = ins; drag.out = out; sync(); }
  const y = out ? p.y + .15 : Math.min(p.y + .15, drag.home.y + (rows === 2 ? 1.4 : .5));
  h.tgt = { x: p.x, y, z: p.z, rx: UP - LEAN - (out ? 34 * DEG : 8 * DEG), ry: 0, rz: Math.max(-.2, Math.min(.2, (ev.clientX - drag.x0) * -.0012)), sc: out ? 1.04 : 1.03 };
  h.tw = null; h.active = true; wake(false, true); return true; // the tile follows the finger directly
}
function dragEnd(ev){
  if (!drag) return;
  const d = drag, h = hand.get(d.id);
  if (!d.moved || !h){ drag = null; return; }
  noClick = performance.now() + 350;
  const out = (ev.clientY < H - handH - 4 || d.vy < -.55) && canThrow();
  h.rim.visible = false;
  if (ev.type === 'pointerup' && out){ drag = null; if (tryDiscard(d.id)) return; }
  else if (ev.type === 'pointerup' && d.ins != null && typeof onReorder === 'function'){ const ins = d.ins; drag = null; h.tgt = null; setTarget(h, Object.assign({}, d.home), { keepPos: true }); onReorder(d.id, ins); return; }
  drag = null; h.tgt = null; setTarget(h, d.home, { keepPos: true }); if (S) render();
}
/* press and hold any tile to ask what it is; pinch or scroll the table for the view from above */
let holdTimer = 0; const touches = new Map(); let pinch0 = 0, wheelAt = 0, pinchZ = 1;
function cancelHold(){ if (holdTimer){ clearTimeout(holdTimer); holdTimer = 0; } }
function holdHit(x, y){
  const ev = { clientX: x, clientY: y }, id = pick(ev);
  if (id !== null) return { kind: 'tile', id, t: typeOf(id), own: true };
  const m = pickMain(ev); if (m && m.kind === 'tile' && m.faceUp) return Object.assign(m, { t: typeOf(m.id) });
  return m && m.kind === 'tile' ? Object.assign(m, { t: null }) : null;
}
/* the camera never turns from a press on or just above the rack: the line is the top of the highest rack tile, less a finger's margin */
function rackTop(){ let top = H - handH - stripH; for (const id of hand.keys()){ const q = handXY(id); if (q) top = Math.min(top, q.y - 24); } return top; }
// A press begun during the deal must never throw a tile, even if the
// deal ends before the player lifts their finger in one-tap mode.
let pressedDuringDeal = false;
function onDown(ev){
  pressedDuringDeal = !!dealPhase;
  if (pressedDuringDeal) return;
  touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  if (touches.size === 2){ cancelHold(); orbit = null; pinchZ = lookT.zoom; if (drag){ const h = hand.get(drag.id); if (h && drag.moved){ h.tgt = null; setTarget(h, drag.home, { keepPos: true }); } drag = null; sync(); } const [a, b] = [...touches.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); return; }
  cancelHold();
  const x0 = ev.clientX, y0 = ev.clientY;
  orbit = null;
  if (mode === 'game' && S && y0 < rackTop() && pick(ev) === null){ if (!pickMain(ev)){ orbit = { x0, y0, yaw0: lookT.yaw, tilt0: lookT.tilt, id: ev.pointerId, moved: false }; try { canvas.setPointerCapture(ev.pointerId); } catch(e){} } }
  holdTimer = setTimeout(() => {
    holdTimer = 0; if (touches.size > 1 || (drag && drag.moved)) return;
    const hit = holdHit(x0, y0); if (!hit) return;
    if (drag){ const h = hand.get(drag.id); if (h){ h.tgt = null; setTarget(h, drag.home, { keepPos: true }); } drag = null; }
    noClick = performance.now() + 600;
    if (typeof onHold === 'function') onHold(hit, x0, y0);
  }, window.TW_holdMs || 520);
  dragStart(ev);
}
function onMove(ev){
  if (touches.has(ev.pointerId)) touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  if (touches.size === 2 && pinch0 > 0){
    const [a, b] = [...touches.values()], r = Math.hypot(a.x - b.x, a.y - b.y) / pinch0;
    if (mode === 'game' && S){ lookT.zoom = pinchZ / Math.max(.3, r); clampLook(); if (lookSeat === 0) lookSeat = -1; wake(); }
    return;
  }
  if (orbit && orbit.id === ev.pointerId){
    const dx = ev.clientX - orbit.x0, dy = ev.clientY - orbit.y0;
    if (!orbit.moved && Math.hypot(dx, dy) > 9){ orbit.moved = true; cancelHold(); canvas.style.cursor = 'grabbing'; }
    if (orbit.moved){ const k = 1 / Math.max(320, Math.min(W, H)); lookT.yaw = orbit.yaw0 - dx * k * 1.6; lookT.tilt = orbit.tilt0 + dy * k * 1.1; clampLook(); lookSeat = -1; wake(); return; }
  }
  if (holdTimer){ const t = touches.get(ev.pointerId); if (t && drag && Math.hypot(ev.clientX - drag.x0, ev.clientY - drag.y0) > 9) cancelHold(); }
  if (dragMove(ev) && drag && drag.moved) return;
  if (ev.pointerType !== 'mouse') return;
  const id = pick(ev); if (id !== hoverId){ hoverId = id; canvas.style.cursor = id !== null && canArrange() ? (canThrow() ? 'pointer' : 'grab') : ''; updateHandFx(); }
}
function onUp(ev){
  touches.delete(ev.pointerId); if (touches.size < 2){ if (pinch0 > 0) lookChanged(); pinch0 = 0; } cancelHold();
  if (orbit && orbit.id === ev.pointerId){
    const o = orbit; orbit = null; canvas.style.cursor = '';
    if (o.moved){ noClick = performance.now() + 250; lookChanged(); return; }
    const now = ev.timeStamp || performance.now();
    if (ev.type === 'pointerup' && now - lastTapAt < 400 && lastTapXY && Math.hypot(ev.clientX - lastTapXY.x, ev.clientY - lastTapXY.y) < 40){ lastTapAt = 0; if (lookAway()){ lookHome(); noClick = performance.now() + 250; } }
    else { lastTapAt = now; lastTapXY = { x: ev.clientX, y: ev.clientY }; }
  }
  dragEnd(ev);
}
function onWheel(ev){
  if (mode !== 'game' || !S) return;
  ev.preventDefault();
  const d = Math.max(-60, Math.min(60, ev.deltaMode === 1 ? ev.deltaY * 16 : ev.deltaY));
  lookT.zoom *= Math.exp(d * (ev.ctrlKey ? .01 : .0022)); clampLook(); if (lookSeat === 0) lookSeat = -1; wake();
  clearTimeout(wheelAt); wheelAt = setTimeout(lookChanged, 200);
}
function pickMain(ev){
  if (mode !== 'game' || !S) return null;
  const r = canvas.getBoundingClientRect(), nx = (ev.clientX - r.left) / r.width * 2 - 1, ny = -((ev.clientY - r.top) / r.height * 2 - 1);
  const ray = new T3.Raycaster(); ray.setFromCamera({ x: nx, y: ny }, cam);
  const objs = tiles.filter(o => o.g.visible).map(o => (o.body.matrixWorld.copy(o.g.matrixWorld), o.body)).concat(plaques.map(P => P.base), [marker.top]);
  const hit = ray.intersectObjects(objs, false)[0]; if (!hit) return null;
  if (hit.object === marker.top) return { kind: 'marker' };
  const pl = plaques.findIndex(P => P.base === hit.object); if (pl >= 0) return { kind: 'plaque', pi: pl };
  const o = tiles.find(o => o.body === hit.object); return o ? { kind: 'tile', id: o.id, faceUp: Math.cos(o.rot.x) > .5 } : null;
}
function screenXY(camera, x, y, z){ tmpV.set(x, y, z).project(camera); return { x: (tmpV.x * .5 + .5) * W, y: (-tmpV.y * .5 + .5) * H }; }

/* ---------- tile pictures for the paper panels ---------- */
const IMG = [];
// Draw small batches on the title. A game or book requests the rest at a faster pace.
let encoded = 0, tileRush = 0, tileT = 0, tileMat = null;
function encodeTile(out, t){
  const done = () => { if (++encoded === 42 && typeof injectTileCSS === 'function') injectTileCSS(); };
  if (out.toBlob) out.toBlob(bl => { IMG[t] = bl ? URL.createObjectURL(bl) : out.toDataURL('image/png'); done(); }, 'image/png');
  else { IMG[t] = out.toDataURL('image/png'); done(); }
}
// Small pictures used by the action bar, tips and results. Reuse the
// original faces on Low instead of interrupting a deal with GPU readbacks.
function lowIcons(n){
  const c = document.createElement('canvas'); c.width = 150; c.height = 210;
  const g = c.getContext('2d', { willReadFrequently: true });
  const band = (y, color) => {
    g.beginPath(); g.roundRect(6, y, 138, 174, 11); g.fillStyle = color; g.fill();
  };
  band(26, '#153d30'); band(22, '#29624b'); band(16, '#403625'); band(14, '#c8b69b');
  band(6, '#fff6e1'); band(8, IVORY);
  for (const end = Math.min(42, tileT + n); tileT < end; tileT++){
    g.drawImage(atlasBase, tileT % COLS * CW, Math.floor(tileT / COLS) * CH, CW, CH, 13, 12, 124, 165);
    encodeTile(c, tileT);
  }
}
function renderTileImages(n = 42){
  if (tileT >= 42) return false; // the pictures' CSS is put in by the last encode (see done below), not by the caller
  // 'all of them, now' (a game is starting) used to draw every remaining picture in one go: seconds on a slow machine,
  // right as the deal began. Now none is drawn in that moment: they follow a few at a time while the deal plays
  if (n >= 42){
    if (!tileRush) tileRush = setInterval(() => {
      renderTileImages(4);
      if (tileT >= 42) clearInterval(tileRush);
    }, 50);
    return false;
  }
  if (n <= 0) return false;
  if (!tier && !tileMat && CanvasRenderingContext2D.prototype.roundRect){ lowIcons(n); return false; }
  // Keep the same picture queued while WebGL is unavailable. The next
  // background pass retries it instead of saving an empty readback.
  if (renderer.getContext().isContextLost()) return false;
  const iw = 150, ih = 210;
  // the Low look draws the pictures with its own plain materials: no reflections of a room to work out first (that, and
  // building the rich shaders, was most of a long stall the first time a picture was drawn)
  const lo = tier === 0, sc = new T3.Scene(); sc.environment = lo ? null : envMap();
  if (lo) sc.add(new T3.AmbientLight(0xfff0dc, 1));
  const key = new T3.DirectionalLight(0xFFE8C8, 3.8); key.position.set(-3, 9, 5); key.castShadow = true;
  key.shadow.mapSize.set(512, 512); Object.assign(key.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 1, far: 20 }); key.shadow.radius = 6; key.shadow.bias = -.0005;
  sc.add(key, new T3.HemisphereLight(0xdfe3e6, 0x6a5c48, 1.1));
  const catcher = new T3.Mesh(new T3.PlaneGeometry(6, 6), new T3.ShadowMaterial({ opacity: .28 })); catcher.rotation.x = -Math.PI / 2; catcher.receiveShadow = true; sc.add(catcher);
  const c = new T3.PerspectiveCamera(14.5, iw / ih, .5, 50); c.position.set(0, 7.4, 3.1); c.lookAt(0, .3, .02);
  // the pictures never carry the helper numbers, so they use their own copy of the faces without them
  if (!tileMat){ const tx = new T3.CanvasTexture(atlasBase); tx.colorSpace = T3.SRGBColorSpace; tileMat = M.face.clone(); tileMat.map = tx; }
  const m = makeTileMesh(0); m.face.material = lo ? liteOf(tileMat) : tileMat; if (lo) m.body.material = BODY_MATS().map(liteOf); m.g.position.y = LIE; sc.add(m.g);
  // drawn at full exposure: the table may still be coming up out of the dark
  const oldPR = renderer.getPixelRatio(), oldEx = renderer.toneMappingExposure; renderer.toneMappingExposure = 1;
  // drawn in the corner of the table's own canvas and copied out, so the canvas is never resized (that cost two new drawing buffers a step).
  // The canvas is opaque (so the page can put it on screen without blending it over anything), so each picture is drawn twice,
  // over black and over white: the difference gives back the soft shadow's transparency exactly
  const corner = canvas.width >= iw * 2 && canvas.height >= ih;
  if (!corner){ renderer.setPixelRatio(1); renderer.setSize(iw * 2, ih, false); }
  const pr = renderer.getPixelRatio(), vw = iw / pr, vh = ih / pr;
  const out = document.createElement('canvas'); out.width = iw; out.height = ih; const g2 = out.getContext('2d');
  // several pictures side by side, each over black then over white, read back from the GPU in one go (a read back stalls the GPU, so they are few)
  const per = Math.max(1, Math.min(6, Math.floor(canvas.width / (iw * 2)))), gl = renderer.getContext(), all = new Uint8Array(iw * 2 * per * ih * 4); let first = true;
  for (const end = Math.min(42, tileT + n); tileT < end;){
    const batch = Math.min(per, end - tileT);
    renderer.setScissorTest(true);
    for (let j = 0; j < batch; j++){
      m.face.geometry = faceGeos[tileT + j];
      for (let w = 0; w < 2; w++){
        const x = (j * 2 + w) * vw; renderer.setClearColor(w ? 0xffffff : 0x000000, 1); renderer.setScissor(x, 0, vw, vh); renderer.setViewport(x, 0, vw, vh); renderer.clear();
        renderer.shadowMap.needsUpdate = first; first = false; renderer.render(sc, c);
      }
    }
    renderer.setScissorTest(false);
    gl.readPixels(0, 0, iw * 2 * batch, ih, gl.RGBA, gl.UNSIGNED_BYTE, all); // just this strip (a copy of the canvas would take all of it), rows bottom up
    if (gl.isContextLost()) break;
    const rw = iw * 2 * batch * 4;
    for (let j = 0; j < batch; j++, tileT++){
      const img = g2.createImageData(iw, ih), d = img.data;
      for (let y = 0; y < ih; y++) for (let x = 0; x < iw; x++){
        const o = (y * iw + x) * 4, ka = (ih - 1 - y) * rw + (j * 2 * iw + x) * 4, wa = ka + iw * 4;
        const al = 255 - Math.max(all[wa] - all[ka], all[wa + 1] - all[ka + 1], all[wa + 2] - all[ka + 2], 0);
        if (al <= 0) continue;
        const f = 255 / al; d[o] = Math.min(255, all[ka] * f); d[o + 1] = Math.min(255, all[ka + 1] * f); d[o + 2] = Math.min(255, all[ka + 2] * f); d[o + 3] = al;
      }
      g2.putImageData(img, 0, 0);
      // the picture is encoded to PNG by the browser off the main thread (42 encodes in one go were most of a freeze when a game started early)
      encodeTile(out, tileT);
    }
  }
  sc.remove(m.g); renderer.toneMappingExposure = oldEx; renderer.setClearColor(0x000000, 1);
  catcher.geometry.dispose(); key.shadow.map && key.shadow.map.dispose();
  if (!corner){ renderer.setPixelRatio(oldPR); if (ok) resize(); } else if (ok) invalidate();
  if (tileT >= 42){ const l = LITE.get(tileMat); if (l){ LITE.delete(tileMat); l.dispose(); } tileMat.map.dispose(); tileMat.dispose(); tileMat = null; }
  return false;
}

/* ---------- start ---------- */
async function init(host){
  const fonts = document.getElementById('boot').fontsReady;
  const params = new URLSearchParams(location.search), aa = params.get('aa'), q = params.get('q');
  const manual = q != null ? +q : typeof settings !== 'undefined' && settings.quality != null && settings.quality !== 'auto' ? +settings.quality : null;
  try {
    canvas = document.createElement('canvas'); canvas.id = 'gl'; host.appendChild(canvas);
    // Only probe a second context when the GPU could change the antialiasing decision.
    let low = aa != null ? aa === '0' : manual != null ? manual === 0 : lowGuess('');
    if (aa == null && manual == null && !low){
      const gpu = gpuName();
      low = lowGuess(gpu) || isWeak(gpu) && (devicePixelRatio || 1) >= 1.25;
    }
    renderer = new T3.WebGLRenderer({ canvas, antialias: !low, alpha: false, powerPreference: 'high-performance' });
    window.TW_aa = !low;
  } catch (e){ return false; }
  renderer.outputColorSpace = T3.SRGBColorSpace; renderer.toneMapping = T3.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T3.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false; renderer.autoClear = false;
  W = innerWidth; H = innerHeight;
  window.TW_auto = manual == null;
  if (window.TW_auto) tier = detectTier();
  else {
    tier = manual;
    // Keep the manual resolution policy, including the software renderer cap.
    const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
    softGL = !!ext && /SwiftShader|llvmpipe|Software|Basic Render/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
  }
  const learned = window.TW_auto ? perfSaved() : null;
  if (learned && learned.tier < tier) tier = learned.tier; // size textures for the learned setting
  performance.mark('tw-i0');
  const tick = async p => { if (window.TWprog) TWprog(p); await new Promise(r => setTimeout(r, 0)); };
  // The SVG carries its own fonts and can decode alongside the UI fonts.
  helpersOn = !!settings.helpers;
  await tick(62);
  await Promise.all([fonts.then(() => performance.mark('tw-fonts')), buildAtlas()]);
  performance.mark('tw-atlas');
  await tick(78);
  // Upload the tile faces in a separate task before compiling the first frame.
  if (!tier){ renderer.initTexture(atlasTex); await tick(81); }
  const seg = tier ? 4 : 2;
  bodyGeo = merge([
    roundedBox(TW, IVORY_H, TL, seg, .078).translate(0, TH / 2 - IVORY_H / 2, 0),
    roundedBox(TW, JADE_H + .01, TL, seg, .078).translate(0, -TH / 2 + JADE_H / 2 + .005, 0),
    new T3.BoxGeometry(TW - .07, .035, TL - .07).translate(0, SEAM_Y, 0)
  ]);
  rimGeo = roundedBox(TW, TH, TL, 2, .085);
  for (let t = 0; t < 42; t++) faceGeos.push(faceGeo(t));
  shadowGeo = new T3.PlaneGeometry(TW * 1.78, TL * 1.6);
  makeMaterials(); performance.mark('tw-mats');
  performance.mark('tw-env'); await tick(86);
  buildTable(); buildCups(); buildRack(); buildTiles();
  mainB = makeBatch(scene, true, bodyGeo);
  handB = makeBatch(hscene, false, bodyGeo);
  // nearest first, so the depth test turns away most of the cloth, rug and floor hidden under them (they were drawn first, then painted over)
  mainB.face.renderOrder = handB.face.renderOrder = -4;
  handB.body.renderOrder = mainB.body.renderOrder = -3;
  rackLedge.renderOrder = 1;
  felt.renderOrder = -2; rail.children.forEach(m => m.renderOrder = -1);
  // Low starts without the distant floor, rug or screens. Switching to a
  // richer look builds them once, together with the other rich materials.
  if (!tier) setRoom(false);
  // Both roots stay at identity. Recomputing them would force the entire
  // subtree to multiply its matrices again, even for stationary tiles.
  scene.matrixAutoUpdate = hscene.matrixAutoUpdate = false;
  scene.matrixWorldAutoUpdate = false; hscene.matrixWorldAutoUpdate = false; // draw() brings the matrices up to date once, before the batches read them
  performance.mark('tw-build'); await tick(94);
  ok = true; if (learned && learned.tier <= tier){ tier = learned.tier; pxCap = Math.max(Math.min(1, devicePixelRatio || 1), learned.px); fps30 = !!learned.f30; window.TW_fps30 = fps30; if (learned.ts) setTableScale(Math.max(.75, learned.ts)); if (learned.room === false) setRoom(false); applyTier(true); } else { applyTier(); if (!tier && window.TW_auto && lowGuess()) setTableScale(.75); } // drawing in software: the moving table smaller from the start
  performance.mark('tw-tier');
  qHold = performance.now() + 1500;
  window.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || coveredHome()) return; if (mode === 'game' || tier === 0){ if (par.tx || par.tz){ par.tx = 0; par.tz = 0; wake(); } return; } par.tx = (e.clientX / W - .5) * -.35; par.tz = (e.clientY / H - .5) * -.22; wake(true); });
  window.addEventListener('resize', resize);
  // the graphics chip can be taken away (a Chromebook short of memory does this). The browser usually gives it back:
  // then everything is sent to it again and the table is drawn. If it does not come back soon, say so plainly
  let lostT = 0;
  canvas.addEventListener('webglcontextlost', () => {
    glUnavailable = true; dealFence = null; skippedMs = 0;
    clearTimeout(lostT); lostT = setTimeout(() => glLost(true), 4000);
    // Detach Three's old GPU dispose handlers now, before a tier change
    // or resize can try to free stale buffers in the replacement context.
    // The geometry arrays and canvas pixels remain available for upload.
    for (const sc of [scene, hscene, lowScene]) sc?.traverse(o => o.geometry?.dispose());
    for (const t of TEXS()) t.dispose();
    tileMat?.map.dispose(); tableCopy?.dispose(); lowTex?.dispose();
    clearShadow(spot); clearShadow(hspot);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    glUnavailable = false;
    clearTimeout(lostT); glLost(false);
    // Three uploads the canvas textures again, but the room reflections
    // lived only on the GPU. Rebuild them even if the title hides the table.
    envTex = null;
    scene.environment = hscene.environment = tier ? envMap() : null;
    homeWarmed = false;
    invalidate(); // redraw shadows and recapture the settled board
  });
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerleave', () => { hoverId = null; updateHandFx(); });
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('dblclick', ev => { if (mode === 'game' && S && lookAway() && !pickMain(ev) && ev.clientY < H - handH - stripH * .5){ lookHome(); noClick = performance.now() + 250; } });
  canvas.addEventListener('contextmenu', e => { if (mode === 'game') e.preventDefault(); });
  canvas.addEventListener('click', e => { if (performance.now() < noClick) return; if (pressedDuringDeal || dealPhase){ pressedDuringDeal = false; finishDeal?.(); return; } const id = pick(e); if (id !== null){ const b = document.querySelector(`#hand [data-id="${id}"]`); if (b) b.click(); return; } const hit = pickMain(e); if (hit) explainHit(hit); else if (S && S.ui && S.ui.mode === 'read') S.ui.resolve(); });
  setMode('home');
  window.TW_V = { tiles, hand, cam, hcam, scene, hscene, renderer, M, spot, hspot, get handH(){ return handH; }, get lessonDbg(){ const r = (lessonPts || []).map(q => screenXY(cam, q[0], q[1], q[2])); return { n: r.length, top: Math.min(...r.map(a => a.y)), bot: Math.max(...r.map(a => a.y)), lessonTop, H, handH, stripH, ct: Object.assign({}, ct), cv: Object.assign({}, cv) }; }, get camDbg(){ return { cv: Object.assign({}, cv), ct: Object.assign({}, ct), look: Object.assign({}, look), push, pushT, pushZoom, tableView, W, H, handH, stripH, playX, playZ }; } };
  window.TW_dragdbg = () => ({ drag: drag && { id: drag.id, moved: drag.moved, ins: drag.ins, out: drag.out }, canArrange: canArrange(), canThrow: canThrow(), handH, H });
  return true;
}
function glLost(on){
  let el = document.getElementById('glLost');
  if (!on){ if (el) el.hidden = true; return; }
  if (!el){
    el = document.createElement('div'); el.id = 'glLost'; el.className = 'paper'; el.setAttribute('role', 'alertdialog');
    el.style.cssText = 'position:fixed;z-index:90;left:50%;top:50%;transform:translate(-50%,-50%);width:min(340px,calc(100% - 32px));padding:18px 20px;display:flex;flex-direction:column;gap:10px;align-items:flex-start';
    el.innerHTML = '<b style="font-size:20px">The table went dark</b><span data-gltext></span><button class="tbtn prime" data-glreload>Reload the game</button>';
    el.querySelector('[data-glreload]').onclick = () => location.reload();
    document.body.appendChild(el);
  }
  el.querySelector('[data-gltext]').textContent = 'Your device ran short of graphics memory.' + (S && S.mode === 'play' ? ' Your game is saved.' : ''); // only a regular game is saved turn by turn
  el.hidden = false;
}
function setMode(m){
  clearDealFence(); skippedMs = 0;
  const fromHome = coveredHome();
  mode = m; Object.assign(lookT, LOOK0); Object.assign(look, LOOK0); lookSeat = 0; orbit = null; lookChanged();
  if (!ok) return;
  if (m !== 'game'){
    // The previous hand is already covered. A preview always opens on the
    // settled sample table, even if a player just left a moving hand.
    stillLife();
    flipF = -1; flipWind = null; marker.g.rotation.x = marker.g.position.y = 0;
    for (const P of plaques){
      P.flipF = null; P.g.rotation.x = P.tip; P.shown = null; P.key = '';
    }
    push = pushV = pushT = settle = settleV = 0;
    fixtures(1);
  } else if (fromHome){
    // No title tiles should appear on the first card or wash into a lesson.
    for (const o of tiles){
      o.zone = 'pile'; o.active = false; o.landSnd = null;
      o.tgt = { x: 0, y: Y_UNDER, z: 0, rx: DOWN, ry: 0, rz: 0, sc: 1 };
      snap(o);
    }
    homeYaw = par.x = par.z = par.tx = par.tz = 0;
  }
  // A covered title needs no camera move into the opening card. The
  // lesson-to-table transition stays in game mode and keeps its tween.
  if (fromHome || m !== 'game'){
    camInit = false;
    rackY = rackGroup.position.y = 0; rackLedge.position.y = -.3;
  }
  resize();
}
/* waits inside the deal end early when the player taps: the tiles finish their trip quickly instead of jumping */
let hurryWait = [];
function pause(ms){
  return new Promise((res, rej) => {
    const my = token, done = () => { clearTimeout(t); hurryWait = hurryWait.filter(f => f !== done); my === token ? res() : rej(ABORT); };
    const t = setTimeout(done, ms * speed()); hurryWait.push(done);
  });
}
function hurry(){
  if (!ok) return false;
  const any = dealPhase !== 0 || hurryWait.length || tiles.some(o => o.wait > 0 || o.pendingHand) || [...hand.values()].some(h => h.wait > 0);
  for (const o of tiles){ o.wait = 0; } for (const h of hand.values()) h.wait = 0;
  hurryUntil = performance.now() + 450; [...hurryWait].forEach(f => f()); wake();
  return any;
}
const dealing = () => dealPhase !== 0;
async function deal(showCard){
  if (!ok || mode !== 'game' || autotest){ if (dealPhase === 'wash') dealPhase = 0; return; }
  const my = token, button = document.getElementById('finishDeal');
  dealRunning = my; clearTimeout(washT);
  try {
    const card = showCard?.();
    let fast = reduced();
    const rackOut = [...hand.values()].some(h => h.g.visible);
    const out = rackOut || tiles.some(o => o.g.visible);
    // the last hand goes down into the table, all at once
    if (out){
      // Only a real previous hand needs time to sink. The hidden preview
      // is already under the felt, so the first deal can start immediately.
      const wash = rackOut || tiles.some(o => o.g.visible && o.zone !== 'pile');
      dealPhase = 'wash'; lastHandKey = null; render();
      if (wash) await pause(fast ? 260 : 360);
      else if (!tier){ fixtures(1); turnPos.copy(turnPosT); }
    }
    // Clear the previous hand immediately, but let the player read the opening card before dealing.
    if (card && S.mode === 'play'){ await card; if (my !== token) throw ABORT; }
    lastHandKey = null;
    if (!fast){
      // One tap finishes the whole deal. Keep the opening card and the
      // multiplayer clock independent of this local animation shortcut.
      if (S.mode !== 'net'){
        finishDeal = () => {
          if (my !== token || fast) return;
          fast = true; button.hidden = true;
          handCard.cancel?.();
          hurry();
        };
        button.onclick = finishDeal; button.hidden = false;
        if (card) button.focus({ preventScroll: true });
      }
      // Budget from the first frame after the card. If rendering stalls,
      // don't add every missed animation on top of the elapsed time.
      const start = performance.now(), packets = 17 * DEAL_GAP * 1000 + 480;
      const waitUntil = async (end, duration) => {
        const scale = speed();
        if (S.mode === 'net') return pause(duration);
        const remaining = start + end * scale - performance.now();
        if (remaining > 0) await pause(Math.min(duration, remaining / scale));
        // More than a tile flight late: finish exactly as a tap would.
        if (performance.now() > start + end * scale + 300) fast = true;
      };
      dealPhase = 1;
      if (out) sync(); else render();
      await waitUntil(860, 860);
      if (!fast){
        dealPhase = 2; sync();
        await waitUntil(860 + packets, packets);
      }
    }
    // The rack is already sorted. Use the same final layout for every path,
    // even if the player tapped before the first packet reached their rack.
    button.hidden = true;
    dealPhase = 4; sync();
    if (fast){
      for (const o of tiles){
        if (o.pendingHand) doXfer(o);
        if (o.g.visible && o.tgt){ o.wait = 0; o.landSnd = null; snap(o); }
      }
      for (const h of hand.values()){
        if (h.g.visible && h.tgt){ h.wait = 0; h.landSnd = null; snap(h); }
      }
      wake();
    } else await pause(400);
  } finally {
    if (dealRunning === my){
      dealPhase = 0; dealRunning = false; finishDeal = null;
      button.hidden = true; button.onclick = null;
      if (S && mode === 'game') render();
    }
  }
}
function warmUp(){
  setTimeout(prewarm, 500);
  // The title fades in over the table, so the lamp is ready for a preview.
  expo = 1;
  expoT = 1; expoK = 1.5; booting = false;
  if (ok){ renderer.toneMappingExposure = Math.max(.02, expo); wake(); }
}
function pushTo(pi, amt = 1){
  swellT = 1; wake(); // every win: the lamp warms and the hand gets its stage, whether or not the camera moves
  if (reduced()) return;
  // the winning hand lies in the middle of the cloth: lean in on it
  pushT = amt;
  if (W < 720 && W < H){ pushT = 1; pushZoom = 0; } else pushZoom = .14;
  pushX = 0; pushZ = 2.4;
  wake();
}
function nudge(id){ const h = hand.get(id); if (h && h.tgt){ h.fx = { kind: 'shake', t: 0, dur: reduced() ? .01 : .3 }; h.active = true; wake(false, true); } } // a small no: side to side, once
function handXY(id){ const h = hand.get(id); if (!h || !h.g.visible) return null; const q = h.tgt || h.pos, y = q._b ? q._b.y : q.y; return screenXY(hcam, q.x, y + STAND, q.z); } // where the tile rests: a chosen tile's lift does not count as the rack moving
function seatXY(pi, v = 7){ const [x, z] = seatXZ(pi, 0, v); return screenXY(cam, x, 0, z); }
/* the match waits for a thrown tile to come to rest before anything else happens */
const flying = id => { const o = tiles[id]; return !!(o && o.active && (o.g.visible || o.pendingMain) && (o.tw || o.wait > 0 || o.pendingMain)); };
function whenLanded(id, max = 1400){
  return new Promise(res => {
    const tile = tiles[id], o = tile && tile.where === 'hand' && !tile.pendingMain ? hand.get(id) : tile, t0 = performance.now();
    if (!o || autotest || window.TW_fast) return res();
    const iv = setInterval(() => {
      const tg = o.tgt, err = tg ? Math.abs(tg.x - o.pos.x) + Math.abs(tg.y - o.pos.y) + Math.abs(tg.z - o.pos.z) : 0;
      if (!o.active || (!o.tw && !o.pendingMain && o.wait <= 0 && err < .04) || performance.now() - t0 > max){ clearInterval(iv); res(); }
    }, 24);
  });
}
function tileXY(id){ const o = tiles[id]; if (!o || !o.g.visible) return null; const q = o.tgt || o.pos; return screenXY(cam, q.x, q.y, q.z); }
function tilePx(id){ const o = tiles[id]; if (!o || !o.g.visible) return 0; o.g.updateMatrixWorld(); const a = new T3.Vector3(-.5, .35, 0).applyMatrix4(o.g.matrixWorld).project(cam), b = new T3.Vector3(.5, .35, 0).applyMatrix4(o.g.matrixWorld).project(cam); return Math.hypot((a.x - b.x) * W / 2, (a.y - b.y) * H / 2); }
function pointXY(x, z, y = 0){ return screenXY(cam, x, y, z); }
/* where the next tile will be drawn from, so the count can sit beside it */
function plaqueXY(s){ const P = plaques[s]; if (!P || !P.g.visible) return null; return screenXY(cam, P.g.position.x, P.g.position.y, P.g.position.z); }
function wallXY(){ if (!S || !S.wall || !S.wall.length) return null; const o = tiles[S.wall[0].id]; if (!o || !o.g.visible) return null; const q = o.tgt || o.pos; return screenXY(cam, q.x, q.y + .9, q.z); }
return { flying, winBeat, lookAtSeat, lookHome, get looking(){ return lookAway(); }, get lookSeat(){ return lookSeat; }, wallXY, plaqueXY, retype, resetTypes, hurry, dealing, warmUp, prof: { start(label, sync, passive = false){ prof.on = true; prof.label = label; prof.sync = !!sync; if (!passive) wake(); }, label(l){ prof.label = l; }, stop(){ prof.on = false; return prof.frames.splice(0); } }, init, sync, setMode, setTableView, get tableView(){ return tableView; }, setHelpers, whenLanded, tileXY, tilePx, pointXY, seatXZ, rackOrder, deal, pushTo, nudge, applyTheme, renderTileImages, get tilesDone(){ return tileT >= 42 && encoded >= 42; }, handXY, seatXY, slow(ms = 520){ slowUntil = performance.now() + ms; wake(); }, IMG, get ok(){ return ok; }, setFocus(id){ focusId = id; updateHandFx(); }, fx: updateHandFx, invalidate, positionLabels, setCos(o){ cos = Object.assign({ back: null, lamp: null, tint: 0xffffff, light: false }, o); if (ok && theme) applyTheme(theme); }, thump(a = 1, lamp = false){ if (!ok || reduced()) return; settleV -= a * .35; if (lamp) flick = 1; wake(); }, resize, setTier, stepDown, setTableScale, setRoom, get smallFlips(){ return smallFlips; }, get tier(){ return tier; }, get gpu(){ return window.TW_gpu; } };
})();
