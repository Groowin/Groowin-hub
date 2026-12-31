// Хабтың өз файлдарын сақтайды: желі болмаса да ашылады.
// Файл өзгерсе, VERSION-ды көтер.
const VERSION = 'groowin-hub-v100';
const BOX = 'groowin-push'; // iPhone ескертулерінің тізімі (push.js), нұсқа ауысса да қалады
const SHELL = [
  './',
  'index.html',
  'styles.css',
  'app.js',
  'projects.js',
  'illustrations.js',
  'theme.js', 'scenes.js',
  'search-index.js',
  'inbox.js', 'push.js', 'live.js',
  'account.js',
  'plans.js',
  'robot.js',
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
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== BOX).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;

  // Беттер мен жобалар тізімі: алдымен желі (жаңа жоба бірден көрінуі үшін), болмаса кэш.
  const fresh = req.mode === 'navigate' || /\/(projects|app|illustrations|theme|scenes|search-index|live|account|lesson|maestro|code|voice|plans|words\d?|grammar|gate|google|routines|events|habits|inbox|push|sync)\.js$|\.css$/.test(req.url);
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

/* ---------- iPhone хабарландыруы (push.js) ---------- */
// iOS әр белгіге көрінетін хабарлама талап етеді, әйтпесе жазылуды өшіреді. Сондықтан қай жолмен болса да бірдеңе көрсетеміз.
const show = (x) => self.registration.showNotification(x.title, { body: x.text || '', tag: x.k, icon: 'icons/icon-192.png', data: { go: x.go || '' } });
async function onPush(d) {
  if (d && d.t) return show({ title: d.t, text: d.b, k: d.g, go: d.go });
  // Мәтінсіз белгі: уақыты келген ескертулер осы телефонда сақтаулы
  const box = await caches.open(BOX), get = (k, v) => box.match(k).then((r) => (r ? r.json() : v)).catch(() => v);
  const now = Date.now(), due = await get('due', []), seen = await get('seen', {});
  const past = due.filter((x) => x.at <= now + 30e3 && x.at > now - 864e5).sort((a, b) => a.at - b.at);
  const fresh = past.filter((x) => !seen[x.k]);
  fresh.forEach((x) => { seen[x.k] = now; });
  await box.put('seen', new Response(JSON.stringify(Object.fromEntries(Object.entries(seen).filter(([, t]) => t > now - 2 * 864e5)))));
  // Телефон өшіп тұрып, бірнеше белгі қатар келсе, соңғысы өз орнына қайта жазылады
  const list = fresh.length ? fresh : past.slice(-1);
  if (!list.length) return show({ title: 'Маэстро', text: 'Ескерткіштің уақыты келді', k: 'wake', go: '#maestro' });
  return Promise.all(list.map(show));
}
self.addEventListener('push', (e) => {
  let d = null;
  try { d = e.data && e.data.json(); } catch (er) { /* мәтінсіз */ }
  e.waitUntil(onPush(d));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const go = (e.notification.data && e.notification.data.go) || '', root = new URL('./', self.location).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((l) => {
    const c = l.find((x) => x.url.split(/[?#]/)[0].replace(/index\.html$/, '') === root);
    if (!c) return self.clients.openWindow(root + go);
    if (go) c.postMessage({ go });
    return c.focus();
  }));
});
