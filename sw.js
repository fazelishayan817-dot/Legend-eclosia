/* Légendes Éclosia : jeu hors ligne.
   Code et styles (HTML, JS, CSS) : le réseau d'abord, pour avoir toujours la dernière version ;
   le cache ne sert que sans connexion.
   Images et sons : le cache d'abord (rapide), mis à jour en arrière-plan. */
const CACHE = 'eclosia-v20';
const CORE = ['./', 'index.html', 'theme.css', 'data.js', 'game.js', 'battle.js', 'extras.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(CORE.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

const isCode = req => req.mode === 'navigate' || /\.(html|js|css|webmanifest)$/.test(new URL(req.url).pathname) || new URL(req.url).pathname.endsWith('/');

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    if (isCode(req)) {
      try {
        const r = await fetch(req, { cache: 'no-cache' });
        if (r && r.ok) { c.put(req, r.clone()); return r; }
        return (await c.match(req)) || r;
      } catch (_) {
        return (await c.match(req)) || (await c.match('index.html'));
      }
    }
    const hit = await c.match(req);
    const net = fetch(req).then(r => { if (r && r.ok) c.put(req, r.clone()); return r; }).catch(() => null);
    return hit || (await net) || c.match('index.html');
  }));
});
