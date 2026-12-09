// sw.js - TN4D sin conexión: guarda la app y las librerías para abrirla en terreno sin señal.
// Los datos (registros, fotos) esperan en la cola de IndexedDB hasta que vuelve la conexión.
const VERSION = "tn4d-v2";
const BASE = ["./", "index.html", "app.js", "cad.js", "datos.js", "config.js", "manifest.webmanifest", "icono.svg",
  "lib/three.min.js", "lib/OrbitControls.js", "lib/GLTFLoader.js"];
self.addEventListener("install", e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(BASE)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;   // API y archivos del servidor: siempre a la red
  // red primero (versión nueva); si no hay señal, la copia guardada
  e.respondWith(fetch(e.request)
    .then(r => { if (r.ok) { const c = r.clone(); caches.open(VERSION).then(k => k.put(e.request, c)); } return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match("index.html"))));
});
