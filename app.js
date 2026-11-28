{
'use strict';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtN = (n, d = 1) => n.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const cmTxt = n => fmtN(n, n % 1 ? 1 : 0);

/* ---------- Daten ---------- */
const MATS = [
  { id: 'beton-grau', name: 'Betonoptik grau', fin: 'matt', cm: 150, fmt: [60, 120], v: .05 },
  { id: 'marmor-weiss', name: 'Marmoroptik weiß', fin: 'poliert', cm: 150, fmt: [60, 120], gloss: .5, v: .02 },
  { id: 'marmor-nero', name: 'Marmoroptik Nero', fin: 'poliert', cm: 150, fmt: [60, 120], gloss: .5, v: .03 },
  { id: 'stein-greige', name: 'Steinoptik greige', fin: 'matt', cm: 150, fmt: [60, 60], v: .05 },
  { id: 'travertin-beige', name: 'Travertinoptik', fin: 'matt', cm: 150, fmt: [60, 120], v: .05 },
  { id: 'terrazzo-hell', name: 'Terrazzo hell', fin: 'matt', cm: 110, fmt: [60, 60], v: .02 },
  { id: 'holz-eiche', name: 'Holzoptik Eiche', fin: 'matt', cm: 150, fmt: [20, 120], v: .12 },
  { id: 'uni-weiss', name: 'Uni weiß glänzend', fin: 'glänzend', cm: 150, fmt: [30, 60], gloss: .6, v: .015 },
  { id: 'uni-sand', name: 'Uni sand', fin: 'matt', cm: 150, fmt: [30, 60], v: .03 },
  { id: 'uni-anthrazit', name: 'Uni anthrazit', fin: 'matt', cm: 150, fmt: [30, 60], v: .03 },
];
MATS.forEach(m => { m.src = 'tex/' + m.id + '.webp'; m.thumb = m.src; });
const FORMATS = [[30, 30], [30, 60], [60, 60], [80, 80], [90, 90], [100, 100], [60, 120], [120, 120], [120, 280], [20, 120], [10, 20]];
const WASTE = 1.15; // Verschnitt immer 15 %
const PATTERNS = [['kreuz', 'Kreuzfuge'], ['halb', 'Halbverband'], ['drittel', 'Drittelverband'], ['fisch', 'Fischgrät']];
const JW = [1.5, 2, 3, 5];
const JC = [['weiß', '#efeee9'], ['silbergrau', '#c2c3c1'], ['zementgrau', '#8d8e8b'], ['anthrazit', '#4a4b4d'], ['schwarz', '#242425'], ['bahamabeige', '#c9bba1']];
const HEIGHTS = [['voll', 'raumhoch'], [120, '1,20 m'], [150, '1,50 m'], [200, '2,00 m']];
const SLOTS = [
  { id: 'waschtisch', name: 'Waschtisch', opts: [['waschtisch-eiche', 'Eiche, Becken rund'], ['waschtisch-weiss', 'Weiß matt, Becken eckig'], ['waschtisch-anthrazit', 'Anthrazit, Becken rund']] },
  { id: 'spiegel', name: 'Spiegel', opts: [['spiegel-led', 'LED-Spiegel 80 × 66'], ['spiegel-rund', 'Rund Ø 70, schwarz']] },
  { id: 'wc', name: 'WC', opts: [['wc-weiss', 'Wand-WC weiß'], ['wc-schwarz', 'Wand-WC schwarz matt']] },
  { id: 'dusche', name: 'Dusche', opts: [['dusche-schwarz', 'Glas, Profil schwarz'], ['dusche-chrom', 'Glas, Profil chrom']] },
];
const LAYER_ORDER = ['dusche', 'waschtisch', 'spiegel', 'wc'];
const OPT_NAME = {}; SLOTS.forEach(s => s.opts.forEach(([k, n]) => OPT_NAME[k] = s.name + ' · ' + n));

const S = {
  photo: null, sample: true, step: 'fliesen', kind: 'boden', sel: null,
  surfaces: [], holes: [],
  t: {
    boden: { mat: 'beton-grau', fw: 120, fh: 60, pat: 'drittel', jw: 2, jc: 'silbergrau' },
    wand: { mat: 'marmor-weiss', fw: 60, fh: 120, pat: 'kreuz', jw: 2, jc: 'weiß' },
  },
  height: 'voll', light: .85,
  slots: { dusche: 'dusche-schwarz', waschtisch: 'waschtisch-eiche', spiegel: 'spiegel-led', wc: 'wc-weiss' },
  items: [], selItem: null, variants: [], auto: null,
};
const DEFAULTS = JSON.parse(JSON.stringify({ t: S.t, height: S.height, light: S.light, slots: S.slots }));
let SCENE = null, uid = 1;
const layerImg = {}, texCache = new Map(), texLoading = new Map();
const view = $('#view'), vctx = view.getContext('2d', { willReadFrequently: true });
const ovl = $('#ovl'), stage = $('#stage'), wrap = $('#wrap');
let shade = null;            // {w,h,d} kleine, weichgezeichnete Helligkeitskarte des Fotos
let resultCanvas = null;     // letztes Vollbild
let dl = null;               // downloads capability
let disp = 1, margin = 0;

/* ---------- Hilfen ---------- */
const matById = id => MATS.find(m => m.id === id) || MATS[0];
function toast(msg) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 2600); }
function busy(msg) { const b = $('#busy'); if (msg) { b.textContent = msg; b.hidden = false; } else b.hidden = true; }
function loadImg(src) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Bild nicht geladen: ' + src)); i.src = src; }); }
function canvasOf(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
function hash(a, b, c) { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; }

/* Homographie: 4 Punktpaare (src -> dst) */
function homography(src, dst) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  for (let c = 0; c < 8; c++) {
    let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    const d = A[c][c] || 1e-12;
    for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / d; if (f) { for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c]; } }
  }
  const h = b.map((v, i) => v / (A[i][i] || 1e-12)); h.push(1); return h;
}
function inv3(m) {
  const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C || 1e-12;
  return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, -(a * f - c * d) / det, C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
}
const apply = (h, [x, y]) => { const w = h[6] * x + h[7] * y + h[8]; return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w]; };
function inPoly(pts, x, y) { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }

/* ---------- Texturen (mit Mip-Stufen) ---------- */
function buildLevels(src, maxSide) {
  const k = Math.min(1, maxSide / Math.max(src.width, src.height));
  let w = Math.round(src.width * k), h = Math.round(src.height * k);
  let c = canvasOf(w, h); let g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, w, h);
  const levels = [{ w, h, d: g.getImageData(0, 0, w, h).data }];
  while (w > 8 && h > 8 && levels.length < 7) {
    const c2 = canvasOf(w / 2, h / 2), g2 = c2.getContext('2d', { willReadFrequently: true }); g2.imageSmoothingQuality = 'high'; g2.drawImage(c, 0, 0, c2.width, c2.height);
    c = c2; w = c2.width; h = c2.height; levels.push({ w, h, d: g2.getImageData(0, 0, w, h).data });
  }
  return levels;
}
function ensureTex(mat) {
  if (texCache.has(mat.id)) return Promise.resolve(texCache.get(mat.id));
  if (texLoading.has(mat.id)) return texLoading.get(mat.id);
  const p = (mat.canvas ? Promise.resolve(mat.canvas) : loadImg(mat.src)).then(img => {
    const t = { levels: buildLevels(img, 1024) };
    if (mat.faces && mat.faces.length > 1) t.faces = mat.faces.map((c, n) => n ? buildLevels(c, 1024) : t.levels).filter(l => l.length === t.levels.length && l[0].w === t.levels[0].w && l[0].h === t.levels[0].h);
    texCache.set(mat.id, t); texLoading.delete(mat.id);
    if (texCache.size > 6) { const used = new Set([S.t.boden.mat, S.t.wand.mat]); for (const k of texCache.keys()) { if (!used.has(k) && texCache.size > 6) texCache.delete(k); } }
    return t;
  });
  texLoading.set(mat.id, p); return p;
}

/* ---------- Foto & Lichtkarte ---------- */
function makeShade(photo) {
  const f = 6, w = Math.ceil(photo.width / f), h = Math.ceil(photo.height / f);
  const c = canvasOf(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(photo, 0, 0, w, h);
  const px = g.getImageData(0, 0, w, h).data, L = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) { const r = px[i * 4] / 255, gg = px[i * 4 + 1] / 255, b = px[i * 4 + 2] / 255; L[i] = Math.pow(.2126 * r + .7152 * gg + .0722 * b, 2.2) + .004; }
  // Kleine dunkle/helle Dinge im Foto (Armaturen, alte Fugen) sollen keine Flecken auf neuen Fliesen machen:
  // erst grob weichzeichnen, dann jeden Wert auf ±22 % um diesen groben Verlauf begrenzen, dann fein weichzeichnen.
  const big = boxBlur(L, w, h, 7, 2);
  for (let k = 0; k < w * h; k++) { const lo = big[k] * .78, hi = big[k] * 1.22; if (L[k] < lo) L[k] = lo; else if (L[k] > hi) L[k] = hi; }
  const fine = boxBlur(L, w, h, 2, 2); L.set(fine);
  return { w, h, d: L, f };
}
function boxBlur(src, w, h, R, passes) {
  let a = Float32Array.from(src); const tmp = new Float32Array(w * h);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let k = -R; k <= R; k++) { const xx = x + k; if (xx >= 0 && xx < w) { s += a[y * w + xx]; n++; } } tmp[y * w + x] = s / n; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let k = -R; k <= R; k++) { const yy = y + k; if (yy >= 0 && yy < h) { s += tmp[yy * w + x]; n++; } } a[y * w + x] = s / n; }
  }
  return a;
}
function shadeAt(x, y) { // x,y in Fotopixeln
  const s = shade, fx = Math.min(s.w - 1.001, Math.max(0, x / s.f - .5)), fy = Math.min(s.h - 1.001, Math.max(0, y / s.f - .5));
  const x0 = fx | 0, y0 = fy | 0, ax = fx - x0, ay = fy - y0, i = y0 * s.w + x0;
  return (s.d[i] * (1 - ax) + s.d[i + 1] * ax) * (1 - ay) + (s.d[i + s.w] * (1 - ax) + s.d[i + s.w + 1] * ax) * ay;
}
function setPhoto(canvas, sample, blob) {
  S.photo = canvas; S.sample = sample; S.photoBlob = blob || null; shade = makeShade(canvas); baseCache.clear();
}
const baseCache = new Map();
function baseData(scale) {
  const key = scale.toFixed(3); if (baseCache.has(key)) return baseCache.get(key);
  const W = Math.round(S.photo.width * scale), H = Math.round(S.photo.height * scale);
  const c = canvasOf(W, H), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(S.photo, 0, 0, W, H);
  const d = { W, H, data: g.getImageData(0, 0, W, H) }; if (baseCache.size > 3) baseCache.clear(); baseCache.set(key, d); return d;
}

/* ---------- Verlegemuster ---------- */
// liefert in R: d (cm Abstand zur Fliesenkante, <0 = Fuge), lu/lv (cm entlang/quer zur Längsseite), L/Wd (Fliesenmaße), id
function makePattern(st, surf) {
  const j = st.jw / 10, fw = st.fw, fh = st.fh, L = Math.max(fw, fh), Wd = Math.min(fw, fh), R = { d: 0, lu: 0, lv: 0, id: 0 };
  const offU = surf.w / 2 - fw / 2, offV = surf.kind === 'boden' ? surf.h / 2 - fh / 2 : 0;
  if (st.pat === 'fisch' && L / Wd >= 2) {
    const Lp = L + j, Wp = Wd + j, K = Math.ceil((Lp + Wp) / (2 * Wp)) + 1, s2 = Math.SQRT1_2;
    return (u, v) => {
      u -= surf.w / 2; v -= offV;
      const x = (u + v) * s2, y = (v - u) * s2, a = (x + y) / (2 * Wp), b = (x - y) / (2 * Lp), a0 = Math.floor(a), b0 = Math.floor(b);
      for (let ai = a0; ai >= a0 - K; ai--) for (let bi = b0 - 1; bi <= b0 + 1; bi++) {
        const rx = x - (Wp * ai + Lp * bi), ry = y - (Wp * ai - Lp * bi);
        if (rx >= 0 && rx < Lp && ry >= 0 && ry < Wp) { R.lu = rx; R.lv = ry; R.d = Math.min(rx, L - rx, ry, Wd - ry); R.id = hash(ai, bi, 1); return R; }
        if (rx >= 0 && rx < Wp && ry >= Wp && ry < Wp + Lp) { const t = ry - Wp; R.lu = t; R.lv = rx; R.d = Math.min(rx, Wd - rx, t, L - t); R.id = hash(ai, bi, 2); return R; }
      }
      R.d = -1; R.id = 0; return R;
    };
  }
  const cw = fw + j, ch = fh + j, land = fw >= fh, n = st.pat === 'halb' ? 2 : st.pat === 'drittel' ? 3 : 0;
  const shift = (k, len) => n ? (((k % n) + n) % n) * len / n : 0;
  return (u, v) => {
    u -= offU; v -= offV;
    let col, row, cu, cv;
    if (land) { row = Math.floor(v / ch); const uu = u + shift(row, cw); col = Math.floor(uu / cw); cu = uu - col * cw; cv = v - row * ch; }
    else { col = Math.floor(u / cw); const vv = v + shift(col, ch); row = Math.floor(vv / ch); cu = u - col * cw; cv = vv - row * ch; }
    R.d = Math.min(cu, fw - cu, cv, fh - cv);
    if (land) { R.lu = cu; R.lv = cv; } else { R.lu = cv; R.lv = cu; }
    R.id = hash(col, row, 7); return R;
  };
}

/* ---------- Rendern ---------- */
const maskCanvas = canvasOf(8, 8), mctx = maskCanvas.getContext('2d', { willReadFrequently: true });
function surfacePoly(surf, scale) {
  if (surf.Hm) { const m = surf.Hm; return { H: [m[0] * scale, m[1] * scale, m[2] * scale, m[3] * scale, m[4] * scale, m[5] * scale, m[6], m[7], m[8]], poly: surf.clip.map(([x, y]) => [x * scale, y * scale]) }; }
  const h = surf.kind === 'wand' && S.height !== 'voll' ? Math.min(surf.h, S.height) : surf.h;
  const H = homography([[0, 0], [surf.w, 0], [surf.w, surf.h], [0, surf.h]], surf.quad.map(([x, y]) => [x * scale, y * scale]));
  return { H, poly: [[0, 0], [surf.w, 0], [surf.w, h], [0, h]].map(p => apply(H, p)) };
}
function drawSurface(out, W, H, surf, scale) {
  const st = S.t[surf.kind], mat = matById(st.mat), tex = texCache.get(mat.id);
  if (!tex) return false;
  const { H: Hm, poly } = surfacePoly(surf, scale);
  if (poly.some(p => !isFinite(p[0]) || !isFinite(p[1]))) return true;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of poly) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  x0 = Math.max(0, Math.floor(x0) - 1); y0 = Math.max(0, Math.floor(y0) - 1); x1 = Math.min(W, Math.ceil(x1) + 1); y1 = Math.min(H, Math.ceil(y1) + 1);
  if (x1 <= x0 || y1 <= y0) return true;
  if (maskCanvas.width !== W || maskCanvas.height !== H) { maskCanvas.width = W; maskCanvas.height = H; }
  mctx.globalCompositeOperation = 'source-over'; mctx.clearRect(0, 0, W, H);
  mctx.beginPath(); poly.forEach(([x, y], i) => i ? mctx.lineTo(x, y) : mctx.moveTo(x, y)); mctx.closePath();
  mctx.fillStyle = '#000'; mctx.fill(); mctx.lineWidth = 1.2; mctx.strokeStyle = '#000'; mctx.stroke();
  mctx.globalCompositeOperation = 'destination-out';
  for (const hole of S.holes) { mctx.beginPath(); hole.pts.forEach(([x, y], i) => i ? mctx.lineTo(x * scale, y * scale) : mctx.moveTo(x * scale, y * scale)); mctx.closePath(); mctx.fill(); }
  if (surf.alpha) { mctx.globalCompositeOperation = 'destination-in'; mctx.imageSmoothingQuality = 'high'; mctx.drawImage(surf.alpha, 0, 0, W, H); }
  mctx.globalCompositeOperation = 'source-over';
  const bw = x1 - x0, bh = y1 - y0, md = mctx.getImageData(x0, y0, bw, bh).data;
  const Hi = inv3(Hm), [a, b, c, d, e, f, g, h, i] = Hi;
  // Lichtverlauf der Fläche: glatter, robuster Verlauf (ignoriert alte Möbel/Flecken) + begrenzte lokale Schatten
  const fit = fitLight(md, bw, bh, x0, y0, scale, Hi, surf), light = S.light, [q0, q1, q2, q3, q4, q5] = fit.c, qlo = fit.lo, qhi = fit.hi, qm = fit.mean, iw = 2 / surf.w, ih = 2 / surf.h;
  const dw = S.sample ? 1 : .35; // Kundenfoto: lokale Flecken (alte Möbel, alte Fliesen) nur schwach übernehmen
  const pat = makePattern(st, surf);
  const faces = tex.faces && tex.faces.length > 1 ? tex.faces : null, nf = faces ? faces.length : 1;
  const lv = tex.levels, single = !!mat.single, L = Math.max(st.fw, st.fh), Wd = Math.min(st.fw, st.fh);
  const natL = single && mat.nat ? mat.nat[0] : L, ppc = single ? lv[0].w / natL : lv[0].w / mat.cm; // Texel pro cm (Stufe 0)
  const imgH = single ? lv[0].h / ppc : 0, exL = Math.max(0, natL - L), exW = Math.max(0, imgH - Wd);
  const jc = (JC.find(x => x[0] === st.jc) || JC[0])[1], jr = parseInt(jc.slice(1, 3), 16), jg = parseInt(jc.slice(3, 5), 16), jb = parseInt(jc.slice(5, 7), 16);
  const gloss = mat.gloss || 0, vary = mat.v ?? .04, od = out.data;
  for (let y = 0; y < bh; y++) {
    const py = y + y0 + .5;
    for (let x = 0; x < bw; x++) {
      const mi = (y * bw + x) * 4 + 3, ma = md[mi]; if (!ma) continue;
      const px = x + x0 + .5;
      const den = g * px + h * py + i, u = (a * px + b * py + c) / den, v = (d * px + e * py + f) / den;
      const den2 = den + g, du = (a * (px + 1) + b * py + c) / den2 - u, dv = (d * (px + 1) + e * py + f) / den2 - v;
      const den3 = den + h, du2 = (a * px + b * (py + 1) + c) / den3 - u, dv2 = (d * px + e * (py + 1) + f) / den3 - v;
      const fp = Math.max(Math.hypot(du, dv), Math.hypot(du2, dv2)) || .01;
      const R = pat(u, v);
      const un = u * iw - 1, vn = v * ih - 1; let lf = q0 + q1 * un + q2 * vn + q3 * un * un + q4 * un * vn + q5 * vn * vn; if (lf < qlo) lf = qlo; else if (lf > qhi) lf = qhi;
      const lb = Math.exp(lf); let ld = shadeAt(px / scale, py / scale) / lb - 1; if (ld < -.22) ld = -.22; else if (ld > .2) ld = .2; const lr = 1 + ld * dw;
      let s = lb / qm * lr; s = 1 + light * (s - 1); if (s < .3) s = .3; else if (s > 1.7) s = 1.7;
      const cov = Math.min(1, Math.max(0, R.d / fp + .5));
      let r = jr * .9, gg = jg * .9, bb = jb * .9;
      if (cov > 0) {
        const id = R.id, tone = 1 + (((id >>> 8) & 255) / 255 - .5) * vary;
        let lvl = Math.log2(fp * ppc) | 0; if (lvl < 0) lvl = 0; else if (lvl >= lv.length) lvl = lv.length - 1;
        const T = (faces ? faces[(id >>> 19) % nf] : lv)[lvl], k = 1 << lvl; // je Fliese ein anderes Gesicht
        let tx, ty;
        if (single) {
          let uu = R.lu + ((id >>> 3) & 255) / 255 * exL, vv = R.lv + ((id >>> 11) & 255) / 255 * exW; if (id & 1) uu = natL - uu; if (id & 2) vv = imgH - vv; // ein Gesicht in vier Lagen: normal, gedreht, zweimal gespiegelt
          uu = ((uu % (2 * natL)) + 2 * natL) % (2 * natL); if (uu > natL) uu = 2 * natL - uu; vv = ((vv % (2 * imgH)) + 2 * imgH) % (2 * imgH); if (vv > imgH) vv = 2 * imgH - vv;
          tx = uu * ppc; ty = vv * ppc;
        }
        else { tx = (R.lu + (id & 1023) / 1024 * mat.cm) * ppc; ty = (R.lv + ((id >>> 10) & 1023) / 1024 * mat.cm) * ppc; if (id & (1 << 21)) { tx = -tx; ty = -ty; } }
        let X = Math.floor(tx / k) % T.w, Y = Math.floor(ty / k) % T.h; if (X < 0) X += T.w; if (Y < 0) Y += T.h;
        const ti = (Y * T.w + X) * 4; let bev = 1; if (R.d < .12) bev = .9 + .1 * Math.max(0, R.d) / .12;
        const m = tone * bev;
        const tr = T.d[ti] * m, tg = T.d[ti + 1] * m, tb = T.d[ti + 2] * m;
        r = r + (tr - r) * cov; gg = gg + (tg - gg) * cov; bb = bb + (tb - bb) * cov;
      }
      let hl = 0; if (gloss && s > 1.04) hl = gloss * (s - 1.04) * 150;
      const oi = ((y + y0) * W + (x + x0)) * 4, al = ma / 255;
      r = r * s + hl; gg = gg * s + hl; bb = bb * s + hl;
      od[oi] += (Math.min(255, r) - od[oi]) * al; od[oi + 1] += (Math.min(255, gg) - od[oi + 1]) * al; od[oi + 2] += (Math.min(255, bb) - od[oi + 2]) * al;
    }
  }
  return true;
}
function solve6(A) {
  for (let c = 0; c < 6; c++) {
    let p = c; for (let r = c + 1; r < 6; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; const d = A[c][c] || 1e-12;
    for (let r = 0; r < 6; r++) if (r !== c) { const f = A[r][c] / d; if (f) for (let k = c; k < 7; k++) A[r][k] -= f * A[c][k]; }
  }
  return A.map((row, k) => row[6] / (row[k] || 1e-12));
}
function fitLight(md, bw, bh, x0, y0, scale, Hi, surf) {
  const [a, b, c, d, e, f, g, h, i] = Hi, step = Math.max(2, Math.round(Math.sqrt(bw * bh / 1400))), rows = [], ys = [];
  for (let y = 0; y < bh; y += step) for (let x = 0; x < bw; x += step) {
    if (md[(y * bw + x) * 4 + 3] < 200) continue;
    const px = x + x0 + .5, py = y + y0 + .5, den = g * px + h * py + i, un = (a * px + b * py + c) / den * 2 / surf.w - 1, vn = (d * px + e * py + f) / den * 2 / surf.h - 1;
    rows.push([1, un, vn, un * un, un * vn, vn * vn]); ys.push(Math.log(shadeAt(px / scale, py / scale)));
  }
  const n = ys.length;
  if (n < 24) { const m = n ? ys.reduce((p, v) => p + v, 0) / n : 0; return { c: [m, 0, 0, 0, 0, 0], lo: m, hi: m, mean: Math.exp(m) }; }
  const w = new Float64Array(n).fill(1), res = new Float64Array(n); let coef = null;
  const val = (r, cf) => cf[0] + cf[1] * r[1] + cf[2] * r[2] + cf[3] * r[3] + cf[4] * r[4] + cf[5] * r[5];
  for (let it = 0; it < 6; it++) {
    const A = Array.from({ length: 6 }, () => new Float64Array(7));
    for (let k = 0; k < n; k++) { const r = rows[k], wk = w[k]; for (let p = 0; p < 6; p++) { const rp = r[p] * wk; for (let q = 0; q < 6; q++) A[p][q] += rp * r[q]; A[p][6] += rp * ys[k]; } }
    for (let p = 1; p < 6; p++) A[p][p] += n * (p < 3 ? 1e-4 : 3e-3);
    coef = solve6(A);
    for (let k = 0; k < n; k++) res[k] = ys[k] - val(rows[k], coef);
    const abs = Array.from(res, Math.abs).sort((p, v) => p - v), sc = Math.max(.035, 1.5 * abs[n >> 1]);
    for (let k = 0; k < n; k++) { const t = res[k] / sc; w[k] = 1 / (1 + t * t); }
  }
  const fv = rows.map(r => val(r, coef)).sort((p, v) => p - v), med = fv[n >> 1], lo = Math.max(fv[Math.floor(n * .02)], med - .45), hi = Math.min(fv[Math.min(n - 1, Math.floor(n * .98))], med + .3); // Lichtverlauf begrenzen, sonst entstehen dunkle Bänder
  let m = 0; for (const v of fv) m += Math.exp(Math.min(hi, Math.max(lo, v)));
  return { c: coef, lo, hi, mean: m / n };
}
function render(scale = 1, retry = 0) {
  if (!S.photo) return;
  const base = baseData(scale), W = base.W, H = base.H;
  const out = new ImageData(new Uint8ClampedArray(base.data.data), W, H);
  let missing = false;
  const order = [...S.surfaces.filter(s => s.kind === 'boden'), ...S.surfaces.filter(s => s.kind === 'wand')];
  for (const s of order) if (s.on !== false && !drawSurface(out, W, H, s, scale)) missing = true;
  if (view.width !== W || view.height !== H) { view.width = W; view.height = H; }
  vctx.putImageData(out, 0, 0);
  drawFurniture(vctx, scale);
  drawWatermark(vctx, W, H);
  resultFresh = false;
  if (scale === 1) { resultCanvas = resultCanvas || canvasOf(W, H); resultCanvas.width = W; resultCanvas.height = H; resultCanvas.getContext('2d').drawImage(view, 0, 0); resultFresh = !missing; }
  if (missing && retry < 2) loadNeeded().then(() => render(scale, retry + 1));
}
function drawFurniture(ctx, scale) {
  if (S.sample) {
    for (const slot of LAYER_ORDER) { const k = S.slots[slot]; if (k && layerImg[k]) ctx.drawImage(layerImg[k], 0, 0, S.photo.width * scale, S.photo.height * scale); }
  }
  {
    for (const it of S.items) {
      ctx.save();
      if (!it.ownShadow) { ctx.shadowColor = 'rgba(0,0,0,.28)'; ctx.shadowBlur = 24 * scale; ctx.shadowOffsetY = 10 * scale; }
      const x = it.x * scale, y = it.y * scale, w = it.w * scale, h = it.h * scale, v = itemView(it);
      if (v) { const b = straightCanvas(it, v, scale); ctx.drawImage(b.c, b.x, b.y); }
      else if (it.flip) { ctx.translate(x + w, y); ctx.scale(-1, 1); ctx.drawImage(it.img, 0, 0, w, h); } else ctx.drawImage(it.img, x, y, w, h);
      ctx.restore();
    }
  }
}
function loadNeeded() {
  const ids = new Set(S.surfaces.filter(s => s.on !== false).map(s => S.t[s.kind].mat));
  const ps = [...ids].map(id => ensureTex(matById(id)));
  if (ps.length) busy('Lade Material …');
  return Promise.all(ps).then(() => busy(), e => { busy(); toast('Material konnte nicht geladen werden'); console.warn(e); });
}
let rq = 0, fullTimer = 0, resultFresh = false, dq = 1, slow = 0;
function preview() { if (rq) return; rq = requestAnimationFrame(() => { rq = 0; render(.42); }); }
function full() { clearTimeout(fullTimer); fullTimer = setTimeout(() => { cancelAnimationFrame(rq); rq = 0; const sc = S.step === 'ergebnis' ? 1 : dq, t0 = performance.now(); render(sc); const ms = performance.now() - t0; if (sc === dq && dq > .6) { slow = ms > 650 ? slow + 1 : 0; if (slow >= 2) { dq = dq === 1 && ms < 1100 ? .75 : .6; slow = 0; } } drawOverlay(); scheduleSave(); if (S.step === 'ergebnis') prepareShare(); }, 16); }

/* ---------- Bühne & Overlay ---------- */
function layout() {
  if (!S.photo) return;
  const W = S.photo.width, H = S.photo.height;
  margin = S.step === 'flaechen' ? Math.round(.09 * Math.max(W, H)) : 0;
  const cs = getComputedStyle(wrap), px = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight), py = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
  const bw = wrap.clientWidth - px;
  if (innerWidth <= 900 && !document.body.classList.contains('full')) { const want = Math.round(Math.min(innerHeight * .7, bw * (H + 2 * margin) / (W + 2 * margin)) + py); if (Math.abs(wrap.clientHeight - want) > 1) wrap.style.height = want + 'px'; }
  else if (wrap.style.height) wrap.style.height = '';
  const bh = wrap.clientHeight - py;
  disp = Math.max(.05, Math.min(bw / (W + 2 * margin), bh / (H + 2 * margin)));
  stage.style.width = (W + 2 * margin) * disp + 'px'; stage.style.height = (H + 2 * margin) * disp + 'px';
  Object.assign(view.style, { left: margin * disp + 'px', top: margin * disp + 'px', width: W * disp + 'px', height: H * disp + 'px' });
  ovl.setAttribute('viewBox', `${-margin} ${-margin} ${W + 2 * margin} ${H + 2 * margin}`);
  drawOverlay();
}
new ResizeObserver(() => layout()).observe(wrap);
const NS = 'http://www.w3.org/2000/svg';
function svgEl(tag, attrs, parent) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); (parent || ovl).appendChild(e); return e; }
function drawOverlay() {
  ovl.replaceChildren();
  if (!S.photo) return;
  const r = 13 / disp, sw = 2 / disp;
  if (S.step === 'flaechen' && S.auto) {
    for (const ln of BadAI.guides(S.auto.m, S.photo.width, S.photo.height)) { const horizon = ln[0][1] === ln[1][1] && ln[0][0] === 0; svgEl('line', { x1: ln[0][0], y1: ln[0][1], x2: ln[1][0], y2: ln[1][1], stroke: horizon ? 'rgba(255,255,255,.45)' : '#00a86b', 'stroke-width': (horizon ? 1 : 3) / disp, 'stroke-dasharray': horizon ? `${6 / disp} ${6 / disp}` : '' }); }
  } else if (S.step === 'flaechen') {
    for (const s of S.surfaces) {
      const sel = S.sel === s.id;
      svgEl('polygon', { points: s.quad.map(p => p.join(',')).join(' '), fill: sel ? 'rgba(0,168,107,.16)' : 'rgba(255,255,255,.06)', stroke: sel ? '#00a86b' : '#fff', 'stroke-width': sel ? sw * 1.4 : sw, 'stroke-dasharray': sel ? '' : `${6 / disp} ${5 / disp}`, 'vector-effect': 'none' });
    }
    for (const hObj of S.holes) {
      const sel = S.sel === hObj.id;
      svgEl('polygon', { points: hObj.pts.map(p => p.join(',')).join(' '), fill: sel ? 'rgba(255,90,90,.22)' : 'rgba(255,90,90,.1)', stroke: '#ff6b6b', 'stroke-width': sw, 'stroke-dasharray': `${5 / disp} ${4 / disp}` });
    }
    const target = S.surfaces.find(s => s.id === S.sel) || S.holes.find(h => h.id === S.sel);
    if (target) {
      const pts = target.quad || target.pts;
      pts.forEach(([x, y], k) => {
        svgEl('circle', { cx: x, cy: y, r: r, fill: '#00a86b', stroke: '#fff', 'stroke-width': sw * 1.2 });
        const t = svgEl('text', { x, y: y + r * .38, 'text-anchor': 'middle', 'font-size': r * 1.05, 'font-weight': 700, fill: '#fff', 'font-family': 'system-ui,sans-serif' }); t.textContent = k + 1;
      });
    }
  } else if (S.step === 'moebel') {
    const it = S.items.find(x => x.id === S.selItem);
    if (it) {
      svgEl('rect', { x: it.x, y: it.y, width: it.w, height: it.h, fill: 'none', stroke: '#00a86b', 'stroke-width': sw * 1.3, 'stroke-dasharray': `${6 / disp} ${4 / disp}` });
      svgEl('circle', { cx: it.x + it.w, cy: it.y + it.h, r, fill: '#00a86b', stroke: '#fff', 'stroke-width': sw * 1.2 });
    }
  }
}
function toPhoto(ev) { const pt = ovl.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY; const m = ovl.getScreenCTM(); if (!m) return [0, 0]; const q = pt.matrixTransform(m.inverse()); return [q.x, q.y]; }
let drag = null;
ovl.addEventListener('pointerdown', ev => {
  if (!S.photo) return;
  const [x, y] = toPhoto(ev), r = (ev.pointerType === 'touch' ? 34 : 22) / disp;
  if (S.step === 'flaechen') {
    if (S.auto) return;
    const target = S.surfaces.find(s => s.id === S.sel) || S.holes.find(h => h.id === S.sel);
    if (target) {
      const pts = target.quad || target.pts; let best = -1, bd = r;
      pts.forEach(([px, py], k) => { const dd = Math.hypot(px - x, py - y); if (dd < bd) { bd = dd; best = k; } });
      if (best >= 0) { drag = { type: 'pt', pts, k: best }; ovl.setPointerCapture(ev.pointerId); showLoupe(ev, pts[best][0], pts[best][1]); return; }
    }
    const hole = [...S.holes].reverse().find(h => inPoly(h.pts, x, y));
    if (hole) { S.sel = hole.id; drag = { type: 'poly', pts: hole.pts, last: [x, y] }; ovl.setPointerCapture(ev.pointerId); refreshSurfList(); drawOverlay(); return; }
    const surf = [...S.surfaces].reverse().find(s => inPoly(s.quad, x, y));
    if (surf) { S.sel = surf.id; refreshSurfList(); drawOverlay(); }
  } else if (S.step === 'moebel') {
    const cur = S.items.find(i => i.id === S.selItem);
    if (cur && Math.hypot(cur.x + cur.w - x, cur.y + cur.h - y) < r) { drag = { type: 'scale', it: cur }; ovl.setPointerCapture(ev.pointerId); return; }
    const it = [...S.items].reverse().find(i => x >= i.x && x <= i.x + i.w && y >= i.y && y <= i.y + i.h);
    S.selItem = it ? it.id : null; refreshItems(); drawOverlay();
    if (it) { drag = { type: 'move', it, last: [x, y] }; ovl.setPointerCapture(ev.pointerId); }
  } else if (S.step === 'fliesen') {
    const hit = [...S.surfaces].reverse().find(s => s.on !== false && inPoly(surfacePoly(s, 1).poly, x, y) && alphaHit(s, x, y));
    if (hit && hit.kind !== S.kind) { S.kind = hit.kind; buildTilePane(); }
  }
});
ovl.addEventListener('pointermove', ev => {
  if (!drag) return;
  const [x, y] = toPhoto(ev);
  if (drag.type === 'pt') { drag.pts[drag.k] = [Math.round(x * 10) / 10, Math.round(y * 10) / 10]; showLoupe(ev, x, y); }
  else if (drag.type === 'poly') { const [lx, ly] = drag.last; drag.pts.forEach(p => { p[0] += x - lx; p[1] += y - ly; }); drag.last = [x, y]; }
  else if (drag.type === 'move') { const [lx, ly] = drag.last; drag.it.x += x - lx; drag.it.y += y - ly; drag.last = [x, y]; }
  else if (drag.type === 'scale') { const it = drag.it, nw = Math.max(30, x - it.x); it.h = it.h * nw / it.w; it.w = nw; }
  drawOverlay(); preview();
});
const endDrag = () => { loupe.hidden = true; if (drag) { const it = drag.it; if (it && drag.type === 'scale' && (it.cm || it.geo || it.blob)) { const k = itemScale(it); if (k) it.cm = Math.round(it.w / k); refreshItems(); } else if (it && drag.type === 'move' && (it.cm || it.geo)) { fitItem(it); refreshItems(); } drag = null; full(); } };
const loupe = $('#loupe'), lctx = loupe.getContext('2d');
function showLoupe(ev, x, y) {
  const D = 150, r = D / 2 / (disp * 2.4), wr = wrap.getBoundingClientRect();
  lctx.fillStyle = '#8a8f8c'; lctx.fillRect(0, 0, D, D); lctx.imageSmoothingQuality = 'high';
  const sx0 = Math.max(0, x - r), sy0 = Math.max(0, y - r), sx1 = Math.min(S.photo.width, x + r), sy1 = Math.min(S.photo.height, y + r), k = D / (2 * r);
  if (sx1 > sx0 && sy1 > sy0) lctx.drawImage(S.photo, sx0, sy0, sx1 - sx0, sy1 - sy0, (sx0 - x + r) * k, (sy0 - y + r) * k, (sx1 - sx0) * k, (sy1 - sy0) * k);
  lctx.strokeStyle = '#fff'; lctx.lineWidth = 4; lctx.beginPath(); lctx.moveTo(D / 2 - 16, D / 2); lctx.lineTo(D / 2 + 16, D / 2); lctx.moveTo(D / 2, D / 2 - 16); lctx.lineTo(D / 2, D / 2 + 16); lctx.stroke();
  lctx.strokeStyle = '#00a86b'; lctx.lineWidth = 2; lctx.stroke();
  let lx = ev.clientX - wr.left - D / 2, ly = ev.clientY - wr.top - D - 46; if (ly < 4) ly = ev.clientY - wr.top + 56;
  lx = Math.min(wr.width - D - 4, Math.max(4, lx)); loupe.style.left = lx + 'px'; loupe.style.top = ly + 'px'; loupe.hidden = false;
}
ovl.addEventListener('pointerup', endDrag); ovl.addEventListener('pointercancel', endDrag);

/* ---------- Schritte ---------- */
const HINTS = {
  flaechen: () => S.sample ? 'Das Beispielbad ist schon eingemessen. Bei Kundenfotos werden Boden und Wände automatisch erkannt.' : S.auto ? 'Grüne Linien = erkannte Raumkanten. Passen sie nicht zum Raum, „Von Hand markieren“ wählen.' : 'Grüne Punkte auf die Ecken ziehen: Wand 1 unten links, 2 unten rechts, 3 oben rechts, 4 oben links. Boden: 1 hinten links, 2 hinten rechts, 3 vorne rechts, 4 vorne links. Punkte dürfen auch außerhalb des Fotos liegen.',
  moebel: () => S.sample && !S.items.length ? '' : 'Möbel antippen und ziehen. Mit dem grünen Punkt unten rechts die Größe ändern.',
};
function setStep(step) {
  S.step = step;
  $$('.tab').forEach(t => t.setAttribute('aria-selected', t.dataset.step === step));
  $$('.pane').forEach(p => p.hidden = p.dataset.pane !== step);
  if (step === 'flaechen') refreshSurfList();
  if (step === 'fliesen') buildTilePane();
  if (step === 'moebel') buildFurnPane();
  if (step === 'ergebnis') { buildSummary(); buildVars(); prepareShare(); }
  scheduleSave();
  const h = HINTS[step] ? HINTS[step]() : ''; const hint = $('#hint'); hint.textContent = h; hint.hidden = !h;
  ovl.style.pointerEvents = ['flaechen', 'moebel', 'fliesen'].includes(step) ? 'all' : 'none';
  layout();
}
$$('.tab').forEach(t => t.addEventListener('click', () => setStep(t.dataset.step)));

/* --- Foto */
async function loadSceneAssets() {
  if (!SCENE) SCENE = await (await fetch('beispiel/scene.json')).json();
  await Promise.all(Object.keys(SCENE.layers).filter(k => !layerImg[k]).map(k => loadImg('beispiel/' + k + '.webp').then(i => layerImg[k] = i)));
}
async function useSample() {
  busy('Lade Beispielbad …');
  try {
    await loadSceneAssets();
    const img = await loadImg('beispiel/bad-leer.webp');
    const c = canvasOf(img.width, img.height); c.getContext('2d').drawImage(img, 0, 0);
    setPhoto(c, true);
    S.surfaces = SCENE.surfaces.map(s => ({ ...s, quad: s.quad.map(p => [...p]), on: true }));
    S.holes = SCENE.holes.map(h => ({ id: 'h' + (uid++), name: h.name, pts: h.pts.map(p => [...p]) }));
    S.sel = S.surfaces[0].id; S.items = []; S.variants = []; S.auto = null;
    $('#pickSample').setAttribute('aria-pressed', 'true');
    await loadNeeded(); busy(); render(1); layout();
  } catch (e) { busy(); toast('Beispielbad konnte nicht geladen werden'); console.error(e); }
}
async function fileToCanvas(file, maxSide) {
  let src;
  try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { const url = URL.createObjectURL(file); try { src = await loadImg(url); } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); } }
  const k = Math.min(1, maxSide / Math.max(src.width, src.height)), c = canvasOf(src.width * k, src.height * k);
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, c.width, c.height); return c;
}
$('#pickSample').addEventListener('click', async () => { await useSample(); setStep('fliesen'); });
$('#photoIn').addEventListener('change', async ev => {
  const file = ev.target.files[0]; ev.target.value = ''; if (!file) return;
  busy('Foto wird vorbereitet …');
  try {
    const c = await fileToCanvas(file, 1600); S.f35 = await exifFocal35(file); setPhoto(c, false); c.toBlob(b => { if (S.photo === c) { S.photoBlob = b; scheduleSave(); } }, 'image/jpeg', .9);
    const W = c.width, H = c.height;
    S.surfaces = [
      { id: 's' + (uid++), kind: 'boden', name: 'Boden', w: 200, h: 250, on: true, quad: [[.3 * W, .64 * H], [.7 * W, .64 * H], [.96 * W, .97 * H], [.04 * W, .97 * H]] },
      { id: 's' + (uid++), kind: 'wand', name: 'Rückwand', w: 200, h: 200, on: true, quad: [[.3 * W, .64 * H], [.7 * W, .64 * H], [.7 * W, .1 * H], [.3 * W, .1 * H]] },
    ];
    S.holes = []; S.items = []; S.variants = []; S.auto = null; S.sel = S.surfaces[0].id;
    $('#pickSample').setAttribute('aria-pressed', 'false');
    await loadNeeded(); const okAuto = await runAuto(true); busy(); render(1); setStep('flaechen');
    toast(okAuto ? 'Boden und Wände erkannt – bitte Maße prüfen' : window.claude ? 'Automatische Erkennung geht nur unter badmix-tech.github.io/badmix-badplaner – hier bitte von Hand markieren' : 'Automatische Erkennung nicht möglich – bitte von Hand markieren');
  } catch (e) { busy(); toast('Foto konnte nicht geöffnet werden'); console.error(e); }
});

/* --- Flächen */
function manualDefaults() {
  const W = S.photo.width, H = S.photo.height; S.auto = null; S.holes = [];
  S.surfaces = [
    { id: 's' + (uid++), kind: 'boden', name: 'Boden', w: 200, h: 250, on: true, quad: [[.3 * W, .64 * H], [.7 * W, .64 * H], [.96 * W, .97 * H], [.04 * W, .97 * H]] },
    { id: 's' + (uid++), kind: 'wand', name: 'Rückwand', w: 200, h: 200, on: true, quad: [[.3 * W, .64 * H], [.7 * W, .64 * H], [.7 * W, .1 * H], [.3 * W, .1 * H]] },
  ]; S.sel = S.surfaces[0].id;
}
function refreshSurfList() {
  const L = $('#surfList'); L.replaceChildren();
  const auto = !!S.auto; $('#autoBox').hidden = !auto; $('#manualBox').hidden = auto; $('#autoBtn').hidden = auto || S.sample || !window.BadAI;
  $('#surfHelp').textContent = auto ? 'Boden und Wände wurden automatisch erkannt (grüne Linien). Bitte die echten Raummaße eintragen – danach stimmen Fliesengröße und Quadratmeter.' : 'Für jede Fläche die 4 Punkte auf die Ecken ziehen und die echten Maße eintragen. Die Maße bestimmen die Fliesengröße im Bild.';
  if (auto) { const a = S.auto; $('#dimW').value = a.dims.W; $('#dimD').value = a.dims.D; $('#dimH').value = a.dims.H; $('#autoInfo').textContent = 'Erkannt: ' + S.surfaces.map(s => s.name).join(', ') + (a.m.fallback ? '. Die Raumkanten waren nicht eindeutig – bei Bedarf von Hand markieren.' : '.'); return; }
  for (const s of S.surfaces) {
    const el = document.createElement('div'); el.className = 'item'; el.setAttribute('aria-current', S.sel === s.id);
    const l1 = s.kind === 'boden' ? 'Breite' : 'Breite', l2 = s.kind === 'boden' ? 'Tiefe' : 'Höhe';
    el.innerHTML = `<b>${esc(s.name)}</b><button class="x" title="Fläche entfernen" aria-label="${esc(s.name)} entfernen">×</button>
      <div class="dims"><label class="field">${l1} cm<input class="mini" type="number" min="20" max="2000" value="${s.w}" data-k="w" inputmode="decimal"></label>
      <label class="field">${l2} cm<input class="mini" type="number" min="20" max="2000" value="${s.h}" data-k="h" inputmode="decimal"></label></div>`;
    el.addEventListener('click', e => { if (e.target.tagName === 'INPUT') return; S.sel = s.id; refreshSurfList(); drawOverlay(); });
    el.querySelector('.x').addEventListener('click', e => { e.stopPropagation(); S.surfaces = S.surfaces.filter(x => x !== s); if (S.sel === s.id) S.sel = S.surfaces[0]?.id || null; refreshSurfList(); full(); });
    el.querySelectorAll('input').forEach(inp => inp.addEventListener('change', () => { const v = parseFloat(inp.value); if (v >= 20 && v <= 2000) { s[inp.dataset.k] = v; full(); } else inp.value = s[inp.dataset.k]; }));
    L.appendChild(el);
  }
  for (const h of S.holes) {
    const el = document.createElement('div'); el.className = 'item'; el.setAttribute('aria-current', S.sel === h.id);
    el.innerHTML = `<b>Aussparung · ${esc(h.name)}</b><button class="x" aria-label="Aussparung entfernen">×</button><div class="dims"><button class="btn ghost" data-a="pt">Punkt +</button></div>`;
    el.addEventListener('click', () => { S.sel = h.id; refreshSurfList(); drawOverlay(); });
    el.querySelector('.x').addEventListener('click', e => { e.stopPropagation(); S.holes = S.holes.filter(x => x !== h); refreshSurfList(); full(); });
    el.querySelector('[data-a=pt]').addEventListener('click', e => {
      e.stopPropagation(); let bi = 0, bl = -1;
      h.pts.forEach((p, k) => { const q = h.pts[(k + 1) % h.pts.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l > bl) { bl = l; bi = k; } });
      const p = h.pts[bi], q = h.pts[(bi + 1) % h.pts.length]; h.pts.splice(bi + 1, 0, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]); S.sel = h.id; drawOverlay();
    });
    L.appendChild(el);
  }
  if (!S.surfaces.length) { const p = document.createElement('p'); p.textContent = 'Noch keine Fläche. Mit „+ Boden“ oder „+ Wand“ anlegen.'; L.appendChild(p); }
}
function centerQuad(fx, fy) { const W = S.photo.width, H = S.photo.height, cx = W / 2, cy = H / 2, w = W * fx / 2, h = H * fy / 2; return [[cx - w, cy + h], [cx + w, cy + h], [cx + w, cy - h], [cx - w, cy - h]]; }
$('#addFloor').addEventListener('click', () => { if (!S.photo) return; const W = S.photo.width, H = S.photo.height; const s = { id: 's' + (uid++), kind: 'boden', name: 'Boden ' + (S.surfaces.filter(x => x.kind === 'boden').length + 1), w: 200, h: 200, on: true, quad: [[.3 * W, .62 * H], [.7 * W, .62 * H], [.9 * W, .95 * H], [.1 * W, .95 * H]] }; S.surfaces.push(s); S.sel = s.id; refreshSurfList(); full(); });
$('#addWall').addEventListener('click', () => { if (!S.photo) return; const n = S.surfaces.filter(x => x.kind === 'wand').length + 1; const s = { id: 's' + (uid++), kind: 'wand', name: 'Wand ' + n, w: 200, h: 200, on: true, quad: centerQuad(.36, .5) }; S.surfaces.push(s); S.sel = s.id; refreshSurfList(); full(); });
$('#addHole').addEventListener('click', () => { if (!S.photo) return; const h = { id: 'h' + (uid++), name: 'Bereich ' + (S.holes.length + 1), pts: centerQuad(.16, .22) }; S.holes.push(h); S.sel = h.id; refreshSurfList(); full(); });

/* --- KI: Boden und Wände automatisch erkennen */
function alphaData(c) { const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data, o = new Uint8Array(c.width * c.height); for (let i = 0; i < o.length; i++) o[i] = d[i * 4 + 3]; return o; }
function alphaHit(s, x, y) {
  if (!s.alpha || !S.auto) return true;
  const c = s.alpha, key = s.kind === 'boden' ? 'fd' : 'wd'; if (!S.auto[key]) S.auto[key] = alphaData(c);
  const px = Math.floor(x / S.photo.width * c.width), py = Math.floor(y / S.photo.height * c.height);
  return px >= 0 && py >= 0 && px < c.width && py < c.height && S.auto[key][py * c.width + px] > 110;
}
function rebuildAuto() {
  const a = S.auto; if (!a || !S.photo) return;
  S.surfaces = BadAI.surfaces(a.m, a.dims, a.est, S.height === 'voll' ? null : S.height, S.photo.width, S.photo.height)
    .map(s => ({ ...s, id: 'a-' + s.auto, on: true, alpha: s.kind === 'boden' ? a.floor : a.wall }));
  S.sel = null;
}
async function exifFocal35(file) { // Kleinbild-Brennweite aus den Fotodaten (macht die Raumtiefe verlässlicher); 0 = nicht vorhanden
  try {
    const b = new DataView(await file.slice(0, 196608).arrayBuffer()); if (b.getUint16(0) !== 0xFFD8) return 0; let o = 2;
    while (o + 12 < b.byteLength) {
      const mk = b.getUint16(o), len = b.getUint16(o + 2); if ((mk & 0xFF00) !== 0xFF00) break;
      if (mk === 0xFFE1 && b.getUint32(o + 4) === 0x45786966) {
        const t = o + 10, le = b.getUint16(t) === 0x4949, u16 = p => b.getUint16(p, le), u32 = p => b.getUint32(p, le);
        const find = (ifd, tag) => { const n = u16(ifd); for (let i = 0; i < n; i++) { const e = ifd + 2 + i * 12; if (u16(e) === tag) return e; } return 0; };
        const e0 = find(t + u32(t + 4), 0x8769); if (!e0) return 0; const e1 = find(t + u32(e0 + 8), 0xA405); return e1 ? u16(e1 + 8) : 0;
      }
      o += 2 + len;
    }
  } catch (e) { /* keine lesbaren Fotodaten */ }
  return 0;
}
async function runAuto(silent) {
  if (!S.photo || S.sample || !window.BadAI) return false;
  const photo = S.photo;
  try {
    busy('Boden und Wände werden erkannt …');
    const r = await BadAI.detect(photo, msg => busy(msg), { f35: S.f35 || 0 });
    if (photo !== S.photo) return false;
    if (!r.ok) { busy(); if (!silent) toast('Kein Boden und keine Wand erkannt – bitte von Hand markieren'); return false; }
    const a = S.auto = { m: r.model, est: r.est, dims: { ...r.est }, floor: r.floor, wall: r.wall, floorBlob: null, wallBlob: null };
    r.floor.toBlob(b => { a.floorBlob = b; scheduleSave(); }, 'image/png'); r.wall.toBlob(b => { a.wallBlob = b; scheduleSave(); }, 'image/png');
    S.holes = []; rebuildAuto(); busy(); return true;
  } catch (e) { busy(); console.warn('KI-Erkennung fehlgeschlagen', e); if (!silent) toast('Automatische Erkennung nicht verfügbar – bitte von Hand markieren'); return false; }
}
for (const [id, k] of [['dimW', 'W'], ['dimD', 'D'], ['dimH', 'H']]) $('#' + id).addEventListener('change', e => {
  if (!S.auto) return; const v = parseFloat(String(e.target.value).replace(',', '.'));
  if (v >= 50 && v <= 3000) { S.auto.dims[k] = v; rebuildAuto(); full(); } else e.target.value = S.auto.dims[k];
});
const startAuto = async () => { const ok = await runAuto(false); if (ok) { await loadNeeded(); render(1); } setStep('flaechen'); scheduleSave(); };
$('#autoBtn').addEventListener('click', startAuto); $('#redoAuto').addEventListener('click', startAuto);
$('#toManual').addEventListener('click', () => { if (!S.photo || S.sample) return; manualDefaults(); render(1); setStep('flaechen'); scheduleSave(); });

window.S_items = () => S.items;
window.S_dbg = () => S.auto ? { f35: S.f35 || 0, f: Math.round(S.auto.m.f), yh: Math.round(S.auto.m.yh), phi: Math.round(S.auto.m.phi * 180 / Math.PI), k: +S.auto.m.k.toFixed(3), mL: +S.auto.m.mL.toFixed(3), mR: +S.auto.m.mR.toFixed(3), rho: +S.auto.m.rho.toFixed(2), inl: S.auto.m.inl, n: S.auto.m.n, est: S.auto.est, surf: S.surfaces.map(s => s.auto), fb: !!S.auto.m.fallback } : null;

/* --- Fliesen */
function chip(label, pressed, onClick, disabled) { const b = document.createElement('button'); b.className = 'chip'; b.textContent = label; b.setAttribute('aria-pressed', !!pressed); if (disabled) b.disabled = true; b.addEventListener('click', onClick); return b; }
function changed() { rebuildAuto(); buildTilePane(); loadNeeded().then(() => full()); }
function buildTilePane() {
  const st = S.t[S.kind], mat = matById(st.mat);
  $$('#kindSeg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.kind === S.kind));
  const M = $('#mats'); M.replaceChildren();
  for (const m of MATS) {
    const b = document.createElement('button'); b.className = 'mat'; b.setAttribute('aria-pressed', m.id === st.mat);
    const i = document.createElement('i'); i.style.backgroundImage = `url("${m.thumb}")`; const sp = document.createElement('span'); sp.textContent = m.name;
    b.append(i, sp);
    b.addEventListener('click', () => {
      st.mat = m.id; const [a, c] = m.fmt, land = st.fw >= st.fh; st.fw = land ? Math.max(a, c) : Math.min(a, c); st.fh = land ? Math.min(a, c) : Math.max(a, c);
      if (S.kind === 'boden' && m.fmt[0] === m.fmt[1]) { st.fw = st.fh = m.fmt[0]; }
      if (st.pat === 'fisch' && Math.max(st.fw, st.fh) / Math.min(st.fw, st.fh) < 2) st.pat = 'drittel';
      changed();
    });
    const cell = document.createElement('div'); cell.className = 'cell'; cell.appendChild(b);
    if (m.single) {
      const x = document.createElement('button'); x.className = 'del'; x.textContent = '×'; x.setAttribute('aria-label', m.name + ' löschen');
      x.addEventListener('click', async e => {
        e.stopPropagation();
        if (!(await ask('Fliese löschen?', `„${m.name}“ wird von diesem Tablet entfernt.`, 'Löschen'))) return;
        try { await IDB.del(m.id); } catch (err) { /* nicht gespeichert */ }
        const at = MATS.indexOf(m); if (at >= 0) MATS.splice(at, 1); texCache.delete(m.id);
        for (const k of ['boden', 'wand']) if (S.t[k].mat === m.id) S.t[k] = { ...DEFAULTS.t[k] };
        changed();
      });
      cell.appendChild(x);
    }
    M.appendChild(cell);
  }
  const add = document.createElement('label'); add.className = 'mat add'; add.tabIndex = 0; add.innerHTML = '<i>+</i><span>Eigene Fliese</span><input type="file" accept="image/*" class="vh">';
  add.querySelector('input').addEventListener('change', onTileFile); M.appendChild(add);
  $('#fmtNow').textContent = `· ${mat.name}, ${cmTxt(Math.min(st.fw, st.fh))} × ${cmTxt(Math.max(st.fw, st.fh))} cm`;
  const F = $('#fmts'); F.replaceChildren();
  const real = mat.fmts || [], isReal = (a, c) => real.some(f => f[0] === a && f[1] === c), fl = FORMATS.concat(real.filter(f => !FORMATS.some(g => g[0] === f[0] && g[1] === f[1]))).sort((p, q) => p[0] * p[1] - q[0] * q[1]);
  const curA = Math.min(st.fw, st.fh), curC = Math.max(st.fw, st.fh), big = (a, c) => mat.nat && (c > mat.nat[0] + .01 || a > mat.nat[1] + .01);
  if (mat.faces) $('#fmtNow').textContent += ` · ${mat.faces.length} Gesichter`;
  if (mat.single) $('#fmtNow').textContent += (real.length && !isReal(curA, curC) ? ' · Format im Shop nicht hinterlegt, Lieferbarkeit prüfen' : '') + (big(curA, curC) ? ' · größer als das Produktbild, nur Vorschau' : '');
  for (const [a, c] of fl) {
    const on = curA === a && curC === c;
    F.appendChild(chip(`${cmTxt(a)} × ${cmTxt(c)}` + (isReal(a, c) ? ' ✓' : '') + (big(a, c) ? ' · Vorschau' : ''), on, () => { const land = st.fw >= st.fh; st.fw = land ? c : a; st.fh = land ? a : c; if (st.pat === 'fisch' && c / a < 2) st.pat = 'drittel'; changed(); }));
  }
  $('#fw').value = st.fw; $('#fh').value = st.fh;
  const P = $('#pats'); P.replaceChildren(); const ratio = Math.max(st.fw, st.fh) / Math.min(st.fw, st.fh);
  for (const [k, n] of PATTERNS) P.appendChild(chip(n, st.pat === k, () => { st.pat = k; changed(); }, k === 'fisch' && ratio < 2));
  const J = $('#jws'); J.replaceChildren();
  for (const w of JW) J.appendChild(chip(`${fmtN(w, w % 1 ? 1 : 0)} mm`, st.jw === w, () => { st.jw = w; changed(); }));
  const C = $('#jcs'); C.replaceChildren();
  for (const [n, col] of JC) { const b = document.createElement('button'); b.className = 'sw'; b.style.background = col; b.title = 'Fuge ' + n; b.setAttribute('aria-label', 'Fugenfarbe ' + n); b.setAttribute('aria-pressed', st.jc === n); b.addEventListener('click', () => { st.jc = n; changed(); }); C.appendChild(b); }
  $('#wallOnly').hidden = S.kind !== 'wand';
  const Hh = $('#hts'); Hh.replaceChildren();
  for (const [k, n] of HEIGHTS) Hh.appendChild(chip(n, S.height === k, () => { S.height = k; changed(); }));
  $('#light').value = Math.round(S.light * 100);
}
$$('#kindSeg button').forEach(b => b.addEventListener('click', () => { S.kind = b.dataset.kind; buildTilePane(); }));
function setDim(k, el) { const v = parseFloat(String(el.value).replace(',', '.')); const st = S.t[S.kind]; if (v >= 2 && v <= 320) { st[k] = v; if (st.pat === 'fisch' && Math.max(st.fw, st.fh) / Math.min(st.fw, st.fh) < 2) st.pat = 'kreuz'; changed(); } else el.value = st[k]; }
$('#fw').addEventListener('change', e => setDim('fw', e.target)); $('#fh').addEventListener('change', e => setDim('fh', e.target));
$('#rot').addEventListener('click', () => { const st = S.t[S.kind];[st.fw, st.fh] = [st.fh, st.fw]; changed(); });
$('#light').addEventListener('input', e => { S.light = e.target.value / 100; preview(); });
$('#light').addEventListener('change', () => full());

/* --- Fliesen aus dem BadMix-Shop suchen und übernehmen */
const SHOP = { base: 'https://shop.badmix.de', path: '/collections/fliesen/products.json', list: null, loading: null }; window.SHOP_dbg = SHOP;
function parseFormats(txt) {
  const out = [], re = /(\d+(?:[.,]\d+)?)\s*[x×]\s*(\d+(?:[.,]\d+)?)/gi; let m;
  while ((m = re.exec(txt))) { let a = parseFloat(m[1].replace(',', '.')), b = parseFloat(m[2].replace(',', '.')); if (a > 400 || b > 400) { a /= 10; b /= 10; }
    if (a >= 2 && b >= 2 && a <= 400 && b <= 400) { const f = [Math.min(a, b), Math.max(a, b)]; if (!out.some(o => o[0] === f[0] && o[1] === f[1])) out.push(f); } }
  return out;
}
function loadShop() {
  if (SHOP.list) return Promise.resolve(SHOP.list); if (SHOP.loading) return SHOP.loading;
  return SHOP.loading = (async () => {
    const all = [];
    try {
      for (let page = 1; page <= 12; page++) {
        const r = await fetch(`${SHOP.base}${SHOP.path}?limit=250&page=${page}`); if (!r.ok) break; const j = await r.json(); if (!j.products || !j.products.length) break;
        for (const p of j.products) { if (!p.images || !p.images.length) continue; all.push({ id: p.id, title: String(p.title), fmts: parseFormats(p.title + ' ' + (p.variants || []).map(v => v.title).join(' ')), imgs: p.images.slice(0, 12).map(i => ({ src: String(i.src), w: i.width, h: i.height })) }); }
        if (j.products.length < 250) break;
      }
      if (all.length) { try { localStorage.setItem('badplaner-shop', JSON.stringify({ at: Date.now(), all })); } catch (e) { /* zu groß */ } }
    } catch (e) { /* offline */ }
    if (!all.length) { try { const c = JSON.parse(localStorage.getItem('badplaner-shop')); if (c && c.all) all.push(...c.all); } catch (e) { /* nichts gespeichert */ } }
    SHOP.loading = null; return SHOP.list = all.length ? all : null;
  })();
}
const imgUrl = (src, w) => /^https:\/\//.test(src) || SHOP.base.startsWith('http://127.') ? src + (src.includes('?') ? '&' : '?') + 'width=' + w : '';
let shopTimer = 0;
$('#shopQ').addEventListener('input', () => { clearTimeout(shopTimer); shopTimer = setTimeout(() => runSearch($('#shopQ'), $('#shopRes'), loadShop, addShopTile, p => p.fmts.length ? p.fmts.map(f => cmTxt(f[0]) + ' × ' + cmTxt(f[1])).join(', ') + ' cm' : 'Format nicht im Namen – bitte eintragen', 'Keine Fliese mit diesem Namen im Shop gefunden.'), 220); });
$('#furnQ').addEventListener('input', () => { clearTimeout(shopTimer); shopTimer = setTimeout(() => runSearch($('#furnQ'), $('#furnRes'), loadShopAll, pickFurnImage, p => p.type || 'Produkt aus dem Shop', 'Kein Produkt mit diesem Namen im Shop gefunden.'), 220); });
async function runSearch(inp, box, loader, pick, sub, none) {
  const q = inp.value.trim().toLowerCase(); box.replaceChildren();
  if (q.length < 2) { box.hidden = true; return; }
  box.hidden = false; const note = t => { const p = document.createElement('p'); p.className = 'note'; p.textContent = t; box.appendChild(p); };
  note('Suche im Shop …'); const list = await loader(); box.replaceChildren();
  if (q !== inp.value.trim().toLowerCase()) return;
  if (!list) { note(window.claude ? 'In dieser Vorschau innerhalb von Claude geht die Shop-Suche nicht. Bitte den Badplaner in Chrome unter badmix-tech.github.io/badmix-badplaner öffnen.' : 'Der Shop ist gerade nicht erreichbar (Internet nötig).'); return; }
  const tok = q.split(/\s+/), hits = list.filter(p => { const t = (p.title + ' ' + (p.type || '')).toLowerCase(); return tok.every(k => t.includes(k)); }).slice(0, 8);
  if (!hits.length) { note(none); return; }
  for (const p of hits) {
    const b = document.createElement('button'); b.className = 'item shopHit'; const im = document.createElement('img'); im.alt = ''; im.loading = 'lazy'; im.src = imgUrl(p.imgs[0].src, 120);
    const tx = document.createElement('span'), t1 = document.createElement('b'), t2 = document.createElement('small'); t1.textContent = p.title; t2.textContent = sub(p);
    tx.append(t1, t2); b.append(im, tx); b.addEventListener('click', () => pick(p, b)); box.appendChild(b);
  }
}
/* Möbel aus dem Shop: Produktbild freistellen und ins Bad setzen */
function loadShopAll() {
  if (SHOP.all) return Promise.resolve(SHOP.all); if (SHOP.loadingAll) return SHOP.loadingAll;
  return SHOP.loadingAll = (async () => {
    const all = [];
    try {
      for (let page = 1; page <= 12; page++) {
        const r = await fetch(`${SHOP.base}/products.json?limit=250&page=${page}`); if (!r.ok) break; const j = await r.json(); if (!j.products || !j.products.length) break;
        for (const p of j.products) { if (!p.images || !p.images.length) continue; all.push({ id: p.id, title: String(p.title), type: String(p.product_type || ''), imgs: p.images.slice(0, 12).map(i => ({ src: String(i.src), w: i.width, h: i.height })), ...shopDims(p.body_html), vars: (p.variants || []).slice(0, 24).map(v => ({ t: String(v.title || ''), i: v.featured_image ? p.images.slice(0, 12).findIndex(i => i.id === v.featured_image.id) : -1 })).filter(v => v.t && v.t !== 'Default Title') }); }
        if (j.products.length < 250) break;
      }
      if (all.length) { try { localStorage.setItem('badplaner-shop-alle', JSON.stringify({ at: Date.now(), all })); } catch (e) { /* zu groß */ } }
    } catch (e) { /* offline */ }
    if (!all.length) { try { const c = JSON.parse(localStorage.getItem('badplaner-shop-alle')); if (c && c.all) all.push(...c.all); } catch (e) { /* nichts gespeichert */ } }
    SHOP.loadingAll = null; return SHOP.all = all.length ? all : null;
  })();
}
function shopDims(html) { // Höhe und Tiefe in cm aus dem Beschreibungstext, wenn sie dort stehen
  const t = String(html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' '), num = re => { const m = re.exec(t); return m ? parseFloat(m[1].replace(',', '.')) : 0; };
  return { hcm: num(/H(?:ö|oe)he[^0-9]{0,12}(\d{2,3}(?:[.,]\d)?)\s*cm/i), tcm: num(/Tiefe[^0-9]{0,12}(\d{1,3}(?:[.,]\d)?)\s*cm/i) };
}
function pickFurnImage(p) { // Ausführung wählen: Breite und Farbe mit dem passenden Produktbild
  const box = $('#furnRes'); box.replaceChildren(); box.hidden = false;
  const cmOf = t => { const m = /(\d{2,3})(?:[.,]\d)?\s*cm/i.exec(t); return m ? +m[1] : 0; };
  const fb = ((p.vars || []).find(v => v.i >= 0) || { i: 0 }).i;
  let list = (p.vars || []).filter(v => cmOf(v.t)).map(v => ({ img: p.imgs[v.i >= 0 ? v.i : fb], cm: cmOf(v.t), label: v.t.replace(/\s*\/\s*/g, ' · ') })).filter(e => e.img).slice(0, 16);
  const sized = list.length > 0; if (!sized) list = p.imgs.map(i => ({ img: i, cm: cmOf(p.title), label: '' }));
  const t = document.createElement('p'); t.className = 'note'; t.textContent = p.title + (sized ? ' – Breite wählen. Das Möbel kommt in echter Größe an die Wand.' : ' – Bild antippen. Am besten eins, auf dem nur das Möbel vor weißem Hintergrund zu sehen ist.'); box.appendChild(t);
  const grid = document.createElement('div'); grid.className = 'mats';
  for (const e of list) { const b = document.createElement('button'); b.className = 'mat'; const im = document.createElement('img'); im.alt = ''; im.loading = 'lazy'; im.style.aspectRatio = '1'; im.style.objectFit = 'contain'; im.style.background = '#fff'; im.src = imgUrl(e.img.src, 200); b.appendChild(im); if (e.label) { const sp = document.createElement('span'); sp.textContent = e.label; b.appendChild(sp); } b.addEventListener('click', () => addShopFurniture(p, e, b)); grid.appendChild(b); }
  box.appendChild(grid);
}
function whiteBorder(c) { // Anteil fast weißer Pixel am Bildrand: hoch = freigestelltes Produktbild
  const w = c.width, h = c.height, d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data, m = Math.max(2, Math.round(Math.min(w, h) * .02)); let n = 0, ok = 0;
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { if (x >= m && x < w - m && y >= m && y < h - m) continue; const i = (y * w + x) * 4; n++; if (d[i] > 243 && d[i + 1] > 243 && d[i + 2] > 243) ok++; }
  return ok / n;
}
function cropAlpha(c) { // auf den sichtbaren Teil zuschneiden
  const w = c.width, h = c.height, d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data; let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < x0 || (x1 - x0 + 1) * (y1 - y0 + 1) > w * h * .97) return c;
  const o = canvasOf(x1 - x0 + 1, y1 - y0 + 1); o.getContext('2d').drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height); return o;
}
function furnKind(text) { // Art des Möbels -> Platz im Bad und Bildklassen für die Freistellung
  const t = text.toLowerCase();
  if (/spiegelschrank/.test(t)) return { slot: 'spiegel', cls: [27, 10, 35, 44], dep: 14, hang: 125 };
  if (/spiegel/.test(t) && !/set|unterschrank/.test(t)) return { slot: 'spiegel', cls: [27], dep: 3, hang: 120 };
  if (/\bwc\b|toilette/.test(t)) return { slot: 'wc', cls: [65] };
  if (/wanne/.test(t) && !/dusch/.test(t)) return { slot: 'wc', cls: [37] };
  if (/dusch/.test(t)) return { slot: 'dusche', cls: [145, 58, 147] };
  if (/hochschrank|midischrank|seitenschrank/.test(t)) return { slot: 'waschtisch', cls: [10, 35, 44, 62], dep: 35, hang: 30 };
  return { slot: 'waschtisch', cls: [10, 47, 70, 44, 45, 35, 99], dep: 46, hang: 35 };
}
async function addShopFurniture(p, pick, btn) {
  const im = pick.img;
  if (!S.photo) return; if (btn) btn.disabled = true; busy('Lade Produktbild …');
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = () => rej(new Error('Bild nicht ladbar')); i.src = imgUrl(im.src, 1200); });
    const c0 = canvasOf(img.width, img.height); c0.getContext('2d').drawImage(img, 0, 0);
    const kind = furnKind(p.title + ' ' + p.type); let c = null, how = '';
    if (whiteBorder(c0) > .9) { c = cropAlpha(removeWhiteBg(c0)); how = 'weiss'; }
    else if (window.BadAI) { try { c = await BadAI.cutout(c0, kind.cls, m => busy(m)); how = 'ki'; } catch (e) { c = null; } }
    if (!c) { busy(); toast('Das Möbel ließ sich auf diesem Bild nicht freistellen – bitte ein Bild mit weißem Hintergrund wählen'); return; }
    const blob = await new Promise(r => c.toBlob(r, 'image/png')), slot = kind.slot;
    const key = { waschtisch: 'waschtisch-eiche', spiegel: 'spiegel-led', wc: 'wc-weiss', dusche: 'dusche-schwarz' }[slot], box = SCENE && SCENE.layers[key] ? smartPlace(key, slot) : {}, extra = { blob };
    if (box.w) { const k = Math.min(box.w / c.width, box.h / c.height) * (slot === 'waschtisch' ? .8 : 1), w = c.width * k, h = c.height * k; Object.assign(extra, { w, h, x: box.x + (box.w - w) / 2, y: slot === 'wc' || slot === 'dusche' ? box.y + box.h - h : box.y + (box.h - h) / 2 }); }
    if (kind.dep) { const dep = p.tcm > 5 && p.tcm < 70 ? p.tcm : kind.dep, G = furnGeo(c, kind.dep < 20); Object.assign(extra, { geo: G && geoSize(G, pick.cm, dep, p.hcm), dep, cm: pick.cm || null }); }
    if (S.sample && S.slots[slot]) S.slots[slot] = null; // Demo-Modell an dieser Stelle ausblenden
    busy(); $('#furnRes').hidden = true; $('#furnQ').value = '';
    addItem(c, (p.title.replace(/\s+/g, ' ').trim().slice(0, 60) + (pick.cm ? ' · ' + pick.cm + ' cm' : '')), false, extra);
    const it = S.items[S.items.length - 1]; if (it.geo || it.cm) { fitItem(it); if (kind.hang) { hangAt(it, kind.hang); fitItem(it); } refreshItems(); drawOverlay(); full(); }
    setStep('moebel'); toast(how === 'ki' ? 'Möbel aus dem Raumfoto herausgelöst – bitte Ränder prüfen' : it.cm ? 'In echter Größe eingesetzt (' + it.cm + ' cm breit) – an die richtige Stelle ziehen' : 'Aus dem Shop übernommen – verschieben und Breite in cm eintragen');
  } catch (e) { busy(); toast('Produktbild konnte nicht geladen werden'); } finally { if (btn) btn.disabled = false; }
}
function trimBorder(c) { // weißen Rahmen um das Fliesenbild entfernen (sonst sieht man ihn auf jeder Fliese)
  const w = c.width, h = c.height, d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  const white = (x0, y0, x1, y1) => { let n = 0, ok = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * w + x) * 4; n++; if (d[i] > 246 && d[i + 1] > 246 && d[i + 2] > 246) ok++; } return ok / n > .97; };
  let l = 0, r = w, t = 0, b = h; const mx = Math.floor(w * .35), my = Math.floor(h * .35);
  while (l < mx && white(l, 0, l + 1, h)) l++; while (w - r < mx && white(r - 1, 0, r, h)) r--;
  while (t < my && white(l, t, r, t + 1)) t++; while (h - b < my && white(l, b - 1, r, b)) b--;
  if (!(l + (w - r) + t + (h - b)) || l >= mx || w - r >= mx || t >= my || h - b >= my) return c; // kein Rand oder ganz weiße Fliese
  const pad = 2, o = canvasOf(r - l - 2 * pad, b - t - 2 * pad); o.getContext('2d').drawImage(c, l + pad, t + pad, o.width, o.height, 0, 0, o.width, o.height); return o;
}
function fitAspect(c, fw, fh) { // Bild mittig auf das Seitenverhältnis der Fliese zuschneiden, damit ein Bild genau eine Fliese ist
  const ar = Math.max(fw, fh) / Math.min(fw, fh), cur = c.width / c.height; if (Math.abs(cur / ar - 1) < .015) return c;
  let w = c.width, h = c.height; if (cur > ar) w = Math.round(h * ar); else h = Math.round(w / ar);
  const o = canvasOf(w, h); o.getContext('2d').drawImage(c, Math.round((c.width - w) / 2), Math.round((c.height - h) / 2), w, h, 0, 0, w, h); return o;
}
function imgStat(c) { // mittlere Farbe und Kontrast eines Bildes, stark verkleinert
  const t = canvasOf(24, 12), g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0, 24, 12); const d = g.getImageData(0, 0, 24, 12).data, n = 288; let r = 0, gg = 0, b = 0, l1 = 0, l2 = 0;
  for (let i = 0; i < n; i++) { const R = d[i * 4], G = d[i * 4 + 1], B = d[i * 4 + 2], L = .3 * R + .59 * G + .11 * B; r += R; gg += G; b += B; l1 += L; l2 += L * L; }
  return { r: r / n, g: gg / n, b: b / n, sd: Math.sqrt(Math.max(0, l2 / n - (l1 / n) ** 2)) };
}
async function shopImage(src) { // Bild aus dem Shop laden, lange Seite waagerecht
  const img = await new Promise((res, rej) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = () => rej(new Error('Bild nicht ladbar')); i.src = imgUrl(src, 1600); });
  let c = canvasOf(img.width, img.height); c.getContext('2d').drawImage(img, 0, 0);
  if (c.height > c.width) { const r = canvasOf(c.height, c.width), g = r.getContext('2d'); g.translate(r.width, 0); g.rotate(Math.PI / 2); g.drawImage(c, 0, 0); c = r; }
  c.getContext('2d').getImageData(0, 0, 1, 1); c = trimBorder(c);
  if (c.height > c.width) { const r = canvasOf(c.height, c.width), g = r.getContext('2d'); g.translate(r.width, 0); g.rotate(Math.PI / 2); g.drawImage(c, 0, 0); c = r; }
  return c;
}
async function addShopTile(p, btn) {
  // Bild wählen, dessen Seitenverhältnis am besten zu einem Format passt (einzelne Fliese statt Raumbild)
  let best = { sc: 9, img: p.imgs[0], f: p.fmts[0] || null };
  for (const i of p.imgs) for (const f of p.fmts) { if (!i.w || !i.h) continue; const sc = Math.abs(Math.log((Math.max(i.w, i.h) / Math.min(i.w, i.h)) / (f[1] / f[0]))); if (sc < best.sc) best = { sc, img: i, f }; }
  if (btn) btn.disabled = true; busy('Lade Fliesenbild …');
  try {
    const c = await shopImage(best.img.src); busy();
    const meta = { shop: true, fmts: p.fmts, faces: [] }, name = p.title.replace(/\s+/g, ' ').trim().slice(0, 60);
    const sc2 = best.f ? Math.abs(Math.log((c.width / c.height) / (best.f[1] / best.f[0]))) : 9; // nach dem Entfernen des Rands neu prüfen
    if (best.f && sc2 < .12) { // weitere Gesichter: gleiche Form und ähnliche Farbe wie das erste Bild (Raumbilder fallen dadurch heraus)
      const ar0 = c.width / c.height, s0 = imgStat(c);
      for (const i of p.imgs) {
        if (i === best.img || !i.w || !i.h || meta.faces.length >= 5) continue;
        if (Math.abs(Math.log((Math.max(i.w, i.h) / Math.min(i.w, i.h)) / ar0)) > .04) continue;
        try {
          busy('Lade weitere Gesichter …'); let e = await shopImage(i.src);
          const r = canvasOf(c.width, c.height), g = r.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(e, 0, 0, r.width, r.height);
          const s1 = imgStat(r), dist = Math.hypot(s1.r - s0.r, s1.g - s0.g, s1.b - s0.b), ratio = (s1.sd + 2) / (s0.sd + 2);
          if (dist < 30 && ratio > .4 && ratio < 2.5) meta.faces.push(r);
        } catch (err) { /* Bild überspringen */ }
      }
      busy();
    }
    $('#shopRes').hidden = true; $('#shopQ').value = '';
    if (best.f && sc2 < .12) { await commitTile(c, name, best.f[0], best.f[1], meta); return; }
    // Bild passt nicht eindeutig zu einem Format: Mitarbeiter bestätigt Name und Format
    pendingTile = c; pendingMeta = meta; $('#tilePrev').src = c.toDataURL('image/jpeg', .85); $('#tileName').value = name;
    const st = S.t[S.kind], f = best.f || [Math.min(st.fw, st.fh), Math.max(st.fw, st.fh)]; $('#tileW').value = f[0]; $('#tileH').value = f[1];
    $('#tileDlg').showModal(); toast('Bild passt nicht genau zum Format – bitte prüfen');
  } catch (e) { busy(); toast('Fliesenbild konnte nicht geladen werden'); } finally { if (btn) btn.disabled = false; }
}

/* Eigene Fliesen (bleiben per IndexedDB auf dem Gerät) */
const IDB = {
  db: null,
  open() {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((res, rej) => {
      try {
        const r = indexedDB.open('badplaner', 2);
        r.onupgradeneeded = () => { const db = r.result; if (!db.objectStoreNames.contains('tiles')) db.createObjectStore('tiles', { keyPath: 'id' }); if (!db.objectStoreNames.contains('session')) db.createObjectStore('session'); };
        r.onsuccess = () => res(this.db = r.result); r.onerror = () => rej(r.error);
      } catch (e) { rej(e); }
    });
  },
  req(store, mode, fn) { return this.open().then(db => new Promise((res, rej) => { const t = db.transaction(store, mode), q = fn(t.objectStore(store)); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); })); },
  all() { return this.req('tiles', 'readonly', st => st.getAll()); },
  put(rec) { return this.req('tiles', 'readwrite', st => st.put(rec)); },
  del(id) { return this.req('tiles', 'readwrite', st => st.delete(id)); },
  getS(k) { return this.req('session', 'readonly', st => st.get(k)); },
  putS(k, v) { return this.req('session', 'readwrite', st => st.put(v, k)); },
  delS(k) { return this.req('session', 'readwrite', st => st.delete(k)); },
};
function addCustomMat(rec, canvas, extra) {
  const m = { id: rec.id, name: rec.name, fin: 'eigene', single: true, fmt: [rec.fw, rec.fh], nat: [Math.max(rec.fw, rec.fh), Math.min(rec.fw, rec.fh)], fmts: rec.fmts || null, shop: !!rec.shop, canvas, faces: extra && extra.length ? [canvas, ...extra] : null, thumb: rec.thumb, v: .02 };
  texCache.delete(m.id);
  const at = MATS.findIndex(x => x.id === m.id); if (at >= 0) MATS[at] = m; else MATS.unshift(m); return m;
}
let pendingTile = null, pendingMeta = null;
async function onTileFile(ev) {
  const file = ev.target.files[0]; ev.target.value = ''; if (!file) return;
  try {
    let c = await fileToCanvas(file, 1400);
    if (c.height > c.width) { const r = canvasOf(c.height, c.width), g = r.getContext('2d'); g.translate(r.width, 0); g.rotate(Math.PI / 2); g.drawImage(c, 0, 0); c = r; }
    c = trimBorder(c); pendingTile = c; $('#tilePrev').src = c.toDataURL('image/jpeg', .85); $('#tileName').value = file.name.replace(/\.[^.]+$/, '').slice(0, 60);
    const st = S.t[S.kind]; $('#tileW').value = Math.min(st.fw, st.fh); $('#tileH').value = Math.max(st.fw, st.fh);
    $('#tileDlg').showModal();
  } catch (e) { toast('Bild konnte nicht geöffnet werden'); }
}
$('#tileDlg').addEventListener('close', async () => {
  if ($('#tileDlg').returnValue !== 'ok' || !pendingTile) return;
  const a = parseFloat($('#tileW').value), b = parseFloat($('#tileH').value);
  if (!(a >= 2 && b >= 2)) { toast('Bitte gültiges Format eintragen'); return; }
  const fw = Math.min(a, b), fh = Math.max(a, b), name = $('#tileName').value.trim() || 'Eigene Fliese';
  const c = pendingTile, meta = pendingMeta; pendingTile = null; pendingMeta = null;
  await commitTile(c, name, fw, fh, meta);
});
async function commitTile(canvas, name, fw, fh, meta) {
  canvas = fitAspect(canvas, fw, fh); if (meta && meta.faces) meta.faces = meta.faces.map(f => fitAspect(f, fw, fh)).filter(f => f.width === canvas.width && f.height === canvas.height);
  const th = canvasOf(160, 160); th.getContext('2d').drawImage(canvas, 0, 0, 160, 160);
  const rec = { id: (meta && meta.shop ? 'shop-' : 'eigen-') + Date.now(), name, fw, fh, thumb: th.toDataURL('image/jpeg', .8), fmts: meta ? meta.fmts : null, shop: !!(meta && meta.shop) };
  const extra = meta && meta.faces ? meta.faces : [];
  const m = addCustomMat(rec, canvas, extra);
  const st = S.t[S.kind], land = st.fw >= st.fh; st.mat = m.id; st.fw = land ? fh : fw; st.fh = land ? fw : fh; if (fw === fh) st.fw = st.fh = fw;
  if (st.pat === 'fisch' && fh / fw < 2) st.pat = 'drittel';
  changed();
  try { const toB = c => new Promise(r => c.toBlob(r, 'image/jpeg', .9)), blob = await toB(canvas), blobs = []; for (const c of extra) blobs.push(await toB(c)); await IDB.put({ ...rec, blob, blobs });
    toast(meta && meta.shop ? 'Fliese aus dem Shop übernommen' + (extra.length ? ` (${extra.length + 1} Gesichter)` : '') : 'Fliese gespeichert (auf diesem Gerät)'); }
  catch (e) { toast('Fliese nur für diese Sitzung verfügbar'); }
}
async function restoreTiles() {
  try {
    const recs = await IDB.all();
    for (const r of recs.sort((a, b) => a.id < b.id ? -1 : 1)) { const c = await fileToCanvas(r.blob, 1400), extra = []; for (const b of r.blobs || []) { const e = await fileToCanvas(b, 1400); if (e.width === c.width && e.height === c.height) extra.push(e); } addCustomMat(r, c, extra); }
    if (recs.length && S.step === 'fliesen') buildTilePane();
  } catch (e) { /* kein Speicher verfügbar */ }
}

/* --- Möbel */
function cropLayer(key) {
  const [x0, y0, x1, y1] = SCENE.layers[key], c = canvasOf(x1 - x0, y1 - y0);
  c.getContext('2d').drawImage(layerImg[key], x0, y0, x1 - x0, y1 - y0, 0, 0, x1 - x0, y1 - y0); return c;
}
/* ---------- Shop-Möbel gerade vor die Wand stellen, in echter Größe ---------- */
function furnGeo(c, flat) { // Produktfoto schräg von der Seite aufgenommen? -> Ecke, Vorder- und Seitenkante aus dem Umriss lesen
  const w = c.width, h = c.height, d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data, bot = new Float32Array(w).fill(-1), top = new Float32Array(w).fill(-1);
  for (let x = 0; x < w; x++) { for (let y = h - 1; y >= 0; y--) if (d[(y * w + x) * 4 + 3] > 128) { bot[x] = y; break; } for (let y = 0; y < h; y++) if (d[(y * w + x) * 4 + 3] > 128) { top[x] = y; break; } }
  let x0 = 0, x1 = w - 1; while (x0 < w && bot[x0] < 0) x0++; while (x1 > x0 && bot[x1] < 0) x1--; if (x1 - x0 < 60) return null;
  const e0 = x0, e1 = x1, m = Math.round((x1 - x0) * .03); x0 += m; x1 -= m;
  const fit = (a, b, arr) => { // Gerade durch die Kante, Ausreißer (Siphon, Füße, Armatur) verworfen
    let k = 0, q = 0, keep = null, err = 0, n = 0;
    for (let it = 0; it < 3; it++) {
      let sx = 0, sy = 0, sxx = 0, sxy = 0; n = 0;
      for (let x = a; x <= b; x++) { if (arr[x] < 0 || (keep && !keep[x - a])) continue; n++; sx += x; sy += arr[x]; sxx += x * x; sxy += x * arr[x]; }
      if (n < 8) return null; const den = n * sxx - sx * sx; if (!den) return null; k = (n * sxy - sx * sy) / den; q = (sy - k * sx) / n;
      const res = []; for (let x = a; x <= b; x++) if (arr[x] >= 0) res.push(Math.abs(arr[x] - k * x - q)); const srt = [...res].sort((p, r) => p - r), lim = Math.max(1.5, srt[Math.floor(srt.length * .7)] * 2.5);
      keep = new Uint8Array(b - a + 1); err = 0; let nk = 0; for (let x = a; x <= b; x++) if (arr[x] >= 0 && Math.abs(arr[x] - k * x - q) <= lim) { keep[x - a] = 1; err += Math.abs(arr[x] - k * x - q); nk++; } err /= Math.max(1, nk);
    }
    return { k, q, err, n };
  };
  if (flat) { // Spiegel, Spiegelschrank: flaches Rechteck, schräg gesehen ein Trapez
    const mg = Math.round((x1 - x0) * .15), B = fit(x0 + mg, x1 - mg, bot), T = fit(x0 + mg, x1 - mg, top), tol = Math.max(3, h * .012);
    if (!B || !T || B.err > Math.max(1.5, h * .01) || T.err > Math.max(1.5, h * .01) || (Math.abs(B.k) < .02 && Math.abs(T.k) < .02)) return null;
    const ok = x => bot[x] >= 0 && Math.abs(bot[x] - B.k * x - B.q) <= tol && Math.abs(top[x] - T.k * x - T.q) <= tol, mid = (x0 + x1) >> 1;
    let xl = mid, xr = mid, run = 0; for (let x = e1; x > mid; x--) { run = ok(x) ? run + 1 : 0; if (run >= 10) { xr = x + 9; break; } } run = 0; for (let x = e0; x < mid; x++) { run = ok(x) ? run + 1 : 0; if (run >= 10) { xl = x - 9; break; } } // von außen nach innen: Griffe und Schalter an der Kante stören nicht
    const hh = x => (B.k - T.k) * x + B.q - T.q, sideR = hh(xr) >= hh(xl), xc = sideR ? xr : xl, xe = sideR ? e1 : e0; if (xr - xl < 60 || hh(xc) < 20) return null;
    return { flat: 1, xc, f0: sideR ? xl : xr, xe, side: sideR ? 'R' : 'L', mb: B.k, bq: B.k * xc + B.q, mt: T.k, tq: T.k * xc + T.q, st: top[xe], sb: bot[xe], af: 1 };
  }
  let best = null; const st = Math.max(1, Math.round(w / 200)), mg = Math.round((x1 - x0) * .07);
  for (let c0 = x0 + mg; c0 <= x1 - mg; c0 += st) { const L = fit(x0, c0, bot), R = fit(c0, x1, bot); if (!L || !R) continue; const e = (L.err * L.n + R.err * R.n) / (L.n + R.n); if (!best || e < best.e) best = { e, c: c0, L, R }; }
  if (!best || best.e > Math.max(2, h * .012) || !(best.L.k > .03 && best.R.k < -.03)) return null; // keine klare Ecke: Bild ist von vorn oder zu unruhig
  const sideR = best.c - x0 >= x1 - best.c, mf = sideR ? best.L.k : best.R.k, ms = sideR ? best.R.k : best.L.k;
  const th = Math.min(.9, Math.max(.1, Math.atan(Math.sqrt(Math.abs(mf / ms))))); // Drehwinkel des Möbels auf dem Produktfoto
  const xi = (best.R.q - best.L.q) / (best.L.k - best.R.k), xc = xi > x0 + mg / 2 && xi < x1 - mg / 2 ? Math.round(xi) : best.c; // Ecke = Schnittpunkt beider Kanten
  return { xc, f0: sideR ? e0 : e1, xe: sideR ? e1 : e0, side: sideR ? 'R' : 'L', mf, ms, af: Math.min(1.4, 1 / Math.cos(th)) };
}
function geoSize(G, cm, dep, hcm) { // Breite der Vorderseite entzerren: aus echter Breite und Tiefe folgt der Aufnahmewinkel
  const F = Math.abs(G.xc - G.f0), Sd = Math.abs(G.xe - G.xc);
  if (cm && dep && F > 0) G.af = Math.min(1.4, Math.max(1, 1 / Math.cos(Math.atan(Sd / F * cm / dep))));
  if (G.flat && cm && hcm) G.ar = hcm / cm; // flaches Möbel: Höhe und Breite sind bekannt
  return G;
}
function roomView() { // Fluchtpunkt in die Raumtiefe und Brennweite des Fotos
  const PW = S.photo.width, PH = S.photo.height; let f = .75 * Math.max(PW, PH), vx = PW / 2, vy = PH * .42;
  if (S.sample && SCENE && SCENE.camera) f = PH / 2 / Math.tan(SCENE.camera.fov * Math.PI / 360);
  else if (S.auto) { f = S.auto.m.f; vy = S.auto.m.yh; }
  else if (S.f35) f = S.f35 / 43.27 * Math.hypot(PW, PH);
  const fl = S.auto ? null : S.surfaces.find(s => s.kind === 'boden');
  if (fl) { const H = surfH(fl); let b = null; for (const k of [0, 1]) { const ww = H[6 + k]; if (Math.abs(ww) < 1e-9) continue; const p = [H[k] / ww, H[3 + k] / ww]; if (p[1] > -PH && p[1] < PH * .9 && p[0] > -PW && p[0] < 2 * PW && (!b || Math.abs(p[0] - PW / 2) < Math.abs(b[0] - PW / 2))) b = p; } if (b) { vx = b[0]; vy = b[1]; } }
  return { f, vx, vy };
}
function wallScale(x, y) { // Wand unter diesem Punkt: Pixel je cm und ob sie gerade zur Kamera steht
  for (const s of [...S.surfaces].reverse()) {
    if (s.kind !== 'wand') continue; const H = surfH(s), Hi = inv3(H), den = (px, py) => Hi[6] * px + Hi[7] * py + Hi[8], c = apply(H, [s.w / 2, s.h / 2]);
    if (den(x, y) * den(c[0], c[1]) <= 0) continue; const [u, v] = apply(Hi, [x, y]); if (u < 0 || u > s.w || v < -5 || v > s.h + 5) continue;
    const p1 = apply(H, [u - 5, v]), p2 = apply(H, [u + 5, v]), ppc = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 10; if (!(ppc > .05 && ppc < 80)) continue;
    return { s, H, u, v, ppc, frontal: Math.abs(p2[1] - p1[1]) < .1 * Math.abs(p2[0] - p1[0]) };
  }
  return null;
}
function depthScale(ppc, dep) { const Z = roomView().f / ppc; return Math.min(1.5, Math.max(1, Z / Math.max(40, Z - dep))); } // Vorderkante steht näher an der Kamera als die Wand
function itemView(it) { // gerade vor die Wand stellen? nur bei schräg fotografierten Möbeln an einer Wand, die gerade zur Kamera steht
  if (!it.geo || !S.photo) return null; const ws = wallScale(it.x + it.w / 2, it.y + it.h / 2); if (!ws || !ws.frontal) return null;
  const { vx, vy } = roomView(); return { vx, vy, s: depthScale(ws.ppc, it.dep || 40), right: it.x + it.w / 2 < vx, ppc: ws.ppc };
}
function frontPx(it) { const G = it.geo; return Math.abs(G.xc - (G.f0 != null ? G.f0 : G.side === 'R' ? 0 : it.img.width)); }
function frontAspect(it) { const G = it.geo; return G.ar || (G.flat ? G.bq - G.tq : it.img.height) / (frontPx(it) * G.af); }
function itemScale(it) { // Pixel im Foto je cm Möbelbreite an der jetzigen Stelle
  const ws = wallScale(it.x + it.w / 2, it.y + it.h / 2); if (!ws) return null; const v = itemView(it); if (v) return ws.ppc * v.s;
  const s = it.dep ? depthScale(ws.ppc, it.dep) : 1; return it.geo ? ws.ppc * s * it.img.width / frontPx(it) / it.geo.af : ws.ppc * s;
}
function fitItem(it) { // Seitenverhältnis und, wenn bekannt, echte Breite herstellen; Mitte und Unterkante bleiben stehen
  if (!it.geo && !it.cm) return; const cx = it.x + it.w / 2, by = it.y + it.h, ar = it.geo && itemView(it) ? frontAspect(it) : it.img.height / it.img.width, k = itemScale(it);
  const w = Math.min(S.photo.width * 3, Math.max(20, it.cm && k ? it.cm * k : it.h / ar)); it.w = w; it.h = w * ar; it.x = cx - w / 2; it.y = by - it.h;
}
function hangAt(it, hcm) { // Unterkante auf übliche Höhe über dem Boden hängen
  const ws = wallScale(it.x + it.w / 2, it.y + it.h / 2); if (!ws) return;
  const a = apply(ws.H, [ws.u, 0])[1], b = apply(ws.H, [ws.u, ws.s.h])[1], v = a > b ? hcm : ws.s.h - hcm; if (v < 0 || v > ws.s.h) return;
  let y = apply(ws.H, [ws.u, v])[1]; const vw = itemView(it); if (vw) y = vw.vy + (y - vw.vy) * vw.s; it.y = y - it.h;
}
function straightCanvas(it, v, sc) { // Vorderseite entzerrt (waagerechte Kanten, echte Breite), Seite läuft zum Fluchtpunkt
  const key = [it.x, it.y, it.w, it.h, v.s, v.vx, v.vy, sc].map(n => n.toFixed(1)).join('|') + v.right;
  if (it._v && it._v.key === key) return it._v;
  const G = it.geo, W = it.img.width, Hh = it.img.height, flip = (G.side === 'R') !== v.right, mx = x => flip ? W - x : x, sgn = flip ? -1 : 1;
  if (flip && !it._f) { const c = canvasOf(W, Hh), g = c.getContext('2d'); g.translate(W, 0); g.scale(-1, 1); g.drawImage(it.img, 0, 0); it._f = c; }
  const src = flip ? it._f : it.img, xc = mx(G.xc), f0 = mx(G.f0 != null ? G.f0 : G.side === 'R' ? 0 : W), xe = mx(G.xe != null ? G.xe : G.side === 'R' ? W : 0), sg = v.right ? 1 : -1;
  const F = Math.abs(xc - f0), Sd = Math.abs(xe - xc), kx = it.w / F, Xc = sg > 0 ? it.x + it.w : it.x, q = 1 - 1 / v.s;
  const wsd = Sd > 2 ? Math.max(0, sg * (v.vx - Xc)) * q : 0, pad = Math.ceil(Math.max(Math.abs(it.y - v.vy), Math.abs(it.y + it.h - v.vy)) * q) + 3;
  const bx = (sg > 0 ? it.x : it.x - wsd) - 2, by = it.y - pad, c = canvasOf((it.w + wsd + 4) * sc, (it.h + 2 * pad) * sc), g = c.getContext('2d');
  g.imageSmoothingQuality = 'high'; g.scale(sc, sc); g.translate(-bx, -by);
  const side = (n, part) => { for (let j = 0; j < n; j++) { const t0 = j / n, t1 = (j + 1) / n, tm = (t0 + t1) / 2, gk = 1 - tm * q, [sy, sh] = part(tm); g.drawImage(src, sg > 0 ? xc + t0 * Sd : xc - t1 * Sd, sy, Sd / n, sh, (sg > 0 ? Xc + t0 * wsd : Xc - t1 * wsd) - .3, v.vy + (it.y - v.vy) * gk, wsd / n + .6, it.h * gk); } };
  if (G.flat) { // Trapez spaltenweise zum Rechteck ziehen
    const mt = G.mt * sgn, mb = G.mb * sgn, n = Math.ceil(F / 2);
    if (wsd > .8) side(Math.ceil(Sd / 2), t => { const yt = G.tq + (G.st - G.tq) * t, yb = G.bq + (G.sb - G.bq) * t; return [yt, Math.max(1, yb - yt)]; });
    for (let j = 0; j < n; j++) { const X = -sg * (j + .5) / n * F, yt = G.tq + mt * X, yb = G.bq + mb * X, x = sg > 0 ? xc - (j + 1) / n * F : xc + j / n * F; g.drawImage(src, x, yt, F / n, Math.max(1, yb - yt), Xc + (x - xc) * kx - .3, it.y, kx * F / n + .6, it.h); }
  } else {
    const mf = G.mf * sgn, ms = G.ms * sgn, ky = it.h / Hh;
    if (wsd > .8) { const n = Math.ceil(Sd / 2); for (let j = 0; j < n; j++) { const t0 = j / n, t1 = (j + 1) / n, tm = (t0 + t1) / 2, gk = 1 - tm * q, shift = -ms * sg * tm * Sd; g.drawImage(src, sg > 0 ? xc + t0 * Sd : xc - t1 * Sd, 0, Sd / n, Hh, (sg > 0 ? Xc + t0 * wsd : Xc - t1 * wsd) - .3, v.vy + (it.y + shift * ky - v.vy) * gk, wsd / n + .6, it.h * gk); } }
    g.save(); g.translate(Xc, it.y); g.transform(kx, -mf * ky, 0, ky, 0, 0); g.drawImage(src, sg > 0 ? xc - F : xc, 0, F, Hh, sg > 0 ? -F : 0, 0, F, Hh); g.restore();
  }
  return it._v = { key, c, x: bx * sc, y: by * sc };
}
function addItem(img, name, ownShadow, extra) {
  const W = S.photo.width, H = S.photo.height, w = Math.min(W * .3, img.width * (W / 1600) * 1.2), h = w * img.height / img.width;
  const it = { id: 'm' + (uid++), name, img, ownShadow, x: (W - w) / 2, y: Math.max(0, (H - h) / 2), w, h, flip: false, ...(extra || {}) };
  S.items.push(it); S.selItem = it.id; refreshItems(); full();
}
const ANCHOR = { waschtisch: ['wand', 'wand-hinten', 'c'], spiegel: ['wand', 'wand-hinten', 'c'], wc: ['boden', 'boden', 'b'], dusche: ['boden', 'boden', 'b'] };
const surfH = s => s.Hm || homography([[0, 0], [s.w, 0], [s.w, s.h], [0, s.h]], s.quad);
function smartPlace(k, slotId) { // Position und Größe aus dem Beispielbad auf die eingemessene Fläche des Fotos übertragen
  try {
    const [kind, sid, mode] = ANCHOR[slotId], ss = SCENE.surfaces.find(s => s.id === sid), cs = S.surfaces.find(s => s.kind === kind && s.on !== false);
    if (!ss || !cs) return {};
    const [x0, y0, x1, y1] = SCENE.layers[k], ax = (x0 + x1) / 2, ay = mode === 'b' ? y1 : (y0 + y1) / 2;
    const Hs = surfH(ss), Hc = surfH(cs), [u, v] = apply(inv3(Hs), [ax, ay]);
    const u2 = Math.min(cs.w, Math.max(0, u / ss.w * cs.w)), v2 = Math.min(cs.h, Math.max(0, kind === 'wand' ? v : v / ss.h * cs.h));
    const loc = (H, p) => { const p1 = apply(H, [p[0] - 5, p[1]]), p2 = apply(H, [p[0] + 5, p[1]]); return Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 10; };
    const kf = loc(Hc, [u2, v2]) / loc(Hs, [u, v]); if (!(kf > .15 && kf < 6)) return {};
    const [cx, cy] = apply(Hc, [u2, v2]), w = (x1 - x0) * kf, h = (y1 - y0) * kf;
    return { x: cx - w / 2, y: mode === 'b' ? cy - h : cy - h / 2, w, h };
  } catch (e) { return {}; }
}
function buildFurnPane() {
  const box = $('#furn'); box.replaceChildren();
  $('#furnHelp').textContent = S.sample ? 'Für jeden Bereich ein Modell wählen. Die Möbel sitzen schon an der richtigen Stelle.' : 'Modell antippen, dann im Bild an die richtige Stelle ziehen und die Größe anpassen.';
  for (const slot of SLOTS) {
    const h = document.createElement('h3'); h.textContent = slot.name; box.appendChild(h);
    const row = document.createElement('div'); row.className = 'chips';
    for (const [k, n] of slot.opts) {
      if (S.sample) row.appendChild(chip(n, S.slots[slot.id] === k, () => { S.slots[slot.id] = k; buildFurnPane(); full(); }));
      else row.appendChild(chip('+ ' + n, false, () => { if (!SCENE || !layerImg[k]) { toast('Beispielmöbel noch nicht geladen'); return; } addItem(cropLayer(k), slot.name + ' · ' + n, true, { layer: k, ...smartPlace(k, slot.id) }); }));
    }
    if (S.sample) row.appendChild(chip('ohne', !S.slots[slot.id], () => { S.slots[slot.id] = null; buildFurnPane(); full(); }));
    box.appendChild(row);
  }
  refreshItems();
}
function refreshItems() {
  const L = $('#furnItems'); L.replaceChildren();
  for (const it of S.items) {
    const el = document.createElement('div'); el.className = 'item'; el.setAttribute('aria-current', S.selItem === it.id);
    el.innerHTML = `<b>${esc(it.name)}</b><button class="x" aria-label="Entfernen">×</button><div class="dims"><button class="btn ghost" data-a="flip">Spiegeln</button><button class="btn ghost" data-a="front">Nach vorne</button>${it.cm || it.geo || it.blob ? `<label class="cmf">Breite <input type="number" inputmode="numeric" min="10" max="400" step="1" value="${it.cm || (itemScale(it) ? Math.round(it.w / itemScale(it)) : '')}" aria-label="Breite in cm"> cm</label>` : ''}</div>`;
    const ci = el.querySelector('.cmf input'); if (ci) { ci.addEventListener('click', e => e.stopPropagation()); ci.addEventListener('change', e => { const n = +e.target.value; if (n >= 10 && n <= 400) { it.cm = Math.round(n); fitItem(it); drawOverlay(); full(); } }); }
    el.addEventListener('click', () => { S.selItem = it.id; refreshItems(); drawOverlay(); });
    el.querySelector('.x').addEventListener('click', e => { e.stopPropagation(); S.items = S.items.filter(x => x !== it); refreshItems(); full(); });
    el.querySelector('[data-a=flip]').addEventListener('click', e => { e.stopPropagation(); it.flip = !it.flip; full(); });
    el.querySelector('[data-a=front]').addEventListener('click', e => { e.stopPropagation(); S.items = S.items.filter(x => x !== it).concat(it); full(); });
    L.appendChild(el);
  }
}
function removeWhiteBg(c) {
  const g = c.getContext('2d', { willReadFrequently: true }), W = c.width, H = c.height, im = g.getImageData(0, 0, W, H), d = im.data;
  let hasAlpha = false; for (let i = 3; i < d.length; i += 4 * 97) if (d[i] < 250) { hasAlpha = true; break; }
  if (hasAlpha) return c;
  const seen = new Uint8Array(W * H), stack = [];
  const white = k => { const i = k * 4, r = d[i], gg = d[i + 1], b = d[i + 2]; return r > 244 && gg > 244 && b > 244; }; // nur fast reines Weiß: weiße Möbel bleiben erhalten
  for (let x = 0; x < W; x++) { stack.push(x, (H - 1) * W + x); } for (let y = 0; y < H; y++) { stack.push(y * W, y * W + W - 1); }
  while (stack.length) { const k = stack.pop(); if (seen[k] || !white(k)) continue; seen[k] = 1; d[k * 4 + 3] = 0; const x = k % W, y = (k / W) | 0; if (x > 0) stack.push(k - 1); if (x < W - 1) stack.push(k + 1); if (y > 0) stack.push(k - W); if (y < H - 1) stack.push(k + W); }
  for (let k = 0; k < W * H; k++) if (!seen[k]) { const x = k % W, y = (k / W) | 0; if ((x > 0 && seen[k - 1]) || (x < W - 1 && seen[k + 1]) || (y > 0 && seen[k - W]) || (y < H - 1 && seen[k + W])) d[k * 4 + 3] = 140; }
  g.putImageData(im, 0, 0); return c;
}
$('#furnIn').addEventListener('change', async ev => {
  const file = ev.target.files[0]; ev.target.value = ''; if (!file) return;
  try { const c = removeWhiteBg(await fileToCanvas(file, 1200)); const blob = await new Promise(r => c.toBlob(r, 'image/png')); addItem(c, file.name.replace(/\.[^.]+$/, '').slice(0, 40), false, { blob }); }
  catch (e) { toast('Bild konnte nicht geöffnet werden'); }
});

/* --- Ergebnis */
function areas() {
  if (S.auto) { const d = S.auto.dims, hh = S.height === 'voll' ? d.H : Math.min(d.H, S.height); return { fl: d.W * d.D / 1e4, wa: 2 * (d.W + d.D) * hh / 1e4 }; }
  const fl = S.surfaces.filter(s => s.kind === 'boden' && s.on !== false).reduce((a, s) => a + s.w * s.h / 1e4, 0);
  const wa = S.surfaces.filter(s => s.kind === 'wand' && s.on !== false).reduce((a, s) => a + s.w * (S.height === 'voll' ? s.h : Math.min(s.h, S.height)) / 1e4, 0);
  return { fl, wa };
}
function descr(kind) {
  const st = S.t[kind], m = matById(st.mat), pat = PATTERNS.find(p => p[0] === st.pat)[1];
  return { m, line: `${m.name}, ${cmTxt(Math.min(st.fw, st.fh))} × ${cmTxt(Math.max(st.fw, st.fh))} cm, ${pat}, Fuge ${fmtN(st.jw, st.jw % 1 ? 1 : 0)} mm ${st.jc}`, waste: WASTE };
}
function furnList() { return (S.sample ? LAYER_ORDER.map(k => S.slots[k]).filter(Boolean).map(k => OPT_NAME[k]) : []).concat(S.items.map(i => i.name)); }
function buildSummary() {
  const { fl, wa } = areas(), b = descr('boden'), w = descr('wand'), f = furnList();
  const hTxt = S.height === 'voll' ? 'raumhoch' : 'bis ' + fmtN(S.height / 100, 2) + ' m';
  $('#sum').innerHTML = `
   <div><b>Boden</b><strong>${esc(b.line)}</strong><div style="padding:6px 0 0;border:0"><span class="big">${fmtN(fl * b.waste)} m²</span> <span class="note">inkl. Verschnitt · Fläche ${fmtN(fl)} m²</span></div></div>
   <div><b>Wand (${hTxt})</b><strong>${esc(w.line)}</strong><div style="padding:6px 0 0;border:0"><span class="big">${fmtN(wa * w.waste)} m²</span> <span class="note">inkl. Verschnitt · Fläche ${fmtN(wa)} m²</span></div></div>
   <div><b>Möbel</b><strong>${f.length ? f.map(esc).join('<br>') : 'keine'}</strong></div>`;
}
function summaryText() {
  const { fl, wa } = areas(), b = descr('boden'), w = descr('wand'), f = furnList(), d = new Date().toLocaleDateString('de-DE');
  const hTxt = S.height === 'voll' ? 'raumhoch' : 'bis ' + fmtN(S.height / 100, 2) + ' m';
  return [`Badplanung vom ${d}`, `Boden: ${b.line} – ${fmtN(fl)} m², mit Verschnitt ${fmtN(fl * b.waste)} m²`, `Wand (${hTxt}): ${w.line} – ${fmtN(wa)} m², mit Verschnitt ${fmtN(wa * w.waste)} m²`, `Möbel: ${f.length ? f.join('; ') : 'keine'}`, 'Flächen ohne Abzug von Fenstern und Türen. Ersetzt kein Aufmaß.'].join('\n');
}
$('#copy').addEventListener('click', () => { navigator.clipboard?.writeText(summaryText()).then(() => toast('Zusammenfassung kopiert'), () => toast('Kopieren ist hier nicht möglich')) ?? toast('Kopieren ist hier nicht möglich'); });
let shareBlob = null;
const fileName = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `Badplanung-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.jpg`; };
async function prepareShare() {
  if (!S.photo) return;
  if (!resultFresh) render(1);
  const c = resultCanvas; shareBlob = null;
  const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .9));
  if (c === resultCanvas) shareBlob = b;
}
async function downloadBlob(blob, name) {
  if (dl) { try { await dl.save({ filename: name, data: blob }); toast('Bild gespeichert'); } catch (e) { if (!e || e.code !== 'declined') toast('Speichern ist hier nicht möglich'); } return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); toast('Bild gespeichert');
}
$('#share').addEventListener('click', () => {
  if (!shareBlob) { toast('Bild wird vorbereitet, bitte nochmal tippen'); prepareShare(); return; }
  const name = fileName(), text = summaryText(), file = new File([shareBlob], name, { type: 'image/jpeg' });
  let can = false; try { can = !!(navigator.canShare && navigator.canShare({ files: [file] })); } catch (e) { can = false; }
  if (can && !dl) { try { navigator.clipboard?.writeText(text).catch(() => { }); } catch (e) { /* egal */ } navigator.share({ files: [file], text, title: 'Ihre Badplanung' }).catch(e => { if (e && e.name !== 'AbortError') toast('Teilen nicht möglich'); }); return; }
  downloadBlob(shareBlob, name).then(() => navigator.clipboard?.writeText(text).then(() => toast('Bild gespeichert, Text kopiert'), () => { }));
});
$('#save2').addEventListener('click', async () => { if (!S.photo) return; if (!shareBlob) await prepareShare(); if (shareBlob) downloadBlob(shareBlob, fileName()); });

/* --- Varianten (höchstens 3) zum Vergleichen */
const packItems = items => items.map(i => ({ name: i.name, ownShadow: i.ownShadow, x: i.x, y: i.y, w: i.w, h: i.h, flip: i.flip, layer: i.layer || null, blob: i.blob || null, geo: i.geo || null, cm: i.cm || null, dep: i.dep || 0 }));
async function unpackItems(arr) {
  const out = [];
  for (const i of arr || []) { let img = null; if (i.layer && layerImg[i.layer]) img = cropLayer(i.layer); else if (i.blob) img = removeWhiteBg(await fileToCanvas(i.blob, 1200)); if (img) out.push({ ...i, id: 'm' + (uid++), img }); }
  return out;
}
const settingsCopy = o => JSON.parse(JSON.stringify({ t: o.t, height: o.height, light: o.light, slots: o.slots }));
function buildVars() {
  const box = $('#vars'); box.replaceChildren();
  S.variants.forEach((v, n) => {
    const cell = document.createElement('div'); cell.className = 'cell';
    const b = document.createElement('button'); b.className = 'mat'; const im = document.createElement('img'); im.src = v.thumb; im.alt = ''; const sp = document.createElement('span'); sp.textContent = 'Variante ' + (n + 1); b.append(im, sp);
    b.addEventListener('click', async () => {
      Object.assign(S, settingsCopy(v)); S.items = v.items.map(i => ({ ...i, id: 'm' + (uid++) })); S.selItem = null;
      await loadNeeded(); render(1); buildSummary(); prepareShare(); scheduleSave(); toast('Variante ' + (n + 1) + ' geladen');
    });
    const x = document.createElement('button'); x.className = 'del'; x.textContent = '×'; x.setAttribute('aria-label', 'Variante ' + (n + 1) + ' entfernen');
    x.addEventListener('click', e => { e.stopPropagation(); S.variants.splice(n, 1); buildVars(); scheduleSave(); });
    cell.append(b, x); box.appendChild(cell);
  });
  $('#addVar').disabled = S.variants.length >= 3; $('#addVar').textContent = S.variants.length >= 3 ? 'Höchstens 3 Varianten' : 'Diese Variante merken';
}
$('#addVar').addEventListener('click', () => {
  if (!S.photo || S.variants.length >= 3) return;
  if (!resultFresh) render(1);
  const th = canvasOf(320, 200), k = Math.max(320 / resultCanvas.width, 200 / resultCanvas.height), w = resultCanvas.width * k, h = resultCanvas.height * k;
  th.getContext('2d').drawImage(resultCanvas, (320 - w) / 2, (200 - h) / 2, w, h);
  S.variants.push({ id: 'v' + Date.now(), thumb: th.toDataURL('image/jpeg', .8), ...settingsCopy(S), items: S.items.map(i => ({ ...i, _v: null })) });
  buildVars(); scheduleSave(); toast('Variante ' + S.variants.length + ' gemerkt');
});

/* --- Automatisch speichern / wiederherstellen */
let saveTimer = 0, restoring = false;
function scheduleSave() { if (restoring) return; clearTimeout(saveTimer); saveTimer = setTimeout(saveSession, 700); }
async function saveSession() {
  if (!S.photo || (!S.sample && !S.photoBlob) || (S.auto && !(S.auto.floorBlob && S.auto.wallBlob))) return;
  const data = {
    v: 1, at: Date.now(), sample: S.sample, photo: S.sample ? null : S.photoBlob, surfaces: S.auto ? [] : S.surfaces, auto: S.auto ? { m: S.auto.m, est: S.auto.est, dims: S.auto.dims, floorBlob: S.auto.floorBlob, wallBlob: S.auto.wallBlob } : null, holes: S.holes, t: S.t, height: S.height, light: S.light, slots: S.slots, step: S.step, kind: S.kind,
    items: packItems(S.items), variants: S.variants.map(v => ({ id: v.id, thumb: v.thumb, t: v.t, height: v.height, light: v.light, slots: v.slots, items: packItems(v.items) })),
  };
  try { await IDB.putS('current', data); } catch (e) { /* kein Speicher */ }
}
async function restoreSession() {
  let d = null; try { d = await IDB.getS('current'); } catch (e) { return false; }
  if (!d) return false;
  restoring = true;
  try {
    await loadSceneAssets();
    if (d.sample) await useSample(); else { const c = await fileToCanvas(d.photo, 1600); setPhoto(c, false, d.photo); }
    Object.assign(S, { surfaces: d.surfaces, holes: d.holes, t: d.t, height: d.height, light: d.light, slots: d.slots, kind: d.kind || 'boden' });
    for (const k of ['boden', 'wand']) if (!MATS.some(m => m.id === S.t[k].mat)) S.t[k] = { ...DEFAULTS.t[k] };
    if (!d.sample && d.auto && d.auto.floorBlob && window.BadAI) { S.auto = { ...d.auto, floor: await fileToCanvas(d.auto.floorBlob, 2000), wall: await fileToCanvas(d.auto.wallBlob, 2000) }; rebuildAuto(); }
    else if (!d.sample && !S.surfaces.length) manualDefaults();
    S.items = await unpackItems(d.items); S.variants = [];
    for (const v of d.variants || []) S.variants.push({ ...v, items: await unpackItems(v.items) });
    S.sel = S.surfaces[0]?.id || null; S.selItem = null;
    await loadNeeded(); render(1);
    return d.step || 'fliesen';
  } catch (e) { console.warn('Planung nicht wiederhergestellt', e); return false; }
  finally { restoring = false; }
}
function ask(title, text, yes = 'OK') {
  return new Promise(res => {
    const d = $('#askDlg'); $('#askTitle').textContent = title; $('#askText').textContent = text; $('#askYes').textContent = yes; d.returnValue = '';
    d.addEventListener('close', () => res(d.returnValue === 'yes'), { once: true }); d.showModal();
  });
}
$('#newPlan').addEventListener('click', async () => {
  if (!(await ask('Neue Planung starten?', 'Die aktuelle Planung wird auf diesem Tablet gelöscht. Eigene Fliesen bleiben erhalten.', 'Neu starten'))) return;
  const D = JSON.parse(JSON.stringify(DEFAULTS)); Object.assign(S, { t: D.t, height: D.height, light: D.light, slots: D.slots, items: [], kind: 'boden', selItem: null });
  try { await IDB.delS('current'); } catch (e) { /* egal */ }
  await useSample(); setStep('foto');
});
const VERSION_TXT = 'Prototyp 9 · Stand 28.11.2026';
let installEvt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('#installBtn').hidden = false; });
$('#installBtn').addEventListener('click', async () => { if (!installEvt) return; installEvt.prompt(); try { await installEvt.userChoice; } catch (e) { /* egal */ } installEvt = null; $('#installBtn').hidden = true; });
window.addEventListener('appinstalled', () => { $('#installBtn').hidden = true; toast('App installiert'); });
let wake = null;
const keepAwake = async () => { try { if (!wake && navigator.wakeLock && document.visibilityState === 'visible') { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } } catch (e) { /* nicht erlaubt */ } };
document.addEventListener('visibilitychange', keepAwake); document.addEventListener('pointerdown', keepAwake, { once: true });
$('#helpBtn').addEventListener('click', () => { $('#ver').textContent = VERSION_TXT; $('#helpDlg').showModal(); });

/* --- Vorher/Nachher, Vollbild */
const cmp = $('#cmp');
const showBefore = () => { if (!S.photo) return; vctx.drawImage(S.photo, 0, 0, view.width, view.height); };
const showAfter = () => { if (resultFresh && view.width === resultCanvas.width) vctx.drawImage(resultCanvas, 0, 0); else render(S.step === 'ergebnis' ? 1 : dq); };
cmp.addEventListener('pointerdown', e => { e.preventDefault(); showBefore(); });
['pointerup', 'pointerleave', 'pointercancel'].forEach(t => cmp.addEventListener(t, showAfter));
cmp.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); showBefore(); } });
cmp.addEventListener('keyup', showAfter);
$('#fs').addEventListener('click', async () => {
  const on = !document.body.classList.contains('full');
  document.body.classList.toggle('full', on); $('#fs').querySelector('.l').textContent = on ? 'Zurück' : 'Vollbild';
  try { if (on && !document.fullscreenElement) await document.documentElement.requestFullscreen?.(); else if (!on && document.fullscreenElement) await document.exitFullscreen(); } catch (e) { /* Vollbild nicht erlaubt: Präsentationsansicht reicht */ }
  setTimeout(layout, 60);
});
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && document.body.classList.contains('full')) { document.body.classList.remove('full'); $('#fs').querySelector('.l').textContent = 'Vollbild'; setTimeout(layout, 60); } });

$$('label[tabindex]').forEach(l => l.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); l.querySelector('input')?.click(); } }));
document.addEventListener('keydown', e => { if (e.target.closest && e.target.closest('.mat.add') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.target.querySelector('input')?.click(); } });

/* --- BadMix-Logo als dezentes Wasserzeichen unten links im Bild (auch im gesendeten Bild) */
const LOGO = { url: 'https://shop.badmix.de/cdn/shop/files/Logo_400x.png', img: null };
(async () => {
  try {
    let data = null; try { data = localStorage.getItem('badplaner-logo'); } catch (e) { /* kein Speicher */ }
    if (!data) {
      const i = await new Promise((res, rej) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => res(im); im.onerror = rej; im.src = LOGO.url; });
      const c = canvasOf(i.width, i.height); c.getContext('2d').drawImage(i, 0, 0); data = c.toDataURL('image/png'); try { localStorage.setItem('badplaner-logo', data); } catch (e) { /* egal */ }
    }
    LOGO.img = await loadImg(data); if (S.photo) full();
  } catch (e) { /* Logo nicht erreichbar: Schriftzug */ }
})();
function drawWatermark(ctx, W, H) {
  const w = Math.max(56, Math.min(W, H * 1.6) * .11), ar = LOGO.img ? LOGO.img.height / LOGO.img.width : .32, h = w * ar, pad = w * .1, m = Math.min(W, H) * .025, x = m, y = H - h - pad * 2 - m;
  ctx.save(); ctx.globalAlpha = .5; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(x, y, w + pad * 2, h + pad * 2, pad); ctx.fill(); ctx.globalAlpha = .82;
  if (LOGO.img) ctx.drawImage(LOGO.img, x + pad, y + pad, w, h);
  else { ctx.fillStyle = '#111'; ctx.font = `800 ${h * .78}px "Schibsted Grotesk",system-ui,sans-serif`; ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.fillText('BadMix', x + pad + w / 2, y + pad + h / 2 + h * .04); }
  ctx.restore();
}

/* ---------- Start ---------- */
(async () => {
  try { navigator.storage?.persist?.().catch(() => { }); } catch (e) { /* egal */ }
  await restoreTiles();
  const step = await restoreSession();
  if (step) setStep(step); else { await useSample(); setStep('fliesen'); }
  try { if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) { const had = !!navigator.serviceWorker.controller; navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) toast('Neue Version geladen – App einmal schließen und neu öffnen'); }); navigator.serviceWorker.register('sw.js').catch(() => { }); } } catch (e) { /* z. B. in der Claude-Vorschau */ }
  let seen = false; try { seen = localStorage.getItem('badplaner-hilfe') === '1'; localStorage.setItem('badplaner-hilfe', '1'); } catch (e) { seen = true; }
  if (!seen) { $('#ver').textContent = VERSION_TXT; $('#helpDlg').showModal(); }
  if (window.claude && typeof window.claude.use === 'function') window.claude.use('downloads').then(d => { dl = d; }, () => { });
})();
}
