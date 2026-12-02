/* Service worker: permite instalar el panel como app y usarlo sin conexión.
   - Archivos propios: primero la red (siempre la última versión si hay internet), si no, la copia guardada.
   - Fuentes de Google, Three.js y retratos: primero la copia guardada (no cambian). */
const VERSION = 'v2';
const SHELL = `panel-shell-${VERSION}`;
const RUNTIME = `panel-runtime-${VERSION}`;
const PRECACHE = [
  './', 'index.html', 'manifest.webmanifest', 'css/style.css',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png',
  'js/core.js', 'js/dice.js', 'js/extractor.js', 'js/forms.js', 'js/generator.js', 'js/glossary.js', 'js/level20sync.js',
  'js/main.js', 'js/model3d.js', 'js/nivel20.js', 'js/rules.js', 'js/store.js', 'js/ui.js', 'js/views.js',
  'data/character.json', 'data/characters/index.json', 'data/characters/zyron.json', 'data/characters/zyron-gamble-master.json',
  'data/characters/bob.json', 'data/characters/eryn.json',
];
const STATIC_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdnjs.cloudflare.com'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== RUNTIME).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) { e.respondWith(networkFirst(req)); return; }
  if (STATIC_HOSTS.includes(url.hostname) || req.destination === 'image') e.respondWith(cacheFirst(req));
});

async function networkFirst(req) {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());   // la próxima vez sin conexión se usa esta versión
    return res;
  } catch {
    // ignoreSearch: «?sync=…» (favorito) o «cache: no-cache» no deben impedir usar la copia guardada
    const hit = await cache.match(req, { ignoreSearch: true })
      || (req.mode === 'navigate' && await cache.match('index.html'));
    return hit || new Response('Sin conexión', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(RUNTIME);
  const hit = await cache.match(req);
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
    return res;
  } catch {
    return Response.error();
  }
}
