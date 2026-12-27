// Хабтың өз файлдарын сақтайды: желі болмаса да ашылады.
// Файл өзгерсе, VERSION-ды көтер.
const VERSION = 'groowin-hub-v91';
const SHELL = [
  './',
  'index.html',
  'styles.css',
  'app.js',
  'projects.js',
  'illustrations.js',
  'theme.js',
  'search-index.js',
  'inbox.js', 'live.js',
  'account.js',
  'plans.js',
  'viz.js',
  'google.js',
  'pics.js',
  'maestro.js', 'code.js', 'voice.js',
  'routines.js',
  'events.js',
  'sync.js',
  'habits.js',
  'gate.js',
  'lesson.html',
  'lesson.js',
  'lesson.css',
  'vendor/qrcode.js',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-white.svg',
  'icons/icon-milk.svg',
  'icons/icon-black.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'fonts/geologica-cyr.woff2',
  'fonts/geologica-cyrext.woff2',
  'fonts/geologica-lat.woff2',
  'fonts/onest-cyr.woff2',
  'fonts/onest-cyrext.woff2',
  'fonts/onest-lat.woff2',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;

  // Беттер мен жобалар тізімі: алдымен желі (жаңа жоба бірден көрінуі үшін), болмаса кэш.
  const fresh = req.mode === 'navigate' || /\/(projects|app|illustrations|theme|search-index|live|account|lesson|maestro|code|voice|plans|words\d?|grammar|gate|google|routines|events|habits|inbox|sync)\.js$|\.css$/.test(req.url);
  if (fresh) {
    e.respondWith(
      fetch(req)
        .then((res) => { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); return res; })
        .catch(() => caches.match(req).then((r) => r || caches.match('index.html')))
    );
    return;
  }

  // Қалғаны (шрифт, иконка, vendor): алдымен кэш, болмаса желіден алып сақтаймыз
  e.respondWith(caches.match(req).then((r) => r || fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
    return res;
  })));
});
