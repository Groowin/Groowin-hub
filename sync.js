/*
  Құрылғылар арасындағы синхрон (хабта ғана): ағымдағы сөйлесу, «Күнделікті» тізімі, «Барамын» белгілері, Маэстро өзі сұрайтын сәттер.
  Үш жақты біріктіру: соңғы ортақ күй (base) сақталады, сондықтан бір жақта өшкені екінші жақтан қайтып келмейді.
  Тасымалдайтын — gate.js (pull/push), кілттері app:maestro:*. Телефон хабарландыруының күйі де осында (мәтінсіз).
*/
(function () {
  const G = window.groowinGate;
  if (!G || !G.push) return;
  const BASE = 'groowin-sync-base', P = 'app:maestro:', LIMIT = 380000;
  const rd = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  const wr = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  // Базада jsonb кілттердің ретін ауыстырады, сондықтан салыстыру ретке тәуелсіз
  const S = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((y) => [y, x[y]])) : x));

  /** Кілт → мән карталарын біріктіру. base жоқ болса, екеуінің қосындысы. Екеуі де өзгерсе, осы құрылғынікі */
  function three(base, mine, theirs) {
    const out = {};
    new Set([...Object.keys(theirs), ...Object.keys(mine)]).forEach((k) => {
      const b = base && S(base[k]), m = S(mine[k]), t = S(theirs[k]);
      const v = !base ? (mine[k] === undefined ? theirs[k] : mine[k]) : m === b ? theirs[k] : t === b ? mine[k] : mine[k] === undefined ? theirs[k] : mine[k];
      if (v !== undefined) out[k] = v;
    });
    return out;
  }
  const byId = (l) => Object.fromEntries((Array.isArray(l) ? l : []).filter((x) => x && x.id).map((x) => [x.id, x]));

  const DOCS = {
    routines: {
      ready: () => window.groowinRoutines && window.groowinRoutines.adopt && !window.groowinRoutines.editing(),
      get: () => window.groowinRoutines.read(),
      merge: (b, m, t) => Object.values(three(b && byId(b), byId(m), byId(t))),
      set: (v) => window.groowinRoutines.adopt(v),
    },
    going: {
      ready: () => !!window.groowinEvents,
      get: () => window.groowinEvents.going(),
      merge: (b, m, t) => three(b, m, t || {}),
      set: (v) => window.groowinEvents.adopt(v),
    },
    checkins: {
      ready: () => !!window.groowinCheckins,
      get: () => window.groowinCheckins.get(),
      merge: (b, m, t) => Object.values(three(b && byId(b), byId(m), byId(t))),
      set: (v) => window.groowinCheckins.adopt(v),
    },
    chat: {
      ready: () => window.groowinChat && !window.groowinChat.busy(),
      get: () => window.groowinChat.get(),
      merge(b, m, t) {
        if (!t || !t.id) return m;
        if (!m.id) return t;
        // Басқа сөйлесу: соңғы жанданғаны ашық қалады, екіншісі «Бұрынғы сөйлесулерге» түседі
        if (m.id !== t.id) return t.t > m.t ? t : m;
        const key = (l) => Object.fromEntries((l || []).map((x) => [x.at + x.role[0], x]));
        const list = Object.values(three(b && b.id === m.id ? key(b.chat) : null, key(m.chat), key(t.chat))).sort((x, y) => x.at - y.at || (x.role === 'user' ? -1 : 1)).slice(-30);
        return { id: m.id, t: Math.max(m.t, t.t), chat: list };
      },
      set: (v) => window.groowinChat.set(v),
      fit(v) { const o = { ...v, chat: [...v.chat] }; while (o.chat.length > 2 && JSON.stringify(o).length > LIMIT) o.chat.shift(); return o; },
    },
  };

  async function merge(items) {
    const cloud = Object.fromEntries((items || []).map((x) => [x.key, x.data]));
    const base = rd(BASE, {}), out = [], after = {};
    Object.entries(DOCS).forEach(([k, d]) => {
      try {
        if (!d.ready()) return;
        const mine = d.get(), theirs = cloud[P + k];
        let v = theirs == null ? mine : d.merge(base[k], mine, theirs);
        if (S(v) !== S(mine)) { d.set(v); v = d.get(); }
        if (d.fit) v = d.fit(v);
        const empty = Array.isArray(v) ? !v.length : k === 'chat' ? !v.id : !Object.keys(v).length;
        if (S(v) !== S(theirs) && !(theirs == null && empty)) out.push({ key: P + k, data: v });
        after[k] = v;
      } catch (e) { console.warn('sync', k, e); }
    });
    const ph = phone();
    if (ph && S(ph) !== S(cloud[P + 'phone'])) out.push({ key: P + 'phone', data: ph });
    if (out.length) await G.push(out);
    wr(BASE, { ...rd(BASE, {}), ...after });
  }

  /** Хабарландыру неге келмейтінін табу үшін: рұқсаттар мен дабыл күнделігі, мәтіндері кірмейді */
  function phone() {
    const A = window.GroowinApp;
    if (!A || !A.notifHealth) return null;
    try {
      const h = JSON.parse(A.notifHealth());
      return { build: A.versionCode ? Number(A.versionCode('kz.groowin.hub')) : 0, notif: h.notif, off: h.off, exact: h.exact, power: h.power, limited: h.limited, xiaomi: h.xiaomi, push: !!h.push, pushAt: h.pushAt || 0, tz: h.tz, asked: rd('groowin-nfix', {}).autostart || 0, log: (h.log || []).slice(0, 15).map((x) => ({ k: x.k, at: x.at, t: x.t, s: x.s })) };
    } catch (e) { return null; }
  }

  /** Телефонды Google арқылы ояту: құрылғы бір рет тіркеледі, қалғанын қосымша өзі жасайды (Push.kt) */
  let joining = false;
  async function join() {
    const A = window.GroowinApp;
    if (joining || !A || !A.setPush || A.pushReady()) return;
    joining = true;
    try {
      const t = await G.token();
      const r = await fetch('https://okgphzubuldtdzsfqkap.supabase.co/functions/v1/push', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-hub-token': t || '' }, body: '{"op":"register"}' });
      const d = await r.json();
      if (d.key) A.setPush(d.key);
    } finally { joining = false; }
  }

  let chain = Promise.resolve(), timer = null;
  document.addEventListener('groowin:pulled', (e) => { join().catch(() => { /* желі жоқ: келесі жолы */ }); chain = chain.then(() => merge(e.detail.items)).catch(() => { /* желі жоқ: келесі жолы */ }); });
  const soon = (ms) => { clearTimeout(timer); timer = setTimeout(() => G.sync(), ms); };
  document.addEventListener('groowin:local', () => soon(1500));
  // Маэстро ашық тұрғанда екінші құрылғыдан жазылғаны өзі көрінеді
  setInterval(() => { const d = document.getElementById('maestro'); if (d && d.open && document.visibilityState === 'visible') G.sync(); }, 25000);
  window.groowinSync = { three, merge };
})();
