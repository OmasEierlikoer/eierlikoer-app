/* Eierlikör-App: Offline-Datei (Service Worker)
   - Die App selbst (index.html) wird immer zuerst frisch aus dem Netz geholt, damit Updates sofort ankommen.
   - Ohne Netz (oder wenn es länger als 4 Sekunden dauert) wird die zuletzt gespeicherte Version gezeigt.
   - Dropbox-Daten laufen nicht über diese Datei, sondern direkt über den automatischen Abgleich. */
const CACHE = 'eierlikoer-app-v2';
const SHELL = ['./', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
const PAGE_KEY = new URL('./', self.registration.scope).href;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function freshPage(url) {
  const res = await fetch(url, { cache: 'no-cache', credentials: 'same-origin' });
  if (!res.ok) return res;
  // Safari mag keine weitergeleiteten Antworten für Seitenaufrufe – daher neu verpacken.
  const clean = res.redirected ? new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers }) : res;
  const cache = await caches.open(CACHE);
  await cache.put(PAGE_KEY, clean.clone());
  return clean;
}
async function pageResponse(request) {
  const network = freshPage(request.url);
  const timeout = new Promise(resolve => setTimeout(() => resolve(null), 4000));
  try {
    const res = await Promise.race([network, timeout]);
    if (res) return res;
  } catch (e) { /* offline */ }
  const cached = await caches.match(PAGE_KEY);
  if (cached) { network.catch(() => {}); return cached; }
  return network;
}
self.addEventListener('fetch', event => {
  const req = event.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.searchParams.has('versioncheck')) return;
  if (req.mode === 'navigate') { event.respondWith(pageResponse(req)); return; }
  // Symbole & Co.: sofort aus dem Speicher, im Hintergrund aktualisieren.
  event.respondWith(caches.open(CACHE).then(async cache => {
    const hit = await cache.match(req, { ignoreSearch: true });
    const update = fetch(req).then(res => { if (res.ok) cache.put(req, res.clone()); return res; });
    if (hit) { event.waitUntil(update.catch(() => {})); return hit; }
    return update;
  }));
});
