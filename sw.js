// Service worker: la shell dell'app (pagina, CSS, moduli, icone) si mette in cache all'installazione.
// Per i file della stessa origine vale network-first con attesa breve: con rete buona arriva la versione nuova,
// con rete lenta o assente si usa la copia in cache e intanto la cache si aggiorna. Firebase, CDN, mappe e API esterne non passano di qui.
// Il service worker cancella solo le sue Cache Storage: mai localStorage né IndexedDB (lì Firebase Auth tiene l'utente anonimo).
const CACHE = 'dispersi-v13';
const WAIT_MS = 2000;
const SHELL = [
  './', 'index.html', 'css/style.css', 'manifest.webmanifest', 'favicon.svg',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png',
  ...['app', 'config', 'keys', 'store', 'store-demo', 'store-firebase', 'firebase-app', 'clock', 'logic', 'zone', 'geo', 'schedule', 'reschedule', 'places', 'icons',
    'ai', 'ai-mock', 'ai-firebase', 'prompts'].map((n) => `js/${n}.js`),
  ...['dom', 'join', 'lobby', 'mission', 'editor', 'meals', 'chat', 'plans', 'revealed', 'map', 'place-search', 'meal-watch', 'unlock', 'tirana', 'nav-links'].map((n) => `js/ui/${n}.js`),
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      // 'reload' salta la cache HTTP del browser; un file mancante non blocca l'installazione
      .then((c) => Promise.all(SHELL.map((u) => c.add(new Request(new URL(u, self.registration.scope), { cache: 'reload' })).catch(() => {}))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  const cached = () => caches.match(req, { ignoreSearch: true }).then((hit) => hit || (req.mode === 'navigate' ? caches.match(new URL('index.html', self.registration.scope)) : undefined));
  const net = fetch(req).then((res) => {
    if (res.ok) {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
    }
    return res;
  });
  // La risposta di rete, anche se arriva dopo il tempo d'attesa, aggiorna comunque la cache
  e.waitUntil(net.catch(() => {}));
  e.respondWith(
    Promise.race([net, new Promise((_, no) => setTimeout(no, WAIT_MS))])
      .catch(() => cached().then((hit) => hit || net)),
  );
});
