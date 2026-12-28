/*
  iPhone хабарландыруы (Web Push). iOS оны тек үй экранына қосылған хабқа береді (16.4 және жаңасы).

  Ескерту мәтіні телефонда қалады: сервер уақыты келгенде мәтінсіз белгі жібереді, мәтінді sw.js осы жерде сақталған тізімнен алады.
  Келетіндері: еске салу, Маэстроның өз сұрағы, «Барамын» шаралары, «Өз ісім», жауап пен бағдарлама дайын болғаны.
  Жаңалық, ауа райы, вакансия, таңғы шолу, кешкі сұрау, жоспар мерзімі, English пен терең зерттеу хабарламасын Android қосымшасының өзі жасайды, мұнда жоқ.
  bridge() Android көпірінің setAlarm/cancelAlarm/alarms/askNotify әдістерін қайталайды, сондықтан қалған код екеуін бірдей шақырады.
*/
(function () {
  const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (window.GroowinApp || !IOS) return;
  const URL_ = 'https://okgphzubuldtdzsfqkap.supabase.co/functions/v1/push';
  const LIST = 'groowin-alarms', KEY = 'groowin-wpush', PUB = 'groowin-wpush-pub', BOX = 'groowin-push', DAY = 864e5;
  const rd = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  const wr = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const home = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const can = () => home() && 'PushManager' in window && 'Notification' in window && 'serviceWorker' in navigator && 'caches' in window;
  // bad — Apple алғашқы хабарламаны қабылдамаған: қайта қосылғанша «қосулы» деп көрсетпейміз
  const on = () => { const k = rd(KEY, {}); return can() && Notification.permission === 'granted' && !!k.key && !k.bad; };
  const user = () => window.groowinAccount && window.groowinAccount.user && window.groowinAccount.user();
  let busy = false, err = '';

  async function call(body, token) {
    const r = await fetch(URL_, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { 'x-hub-token': token } : {}) }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.error || 'Сервер жауап бермеді'), { status: r.status });
    return d;
  }

  /* ---------- Тізім ---------- */
  const alarms = () => rd(LIST, []).filter((x) => x && x.id && x.at > Date.now());
  const two = (n) => String(n).padStart(2, '0');
  const stamp = (t) => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`; };

  /** «Өз ісім» қайталанады, Apple-ге әр күні бөлек уақыт керек: алдағы 30 күнді жаямыз, хаб ашылған сайын жаңарады */
  function daily() {
    const out = [], now = Date.now();
    (window.groowinRoutines ? window.groowinRoutines.read() : []).filter((x) => x.on && x.kind === 'todo').forEach((x) => {
      const [h, m] = x.time.split(':').map(Number);
      for (let n = 0; n < 30; n++) {
        const t = new Date(); t.setDate(t.getDate() + n); t.setHours(h, m, 0, 0);
        if (t > now && x.days.includes((t.getDay() + 6) % 7 + 1)) out.push({ k: `r:${x.id}:${+t}`, title: x.title, text: x.text || '', at: +t, go: '#routine=' + x.id });
      }
    });
    return out;
  }
  function due() {
    const a = alarms().map((x) => ({ k: `a:${x.id}:${x.at}`, title: x.title, text: x.text || '', at: x.at, go: /^ev-/.test(x.id) ? '#day' : '#maestro' }));
    return [...a, ...daily().sort((x, y) => x.at - y.at).slice(0, Math.max(0, 100 - a.length))].sort((x, y) => x.at - y.at);
  }

  /* ---------- Жазылу ---------- */
  const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  async function pub() {
    let k = rd(PUB, '');
    if (!k) { k = (await call({ op: 'vapid' })).key; wr(PUB, k); }
    return k;
  }
  async function subscribe() {
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error('Хабты жауып, қайта аш')), 10000))]);
    return (await reg.pushManager.getSubscription()) || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(await pub()) });
  }

  // Құрылғы кілті аккаунтқа байланады: басқа адам кірсе, ескісі мен оның ескертулері өшеді (send)
  async function register(u) {
    const old = rd(KEY, {});
    if (old.key && old.uid === u.id) return old.key;
    const d = await call({ op: 'register' }, await window.groowinGate.token());
    wr(KEY, { ...rd(KEY, {}), key: d.key, uid: u.id });
    return d.key;
  }

  let sent = '', sentAt = 0, chain = Promise.resolve(), timer = null;
  async function send(hello) {
    if (!can()) return;
    const u = user(), who = rd(KEY, {});
    if (u && who.uid && who.uid !== u.id) {
      if (who.key) await call({ op: 'drop', key: who.key });
      wr(KEY, {}); wr(LIST, []);
    }
    const list = due(), sign = JSON.stringify(list);
    // Уақыты өтіп, белгісі әлі келмегендері де керек: соңғы тәуліктегілер қалады
    const box = await caches.open(BOX), was = await box.match('due').then((r) => (r ? r.json() : [])).catch(() => []);
    const live = new Set(list.map((x) => x.k)), ids = new Set(rd(LIST, []).map((x) => `a:${x.id}:${x.at}`));
    const late = was.filter((x) => !live.has(x.k) && x.at <= Date.now() && x.at > Date.now() - DAY && (x.k[0] === 'r' || ids.has(x.k)));
    await box.put('due', new Response(JSON.stringify([...late, ...list])));
    if (Notification.permission !== 'granted' || !u) return;
    if (!hello && sign === sent && Date.now() - sentAt < 6 * 36e5) return;
    const sub = (await subscribe()).toJSON(), body = async () => ({ op: 'due', key: await register(u), web: { endpoint: sub.endpoint, keys: sub.keys }, times: [...new Set(list.map((x) => x.at))], ...(hello ? { hello: true } : {}) });
    let d;
    try { d = await call(await body()); } catch (e) {
      if (e.status !== 401 || !rd(KEY, {}).key) throw e;
      wr(KEY, { ...rd(KEY, {}), uid: u.id, key: '' }); // сервер бұл құрылғыны ұмытқан: қайта тіркелеміз
      d = await call(await body());
    }
    if (hello) wr(KEY, { ...rd(KEY, {}), bad: d.sent === 'ok' ? '' : String(d.sent).slice(0, 80) });
    if (hello && d.sent !== 'ok') throw new Error('Apple қабылдамады: ' + d.sent);
    sent = sign; sentAt = Date.now();
  }
  const queue = (hello) => { const p = chain.then(() => send(hello)); chain = p.catch((e) => { console.warn('push', e.message); }); return p; };
  const soon = () => { clearTimeout(timer); timer = setTimeout(() => queue(false), 700); };

  function paint() {
    if (window.groowinRenderConn) window.groowinRenderConn();
    if (window.groowinRoutines && !window.groowinRoutines.editing()) window.groowinRoutines.render();
  }
  /** Рұқсат терезесі тек басқан сәтте шығады, сондықтан бірінші қадам — осы сұрау */
  async function enable() {
    if (!can() || busy) return;
    const asked = Notification.requestPermission();
    busy = true; err = ''; paint();
    try { if ((await asked) === 'granted') await queue(true); } catch (e) { err = e.message; }
    busy = false; paint();
  }

  const bridge = {
    setAlarm(json) {
      const a = JSON.parse(json), at = +new Date(String(a.at).replace(' ', 'T'));
      if (!(at > Date.now())) return JSON.stringify({ ok: false, error: 'Уақыты өтіп кеткен' });
      const rest = rd(LIST, []).filter((x) => x.id !== a.id && x.at > Date.now() - DAY);
      if (rest.filter((x) => x.at > Date.now()).length >= 60) return JSON.stringify({ ok: false, error: 'Ескерткіш тым көп: 60-тан аспайды' });
      wr(LIST, [...rest, { id: a.id, title: a.title, text: a.text || '', at }]);
      soon();
      return JSON.stringify({ ok: true, id: a.id, notif: on(), exact: true });
    },
    cancelAlarm(id) { wr(LIST, rd(LIST, []).filter((x) => x.id !== id)); soon(); },
    alarms: () => JSON.stringify({ notif: on(), alarms: alarms().sort((x, y) => x.at - y.at).map((x) => ({ id: x.id, title: x.title, text: x.text, at: stamp(x.at) })) }),
    askNotify: enable,
  };

  /* ---------- Үй экранына қосу ---------- */
  // iOS сайтқа өзін орнатуға рұқсат бермейді (Android-тағы «Орнату» терезесі жоқ), сондықтан жолын көрсетеміз.
  // Үй экранындағы хаб Safari-дегі кіруді көрмейді: карточка кіруден БҰРЫН шығады, әйтпесе адам екі рет кіреді
  const ADD = 'groowin-ios-add';
  const SHARE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3.5M8 7l4-4 4 4M8 10.5H6v10h12v-10h-2"/></svg>', PLUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/></svg>';
  function guide() {
    let d = document.getElementById('ios-add');
    if (!d) {
      d = document.createElement('dialog');
      d.id = 'ios-add'; d.className = 'sheet ios-add'; d.setAttribute('aria-labelledby', 'ios-add-t');
      const inner = !/Safari\//.test(navigator.userAgent); // Instagram, Telegram т.б. ішіндегі браузер орната алмайды
      d.innerHTML = `<div class="sheet-head"><h2 id="ios-add-t">Groowin-ді iPhone-ға орнат</h2></div>${inner
        ? '<p>Алдымен осы бетті Safari-де аш: ⋯ не компас белгісі → «Safari-де ашу».</p>'
        : `<ol><li>${SHARE}<span>«Бөлісу» белгісін бас. Көрінбесе, алдымен ⋯ бас</span></li><li>${PLUS}<span>«На экран „Домой“» (Add to Home Screen) таңда</span></li><li><img src="icons/icon-192.png" alt="" width="26" height="26"><span>«Добавить» бас та, жаңа белгішеден аш</span></li></ol>`}
        <button type="button" class="btn btn-ink" data-ios-close>Түсіндім</button>`;
      document.body.append(d);
      d.addEventListener('close', () => wr(ADD, Date.now()));
    }
    if (!d.open) d.showModal();
  }
  if (!home()) {
    const start = () => {
      const b = document.getElementById('install');
      if (b) { b.hidden = false; b.addEventListener('click', guide); }
      // Өзі екі аптада бір реттен жиі шықпайды; Google-дан қайтқан сәтте кедергі жасамайды
      if (Date.now() - rd(ADD, 0) > 14 * DAY && !/access_token=|error=/.test(location.hash)) setTimeout(() => { if (!document.querySelector('dialog[open]')) guide(); }, 1200);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
    document.addEventListener('click', (e) => { if (e.target.closest('[data-ios-close]')) document.getElementById('ios-add').close(); else if (e.target.closest('[data-ios-add]')) guide(); });
  }

  const button = '<button type="button" class="conn-btn" data-push-on>Қосу</button>';
  /** Профильдегі «Хабарландыру» жолы */
  function row(icon) {
    const denied = can() && Notification.permission === 'denied';
    const bad = rd(KEY, {}).bad, fail = err || (bad && can() && !denied ? 'Apple қабылдамады: ' + bad : '');
    const sub = fail && !busy ? `Қосылмады: ${fail}` : busy ? 'Қосылып жатыр' : on() ? 'Маэстро уақытында хабарлайды'
      : can() ? (denied ? 'iPhone баптауы → Хабарландыру → Groowin → рұқсат бер' : 'Еске салу мен дайын жауап хабарлама болып келеді')
      : home() ? 'iOS 16.4 не одан жаңасы керек' : 'Алдымен хабты үй экранына қос';
    const tail = busy ? '' : on() && !fail ? '<span class="conn-on">қосулы</span>' : can() && !denied ? button : !home() ? '<button type="button" class="conn-btn" data-ios-add>Қалай?</button>' : '';
    return `<li class="conn-row conn-health"><span class="conn-ic">${icon}</span><span class="conn-txt"><b>Хабарландыру</b><small>${sub.replace(/[&<>]/g, '')}</small></span>${tail || '<span></span>'}</li>`;
  }
  /** «Күнделікті» тізімінің басында: әлі қосылмаса ғана */
  const note = () => (on() ? '' : can() && Notification.permission !== 'denied' ? `<p class="rt-note">Уақытында хабарлауы үшін хабарландыруды қос. ${button}</p>` : '<p class="rt-note">Хабарландыруды қосу: Профиль → Хабарландыру.</p>');

  document.addEventListener('click', (e) => { if (e.target.closest('[data-push-on]')) enable(); });
  document.addEventListener('groowin:local', soon);
  document.addEventListener('groowin:pulled', () => setTimeout(soon, 1500)); // басқа құрылғыдан келген істер
  document.addEventListener('groowin:user', (e) => {
    if (e.detail) { soon(); return; }
    // Шыққан адамның хабарламасы бұл телефонға келмеуі керек
    const { key: k, uid } = rd(KEY, {});
    wr(KEY, { uid }); sent = '';
    if (k) call({ op: 'drop', key: k }).catch(() => {});
    if ('caches' in window) caches.delete(BOX);
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) soon(); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', (e) => {
    const go = e.data && e.data.go;
    if (typeof go !== 'string' || !/^#(maestro|day|routine=[\w.-]+)$/.test(go)) return;
    if (location.hash === go) history.replaceState(null, '', location.pathname + location.search);
    location.hash = go;
  });

  window.groowinPush = { home, can, on, enable, row, note, bridge: () => (can() ? bridge : null) };
})();
