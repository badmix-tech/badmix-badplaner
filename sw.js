// Badplaner – Offline-Cache. Bei jeder neuen Version VERSION erhöhen.
const VERSION = 'badplaner-2026-11-28-11';
const KI = 'badplaner-ki-1'; // KI-Modell und Rechenkern: bleiben über App-Updates hinweg erhalten
const ASSETS = [
 "./",
 "./ai.js",
 "./app.js",
 "./beispiel/bad-leer.webp",
 "./beispiel/dusche-chrom.webp",
 "./beispiel/dusche-schwarz.webp",
 "./beispiel/scene.json",
 "./beispiel/spiegel-led.webp",
 "./beispiel/spiegel-rund.webp",
 "./beispiel/waschtisch-anthrazit.webp",
 "./beispiel/waschtisch-eiche.webp",
 "./beispiel/waschtisch-weiss.webp",
 "./beispiel/wc-schwarz.webp",
 "./beispiel/wc-weiss.webp",
 "./fonts/schibsted-grotesk-latin-400-normal.woff2",
 "./fonts/schibsted-grotesk-latin-500-normal.woff2",
 "./fonts/schibsted-grotesk-latin-700-normal.woff2",
 "./fonts/schibsted-grotesk-latin-800-normal.woff2",
 "./icons/apple-touch-icon.png",
 "./icons/favicon-64.png",
 "./icons/icon-192.png",
 "./icons/icon-512.png",
 "./icons/icon-maskable-512.png",
 "./index.html",
 "./manifest.webmanifest",
 "./ort/ort-wasm-simd-threaded.mjs",
 "./ort/ort.wasm.min.js",
 "./tex/beton-grau.webp",
 "./tex/holz-eiche.webp",
 "./tex/marmor-nero.webp",
 "./tex/marmor-weiss.webp",
 "./tex/stein-greige.webp",
 "./tex/terrazzo-hell.webp",
 "./tex/travertin-beige.webp",
 "./tex/uni-anthrazit.webp",
 "./tex/uni-sand.webp",
 "./tex/uni-weiss.webp"
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' }))))  /* 'reload': nie veraltete Dateien aus dem Browser-Zwischenspeicher übernehmen */.then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== KI).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method === 'GET' && url.hostname === 'cdn.jsdelivr.net' && url.pathname.includes('/onnxruntime-web@')) {
    e.respondWith(caches.open(KI).then(c => c.match(req).then(hit => hit || fetch(req).then(res => { if (res.ok) c.put(req, res.clone()); return res; }))));
    return;
  }
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => req.mode === 'navigate' ? caches.match('./index.html') : Response.error()))
  );
});
