// Service worker: tiene una copia dei file dell'app sul tablet,
// così funziona anche senza internet.
// Quando cambio i file, aumento il numero di versione qui sotto.
const VERSIONE = 'leggiamo-v2';
const FILE = [
  './', 'index.html', 'style.css', 'db.js', 'audio.js', 'app.js', 'manifest.webmanifest',
  'font/andika-400.woff2', 'font/andika-700.woff2', 'icone/icona-192.png', 'icone/icona-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSIONE).then(c => c.addAll(FILE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(nomi => Promise.all(nomi.filter(n => n !== VERSIONE).map(n => caches.delete(n))))
    .then(() => self.clients.claim()));
});

// Prima prova internet (per avere sempre l'ultima versione), se manca usa la copia
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request)
      .then(r => { const copia = r.clone(); caches.open(VERSIONE).then(c => c.put(e.request, copia)); return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
