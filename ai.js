/* Badplaner – automatische Erkennung von Boden und Wänden.
   1) Ein Segmentierungsmodell (SegFormer, ADE20K) markiert Boden, Wand und Decke – läuft komplett auf dem Gerät.
   2) Aus den Kanten Boden/Wand wird ein Raummodell geschätzt (waagerechte Kamera, rechtwinkliger Raum).
   Das Foto verlässt das Gerät nicht; nur die Modelldatei wird einmalig aus dem Netz geladen. */
window.BadAI = (() => {
  'use strict';
  const CFG = { url: 'https://huggingface.co/Xenova/segformer-b0-finetuned-ade-512-512/resolve/main/onnx/model.onnx', size: 512, cache: 'badplaner-ki-1',
    wasm: 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/ort-wasm-simd-threaded.wasm' }; // Rechenkern (11 MB) kommt einmalig vom CDN, danach aus dem Cache
  let session = null, debugSeg = null;
  const loadScript = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Skript nicht geladen: ' + src)); document.head.appendChild(s); });

  async function getSession(progress) {
    if (session) return session;
    if (!window.ort) await loadScript('ort/ort.wasm.min.js');
    ort.env.wasm.wasmPaths = { mjs: new URL('ort/ort-wasm-simd-threaded.mjs', document.baseURI).href, wasm: new URL(CFG.wasm, document.baseURI).href }; ort.env.wasm.numThreads = 1;
    let res = null, cache = null;
    try { cache = await caches.open(CFG.cache); res = await cache.match(CFG.url); } catch (e) { /* kein Cache */ }
    if (!res) {
      if (progress) progress('KI-Modell wird einmalig geladen …');
      res = await fetch(CFG.url); if (!res.ok) throw new Error('KI-Modell nicht erreichbar (' + res.status + ')');
      if (cache) { try { await cache.put(CFG.url, res.clone()); } catch (e) { /* Speicher voll */ } }
    }
    const buf = await res.arrayBuffer();
    session = await ort.InferenceSession.create(buf, { executionProviders: ['wasm'] });
    return session;
  }

  /* -> {w,h,floor,wall,ceil}: Wahrscheinlichkeiten 0..1 im Modellraster */
  const ROOM = { floor: [3, 28], wall: [0], ceil: [5] }; // ADE20K: 0 Wand, 3 Boden, 5 Decke, 28 Teppich
  async function segment(photo, progress, groups = ROOM) {
    const names = Object.keys(groups);
    if (debugSeg) {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = debugSeg; });
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data, n = c.width * c.height, o = { w: c.width, h: c.height };
      names.forEach((nm, ch) => { const a = o[nm] = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = d[i * 4 + Math.min(ch, 2)] / 255; });
      return o;
    }
    const sess = await getSession(progress); if (progress) progress('Boden und Wände werden erkannt …');
    await new Promise(r => setTimeout(r, 30));
    const S = CFG.size, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(photo, 0, 0, S, S);
    const px = g.getImageData(0, 0, S, S).data, x = new Float32Array(3 * S * S), mean = [.485, .456, .406], std = [.229, .224, .225];
    for (let i = 0; i < S * S; i++) for (let ch = 0; ch < 3; ch++) x[ch * S * S + i] = (px[i * 4 + ch] / 255 - mean[ch]) / std[ch];
    const out = await sess.run({ [sess.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, S, S]) });
    const lg = out[sess.outputNames[0]], C = lg.dims[1], h = lg.dims[2], w = lg.dims[3], d = lg.data, n = h * w;
    const o = { w, h }; for (const nm of names) o[nm] = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let mx = -1e9; for (let k = 0; k < C; k++) { const v = d[k * n + i]; if (v > mx) mx = v; }
      let sum = 0; for (let k = 0; k < C; k++) sum += Math.exp(d[k * n + i] - mx);
      const p = k => Math.exp(d[k * n + i] - mx) / sum;
      for (const nm of names) { let v = 0; for (const k of groups[nm]) v += p(k); o[nm][i] = v; }
    }
    return o;
  }

  /* ---------- Bildverarbeitung ---------- */
  function box(src, w, h, r) {
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) { const o = y * w; let s = 0; for (let x = 0; x <= r && x < w; x++) s += src[o + x]; for (let x = 0; x < w; x++) { const lo = Math.max(0, x - r), hi = Math.min(w - 1, x + r); tmp[o + x] = s / (hi - lo + 1); if (x + r + 1 < w) s += src[o + x + r + 1]; if (x - r >= 0) s -= src[o + x - r]; } }
    for (let x = 0; x < w; x++) { let s = 0; for (let y = 0; y <= r && y < h; y++) s += tmp[y * w + x]; for (let y = 0; y < h; y++) { const lo = Math.max(0, y - r), hi = Math.min(h - 1, y + r); out[y * w + x] = s / (hi - lo + 1); if (y + r + 1 < h) s += tmp[(y + r + 1) * w + x]; if (y - r >= 0) s -= tmp[(y - r) * w + x]; } }
    return out;
  }
  function upsample(src, sw, sh, dw, dh) {
    const out = new Float32Array(dw * dh);
    for (let y = 0; y < dh; y++) { let fy = (y + .5) * sh / dh - .5; if (fy < 0) fy = 0; if (fy > sh - 1.001) fy = sh - 1.001; const y0 = fy | 0, ay = fy - y0;
      for (let x = 0; x < dw; x++) { let fx = (x + .5) * sw / dw - .5; if (fx < 0) fx = 0; if (fx > sw - 1.001) fx = sw - 1.001; const x0 = fx | 0, ax = fx - x0, i = y0 * sw + x0;
        out[y * dw + x] = (src[i] * (1 - ax) + src[i + 1] * ax) * (1 - ay) + (src[i + sw] * (1 - ax) + src[i + sw + 1] * ax) * ay; } }
    return out;
  }
  /* Kantengenaues Verfeinern der groben Maske am Foto (Guided Filter) */
  function guided(I, p, w, h, r, eps) {
    const n = w * h, mI = box(I, w, h, r), mp = box(p, w, h, r), II = new Float32Array(n), Ip = new Float32Array(n);
    for (let i = 0; i < n; i++) { II[i] = I[i] * I[i]; Ip[i] = I[i] * p[i]; }
    const cII = box(II, w, h, r), cIp = box(Ip, w, h, r), a = new Float32Array(n), b = new Float32Array(n);
    for (let i = 0; i < n; i++) { const va = cII[i] - mI[i] * mI[i], cov = cIp[i] - mI[i] * mp[i]; a[i] = cov / (va + eps); b[i] = mp[i] - a[i] * mI[i]; }
    const ma = box(a, w, h, r), mb = box(b, w, h, r), q = new Float32Array(n);
    for (let i = 0; i < n; i++) { const v = ma[i] * I[i] + mb[i]; q[i] = v < 0 ? 0 : v > 1 ? 1 : v; }
    return q;
  }
  function alphaCanvas(q, w, h) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), im = g.createImageData(w, h), d = im.data;
    for (let i = 0; i < w * h; i++) { let t = (q[i] - .38) / .24; t = t < 0 ? 0 : t > 1 ? 1 : t; d[i * 4 + 3] = Math.round(255 * t * t * (3 - 2 * t)); }
    g.putImageData(im, 0, 0); return c;
  }

  /* ---------- Raummodell ----------
     Kamera waagerecht, Horizont bei yh, Brennweite f, Raum um phi gedreht.
     Für einen Bodenpunkt (x,y): s=(x-cx)sin+f cos, t=(x-cx)cos-f sin, dy=y-yh.
     Rückwand: dy = k*s (k = h/vB).  Seitenwände: dy = m*t (m = h/u, links m<0, rechts m>0). */
  function bestLine(a, dy, ok, n, tau, sign) {
    let best = 0, bv = 0; const step = Math.max(1, Math.floor(n / 40));
    for (let i = 0; i < n; i += step) {
      if (!ok[i] || a[i] * sign <= 1e-6) continue; const k = dy[i] / a[i]; let c = 0;
      for (let j = 0; j < n; j++) if (ok[j] && a[j] * sign > 0 && Math.abs(dy[j] - k * a[j]) < tau) c++;
      if (c > best) { best = c; bv = k; }
    }
    if (best) { let sa = 0, sb = 0; for (let j = 0; j < n; j++) if (ok[j] && a[j] * sign > 0 && Math.abs(dy[j] - bv * a[j]) < tau) { sa += dy[j] * a[j]; sb += a[j] * a[j]; } bv = sa / sb; }
    return [best, bv];
  }
  function evalHyp(P, Q, cx, f, yh, phi, tau, H, f0, full) {
    const n = P.length, sn = Math.sin(phi), cs = Math.cos(phi), s = new Float32Array(n), t = new Float32Array(n), dy = new Float32Array(n), ok = new Uint8Array(n);
    let valid = 0;
    for (let i = 0; i < n; i++) { const xx = P[i][0] - cx; s[i] = xx * sn + f * cs; t[i] = xx * cs - f * sn; dy[i] = P[i][1] - yh; ok[i] = dy[i] > 3 ? 1 : 0; valid += ok[i]; }
    if (valid < n * .85) return null;
    const minInl = Math.max(6, n * .08);
    let [cb, k] = bestLine(s, dy, ok, n, tau, 1), [cl, mL] = bestLine(t, dy, ok, n, tau, -1), [cr, mR] = bestLine(t, dy, ok, n, tau, 1);
    if (cb < minInl || k < .05 || k > 4) { cb = 0; k = 0; } if (cl < minInl || -mL < .08 || -mL > 6) { cl = 0; mL = 0; } if (cr < minInl || mR < .08 || mR > 6) { cr = 0; mR = 0; }
    let inl = 0;
    for (let i = 0; i < n; i++) { if (!ok[i]) continue; let r = 1e9; if (k && s[i] > 0) r = Math.min(r, Math.abs(dy[i] - k * s[i])); if (mL && t[i] < 0) r = Math.min(r, Math.abs(dy[i] - mL * t[i])); if (mR && t[i] > 0) r = Math.min(r, Math.abs(dy[i] - mR * t[i])); if (r < tau) inl++; }
    // Decke: gleiche Wände, Verhältnis rho = (Raumhöhe - Kamerahöhe) / Kamerahöhe
    let rho = 0, cInl = 0; const nq = Q.length;
    if (nq >= 8 && (k || mL || mR)) {
      const bins = new Float32Array(48), cand = [];
      for (let j = 0; j < nq; j++) { const xx = Q[j][0] - cx, sj = xx * sn + f * cs, tj = xx * cs - f * sn, dq = yh - Q[j][1], c = []; if (dq > 3) { if (k && sj > 0) c.push(dq / (k * sj)); if (mL && tj < 0) c.push(dq / (mL * tj)); if (mR && tj > 0) c.push(dq / (mR * tj)); } cand.push(c);
        for (const v of c) if (v > .25 && v < 3) bins[Math.floor(Math.log(v / .25) / Math.log(12) * 48)]++; }
      let bi = 0; for (let b = 1; b < 48; b++) if (bins[b] + (bins[b - 1] || 0) > bins[bi] + (bins[bi - 1] || 0)) bi = b;
      const r0 = .25 * Math.pow(12, (bi) / 48); let sum = 0, cnt = 0;
      for (const c of cand) { let hit = 0; for (const v of c) if (Math.abs(v / r0 - 1) < .09) { hit = v; break; } if (hit) { sum += hit; cnt++; } }
      if (cnt >= Math.max(6, nq * .25)) { rho = sum / cnt; cInl = cnt; }
    }
    const walls = (k ? 1 : 0) + (mL ? 1 : 0) + (mR ? 1 : 0);
    let score = (inl + .6 * cInl) / (n + .6 * nq);
    score -= .03 * Math.abs(phi) / (Math.PI / 4) + .06 * Math.abs(yh / H - .42) + .03 * Math.abs(Math.log(f / f0));
    return full ? { score, f, yh, phi, k, mL, mR, rho, inl, n, cInl, nq, walls } : { score };
  }
  function fitRoom(P, Q, PW, PH, f0, exact) {
    const cx = PW / 2, tau = Math.max(3, .007 * Math.max(PW, PH)); let best = null;
    const sub = (A, m) => { if (A.length <= m) return A; const o = [], st = A.length / m; for (let i = 0; i < m; i++) o.push(A[Math.floor(i * st)]); return o; };
    P = sub(P, 160); Q = sub(Q, 100);
    if (P.length < 12) return null;
    const tryH = (f, yh, phi) => { const r = evalHyp(P, Q, cx, f, yh, phi, tau, PH, f0, false); if (r && (!best || r.score > best.score)) best = { score: r.score, f, yh, phi }; };
    for (const fm of exact ? [1] : [.6, .8, 1, 1.3]) for (let yh = .12 * PH; yh <= .72 * PH; yh += .025 * PH) for (let d = -45; d <= 45; d += 3) tryH(f0 * fm, yh, d * Math.PI / 180);
    if (!best) return null;
    const b0 = { ...best };
    for (const fm of exact ? [.97, 1, 1.03] : [.85, .92, 1, 1.08, 1.16]) for (let dy = -.025; dy <= .0251; dy += .005) for (let d = -3; d <= 3; d += .5) tryH(b0.f * fm, b0.yh + dy * PH, b0.phi + d * Math.PI / 180);
    return evalHyp(P, Q, cx, best.f, best.yh, best.phi, tau, PH, f0, true);
  }

  async function detect(photo, progress, opt = {}) {
    const seg = await segment(photo, progress);
    if (progress) progress('Raum wird berechnet …'); await new Promise(r => setTimeout(r, 30));
    const PW = photo.width, PH = photo.height, kk = Math.min(1, 640 / Math.max(PW, PH)), w = Math.round(PW * kk), h = Math.round(PH * kk);
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(photo, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h).data, I = new Float32Array(w * h); for (let i = 0; i < w * h; i++) I[i] = (.299 * px[i * 4] + .587 * px[i * 4 + 1] + .114 * px[i * 4 + 2]) / 255;
    const r = Math.max(4, Math.round(w / 70)), ref = p => guided(I, upsample(p, seg.w, seg.h, w, h), w, h, r, 1.5e-3);
    const F = ref(seg.floor), Wl = ref(seg.wall), C = ref(seg.ceil);
    let fa = 0, wa = 0; for (let i = 0; i < w * h; i++) { if (F[i] > .5) fa++; if (Wl[i] > .5) wa++; }
    const res = { ok: false, floor: alphaCanvas(F, w, h), wall: alphaCanvas(Wl, w, h), floorShare: fa / (w * h), wallShare: wa / (w * h) };
    if (fa < w * h * .01 && wa < w * h * .03) return res;
    // Kanten Boden/Wand und Decke/Wand
    const P = [], Q = [];
    for (let x = 2; x < w - 2; x += 2) {
      let yb = -1; for (let y = 10; y < h - 5; y++) if (F[y * w + x] > .5 && F[(y + 2) * w + x] > .5 && F[(y + 4) * w + x] > .5) { yb = y; break; }
      if (yb > 10 && yb < h - 8) { let s = 0; for (let d = 3; d <= 9; d += 2) s += Wl[(yb - d) * w + x]; if (s / 4 > .5) P.push([(x + .5) / kk, (yb + .5) / kk]); }
      let yc = -1; for (let y = h - 11; y >= 4; y--) if (C[y * w + x] > .5 && C[(y - 2) * w + x] > .5 && C[(y - 4) * w + x] > .5) { yc = y; break; }
      if (yc >= 4 && yc < h - 12) { let s = 0; for (let d = 3; d <= 9; d += 2) s += Wl[(yc + d) * w + x]; if (s / 4 > .5) Q.push([(x + .5) / kk, (yc + .5) / kk]); }
    }
    const exact = opt.f35 > 8 && opt.f35 < 120, f0 = exact ? opt.f35 / 43.27 * Math.hypot(PW, PH) : .75 * Math.max(PW, PH); // Brennweite aus den Fotodaten, sonst typische Handykamera
    let m = fitRoom(P, Q, PW, PH, f0, exact);
    if ((!m || m.inl < Math.max(10, m.n * .45) || !m.walls) && Q.length >= 14) { // Bodenkante verdeckt: Raum aus der Deckenkante schätzen (Bild gedanklich auf den Kopf gestellt)
      const m2 = fitRoom(Q.map(([x, y]) => [x, PH - y]), [], PW, PH, f0, exact), r0 = (250 - 145) / 145;
      if (m2 && m2.walls && m2.inl >= Math.max(10, m2.n * .5)) m = { ...m2, yh: PH - m2.yh, k: m2.k / r0, mL: m2.mL / r0, mR: m2.mR / r0, rho: r0, fromCeiling: true };
    }
    if (!m || m.inl < Math.max(10, m.n * .45) || !m.walls) m = { f: f0, yh: .42 * PH, phi: 0, k: 0, mL: 0, mR: 0, rho: 0, walls: 0, fallback: true };
    m.cx = PW / 2; m.h0 = m.rho ? 250 / (1 + m.rho) : 145;
    // sichtbare Bodenausdehnung im Raumkoordinatensystem (cm)
    const us = [], vs = [], sn = Math.sin(m.phi), cs = Math.cos(m.phi);
    for (let y = 0; y < h; y += 6) for (let x = 0; x < w; x += 6) { if (F[y * w + x] < .5) continue; const X0 = (x + .5) / kk - m.cx, dy = (y + .5) / kk - m.yh; if (dy < 6) continue; const X = m.h0 * X0 / dy, Z = m.h0 * m.f / dy; us.push(X * cs - Z * sn); vs.push(X * sn + Z * cs); }
    us.sort((a, b) => a - b); vs.sort((a, b) => a - b); const pc = (A, q) => A.length ? A[Math.min(A.length - 1, Math.floor(A.length * q))] : 0;
    m.uMin = pc(us, .02); m.uMax = pc(us, .98); m.vMax = pc(vs, .97);
    m.vB = m.k ? m.h0 / m.k : 0; m.uL = m.mL ? m.h0 / m.mL : 0; m.uR = m.mR ? m.h0 / m.mR : 0;
    const clampD = v => Math.round(Math.min(1500, Math.max(60, v)) / 5) * 5;
    const u0 = m.mL ? m.uL : Math.min(m.uMin, m.mR ? m.uR - 60 : m.uMin), u1 = m.mR ? m.uR : Math.max(m.uMax, m.mL ? m.uL + 60 : m.uMax);
    m.u0 = u0; m.u1 = Math.max(u1, u0 + 30); m.v1 = m.k ? m.vB : Math.max(60, m.vMax);
    res.model = m; res.est = { W: clampD(m.u1 - m.u0), D: clampD(m.v1), H: 250 }; res.ok = true;
    res.info = { walls: m.walls, points: P.length, ceiling: !!m.rho, fallback: !!m.fallback };
    return res;
  }

  /* ---------- Flächen fürs Zeichnen ---------- */
  const mul = (A, B) => { const o = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]; return o; };
  function wallZ(m, type, x) { // Tiefe der Wand an Bildspalte x
    const xx = x - m.cx, sn = Math.sin(m.phi), cs = Math.cos(m.phi), s = xx * sn + m.f * cs, t = xx * cs - m.f * sn;
    if (type === 'back') { const u = m.vB * t / s; return -sn * u + cs * m.vB; }
    const uW = type === 'left' ? m.uL : m.uR, v = uW * s / t; return -uW * sn + v * cs;
  }
  function cornerX(m, uW) { const sn = Math.sin(m.phi), cs = Math.cos(m.phi), X = uW * cs + m.vB * sn, Z = -uW * sn + m.vB * cs; return Z > 1 ? m.cx + m.f * X / Z : null; }
  function layout(m, PW) { // Bildspalten der Raumecken
    const sn = Math.sin(m.phi), cs = Math.cos(m.phi), xvp = Math.abs(cs) > .05 ? m.cx + m.f * sn / cs : m.cx;
    let xL = 0, xR = PW, left = !!m.mL, right = !!m.mR, back = !!m.k;
    if (back) { if (left) { const x = cornerX(m, m.uL); if (x === null || x <= 2) left = false; else xL = Math.min(PW, x); } if (right) { const x = cornerX(m, m.uR); if (x === null || x >= PW - 2) right = false; else xR = Math.max(0, x); } if (xR - xL < 4) back = false; }
    else { xL = xR = Math.min(PW, Math.max(0, xvp)); }
    return { xL, xR, left: left && xL > 4, right: right && xR < PW - 4, back };
  }
  function surfaces(m, dims, est, limit, PW, PH) {
    const sn = Math.sin(m.phi), cs = Math.cos(m.phi), f = m.f, cx = m.cx, yh = m.yh, h = m.h0, su = dims.W / est.W, sv = dims.D / est.D, sh = dims.H / est.H, L = layout(m, PW), out = [];
    const HF = [f * cs - cx * sn, f * sn + cx * cs, 0, -yh * sn, yh * cs, f * h, -sn, cs, 0];
    out.push({ auto: 'floor', kind: 'boden', name: 'Boden', w: (m.u1 - m.u0) * su, h: m.v1 * sv, Hm: mul(HF, [1 / su, 0, m.u0, 0, -1 / sv, m.v1, 0, 0, 1]), clip: [[0, yh + 3], [PW, yh + 3], [PW, PH], [0, PH]] });
    const strip = (type, xa, xb) => {
      if (limit == null) return [[xa, 0], [xb, 0], [xb, PH], [xa, PH]];
      const tl = limit / sh, ya = yh + f * (h - tl) / Math.max(1, wallZ(m, type, xa + (xb > xa ? .5 : -.5))), yb = yh + f * (h - tl) / Math.max(1, wallZ(m, type, xb - (xb > xa ? .5 : -.5)));
      return [[xa, ya], [xb, yb], [xb, PH], [xa, PH]];
    };
    if (L.back) {
      const HB = [f * cs - cx * sn, 0, (f * sn + cx * cs) * m.vB, -yh * sn, -f, yh * cs * m.vB + f * h, -sn, 0, cs * m.vB];
      out.push({ auto: 'back', kind: 'wand', name: 'Rückwand', w: (m.u1 - m.u0) * su, h: dims.H, Hm: mul(HB, [1 / su, 0, m.u0, 0, 1 / sh, 0, 0, 0, 1]), clip: strip('back', L.xL, L.xR) });
    }
    const side = (type, uW, xa, xb) => {
      const HS = [f * sn + cx * cs, 0, (f * cs - cx * sn) * uW, yh * cs, -f, -yh * sn * uW + f * h, cs, 0, -sn * uW];
      const A = type === 'left' ? [1 / sv, 0, 0, 0, 1 / sh, 0, 0, 0, 1] : [-1 / sv, 0, m.v1, 0, 1 / sh, 0, 0, 0, 1];
      out.push({ auto: type, kind: 'wand', name: type === 'left' ? 'Wand links' : 'Wand rechts', w: m.v1 * sv, h: dims.H, Hm: mul(HS, A), clip: strip(type, xa, xb) });
    };
    if (L.left) side('left', m.uL, 0, L.xL);
    if (L.right) side('right', m.uR, L.xR, PW);
    if (!L.back && !L.left && !L.right) { // keine Wand sicher erkannt: eine frontale Wand in geschätzter Entfernung
      const mm = { ...m, vB: m.v1 }, HB = [f * cs - cx * sn, 0, (f * sn + cx * cs) * mm.vB, -yh * sn, -f, yh * cs * mm.vB + f * h, -sn, 0, cs * mm.vB];
      out.push({ auto: 'back', kind: 'wand', name: 'Wand', w: (m.u1 - m.u0) * su, h: dims.H, Hm: mul(HB, [1 / su, 0, m.u0, 0, 1 / sh, 0, 0, 0, 1]), clip: limit == null ? [[0, 0], [PW, 0], [PW, PH], [0, PH]] : (() => { const y = yh + f * (h - limit / sh) / Math.max(1, cs * mm.vB); return [[0, y], [PW, y], [PW, PH], [0, PH]]; })() });
    }
    return out;
  }
  function guides(m, PW, PH) { // erkannte Bodenkanten als Linien im Foto
    const L = layout(m, PW), out = [], sn = Math.sin(m.phi), cs = Math.cos(m.phi), y = (type, x) => m.yh + m.f * m.h0 / Math.max(1, wallZ(m, type, x));
    if (L.back) out.push([[L.xL, y('back', L.xL + .5)], [L.xR, y('back', L.xR - .5)]]);
    if (L.left) out.push([[0, y('left', .5)], [L.xL, y('left', L.xL - .5)]]);
    if (L.right) out.push([[L.xR, y('right', L.xR + .5)], [PW, y('right', PW - .5)]]);
    if (L.back && L.left) out.push([[L.xL, y('back', L.xL + .5)], [L.xL, 0]]);
    if (L.back && L.right) out.push([[L.xR, y('back', L.xR - .5)], [L.xR, 0]]);
    out.push([[0, m.yh], [PW, m.yh]]);
    return out;
  }
  /* Möbelstück aus einem Raumfoto herauslösen (Klassen = ADE20K-Nummern, z. B. Schrank, Waschbecken) */
  async function cutout(photo, classes, progress) {
    const seg = await segment(photo, progress, { obj: classes });
    const PW = photo.width, PH = photo.height, kk = Math.min(1, 640 / Math.max(PW, PH)), w = Math.round(PW * kk), h = Math.round(PH * kk);
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(photo, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h).data, I = new Float32Array(w * h); for (let i = 0; i < w * h; i++) I[i] = (.299 * px[i * 4] + .587 * px[i * 4 + 1] + .114 * px[i * 4 + 2]) / 255;
    const q = guided(I, upsample(seg.obj, seg.w, seg.h, w, h), w, h, Math.max(3, Math.round(w / 110)), 1e-3);
    let x0 = w, y0 = h, x1 = 0, y1 = 0, n = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (q[y * w + x] > .5) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (n < w * h * .015) return null;
    const out = document.createElement('canvas'), bx = Math.max(0, Math.floor(x0 / kk) - 2), by = Math.max(0, Math.floor(y0 / kk) - 2), bw = Math.min(PW - bx, Math.ceil((x1 - x0 + 1) / kk) + 4), bh = Math.min(PH - by, Math.ceil((y1 - y0 + 1) / kk) + 4);
    out.width = bw; out.height = bh; const og = out.getContext('2d'); og.drawImage(photo, bx, by, bw, bh, 0, 0, bw, bh);
    og.globalCompositeOperation = 'destination-in'; og.imageSmoothingQuality = 'high'; og.drawImage(alphaCanvas(q, w, h), bx * kk, by * kk, bw * kk, bh * kk, 0, 0, bw, bh);
    return out;
  }
  return { detect, cutout, surfaces, guides, setDebugSeg: u => { debugSeg = u; }, config: CFG, reset: () => { session = null; } };
})();
