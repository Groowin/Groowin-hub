/*
  Groowin есігі және синхрон (хаб пен Groowin English ортақ).
  1) Хаб жабық: тек әкімші рұқсат берген Google аккаунттары кіреді (тізім UNEM жобасындағы hub_access кестесінде,
     тексеруді hub edge function жасайды). Рұқсат кэште сақталады: желі жоқта да ашылады, фонда қайта тексереді.
  2) Синхрон: ағылшын прогресі, Маэстро есте сақтағаны мен сөйлесулер мұрағаты hub_state-ке сақталады,
     сондықтан веб пен телефонда бірдей. Әр кілт ақылды біріктіріледі (жаңасы жеңеді).
  Ескерту: бет файлдары GitHub Pages-те тұр, яғни бұл есік деректер мен Маэстроны қорғайды, ал HTML/JS кодының өзі ашық.
*/
(function () {
  const HUB = 'https://okgphzubuldtdzsfqkap.supabase.co/functions/v1/hub';
  const AUTH = 'https://bllkkofusnxwuynuvvnn.supabase.co';
  const AKEY = 'sb_publishable_Snu16I4gPs3EFSrYfjUl0g_6pdvuIRi';
  const TOKEN_KEY = 'sb-bllkkofusnxwuynuvvnn-auth-token';
  const CACHE = 'groowin-gate';
  const META = 'groowin-sync';
  const KEYS = ['groowin-english', 'groowin-memory', 'groowin-maestro-archive'];
  const inHub = !/\/english\//.test(location.pathname);
  const root = document.documentElement;
  // Android-тан Google-ға кірген соң браузерде ашылатын аралық бет: есік керек емес
  if (/[?&]app-auth=1/.test(location.search)) return;

  const rd = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  const setRaw = Storage.prototype.setItem;
  const wr = (k, v) => { try { setRaw.call(localStorage, k, JSON.stringify(v)); } catch (e) {} };

  /* ---------- Өнімнен оралу (Groowin SDK) ---------- */
  // Өнім кіргізу үшін хабқа ?return=<өз адресі> деп жібереді. Google-дан оралғанда сұрау жоғалады, сондықтан сақтап қоямыз.
  const RET = 'groowin-return';
  const okReturn = (u) => { try { const x = new URL(u); return x.origin === 'https://groowin.github.io' && !/^\/Groowin-hub\/?(index\.html)?$/i.test(x.pathname) ? x.href : ''; } catch (e) { return ''; } };
  if (inHub) {
    const r = okReturn(new URLSearchParams(location.search).get('return') || '');
    if (r) wr(RET, { url: r, at: Date.now() });
  }
  const waiting = () => { const o = rd(RET, null); return !!(inHub && o && o.url && Date.now() - (o.at || 0) < 15 * 60e3 && okReturn(o.url)); };
  let leaving = false;   // өнімге қайтып барамыз: қатар жүрген екінші тексеріс аккаунттан шығарып жібермесін
  function goBack() {
    const ok = waiting(), o = rd(RET, null);
    try { localStorage.removeItem(RET); } catch (e) {}
    if (ok) { leaving = true; location.replace(o.url); }
    return ok;
  }

  /* ---------- Токен ---------- */
  let refreshing = null;
  let lastWhy = '';
  async function token(force) {
    // Хабта account.js-тің клиенті токенді өзі жаңартады
    if (force && inHub && window.groowinAccount) {
      try { const sb = await window.groowinAccount.client(); const { data } = await sb.auth.refreshSession(); if (data && data.session) return data.session.access_token; } catch (e) { /* төменде */ }
    }
    if (!force && inHub && window.groowinAccount && rd(TOKEN_KEY, null)) {
      try { const sb = await window.groowinAccount.client(); const { data } = await sb.auth.getSession(); return data.session ? data.session.access_token : null; } catch (e) { /* төменде */ }
    }
    const s = rd(TOKEN_KEY, null);
    if (!s || !s.access_token) return null;
    if (!force && (s.expires_at || 0) * 1000 > Date.now() + 60e3) return s.access_token;
    if (!s.refresh_token) return null;
    refreshing = refreshing || fetch(AUTH + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST', headers: { apikey: AKEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: s.refresh_token }),
    }).then((r) => (r.ok ? r.json() : null)).then((n) => {
      if (!n || !n.access_token) return null;
      wr(TOKEN_KEY, { ...s, ...n, expires_at: Math.floor(Date.now() / 1000) + (n.expires_in || 3600) });
      return n.access_token;
    }).catch(() => null).finally(() => { setTimeout(() => { refreshing = null; }, 0); });
    return refreshing;
  }

  async function call(op, body, retry) {
    const t = await token(retry);
    if (!t) return { signin: true };
    const r = await fetch(HUB, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-hub-token': t }, body: JSON.stringify({ op, ...(body || {}) }) });
    const d = await r.json().catch(() => ({}));
    // Ескі не жарамсыз токен: бір рет жаңартып, қайта сұраймыз
    if (r.status === 401 && !retry) return call(op, body, true);
    if (r.status === 401) { lastWhy = d.why || ''; return { signin: true }; }
    if (!r.ok) throw new Error(d.error || 'Қате ' + r.status);
    return d;
  }

  /* ---------- Есік ---------- */
  const cached = () => { const c = rd(CACHE, null); return c && c.ok && Date.now() - (c.at || 0) < 30 * 864e5 ? c : null; };
  let state = cached() ? 'ok' : 'check';
  if (state !== 'ok') root.classList.add('gate-lock');

  function onOk(d) {
    wr(CACHE, { ok: true, email: d.email, role: d.role, at: Date.now() });
    root.classList.remove('gate-lock');
    state = 'ok';
    const g = document.getElementById('gate');
    if (g) g.remove();
    document.dispatchEvent(new CustomEvent('groowin:gate', { detail: { role: d.role, email: d.email } }));
    pull();
    if (inHub) goBack();
  }
  function lock(kind, email) {
    try { localStorage.removeItem(CACHE); } catch (e) {}
    state = kind;
    if (!inHub) { location.replace('../'); return; }
    root.classList.add('gate-lock');
    paint(kind, email);
  }

  async function check() {
    if (leaving) return;
    if (!rd(TOKEN_KEY, null)) { lock('signin'); return; }
    if (state !== 'ok') paint('check');
    try {
      const d = await call('me');
      if (leaving) return;
      if (d.signin) { if (lastWhy) console.warn('gate', lastWhy); lock('signin'); }
      else if (d.allowed) onOk(d);
      // Аккаунты бар, бірақ хабтың өзіне рұқсаты жоқ: өнімге (PhysicsLab) сол аккаунтпен қайтады
      else if (inHub && goBack()) return;
      else { if (lastWhy) console.warn('gate', lastWhy); try { await window.groowinAccount.signOut(); } catch (e) {} lock('denied', d.email); }
    } catch (e) {
      // Желі жоқ: бұрын рұқсат болса ашық қалады, болмаса қайталау батырмасы
      if (state !== 'ok') paint('offline');
    }
  }

  const MARK = '<svg viewBox="0 0 512 512" aria-hidden="true"><path class="g-wash" d="M190 208c40-34 132-30 158 12s14 118-42 134-130-2-140-58 0-70 24-88z"/><path class="g-line" d="M318 214c-6-34-40-50-74-42-38 9-56 46-46 82 9 32 44 48 76 38 30-9 44-38 44-64v-30"/><path class="g-line" d="M318 196v128c0 52-34 82-82 82-30 0-54-12-68-30"/><path class="g-line" d="M256 168c-4-30 8-58 32-74"/><path class="g-leaf" d="M288 94c26-8 58 2 70 24-28 10-58 4-70-24z"/></svg>';
  const GOOGLE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3z" fill="#4285F4"/><path d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22z" fill="#34A853"/><path d="M6.4 14c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2V7.4H3.1a10 10 0 0 0 0 9.2z" fill="#FBBC05"/><path d="M12 5.9c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.4L6.4 10c.8-2.3 3-4.1 5.6-4.1z" fill="#EA4335"/></svg>';
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function paint(kind, email) {
    if (!inHub) return;
    const put = () => {
      let g = document.getElementById('gate');
      if (!g) { g = document.createElement('section'); g.id = 'gate'; g.className = 'gate'; g.setAttribute('aria-labelledby', 'gate-title'); document.body.prepend(g); }
      const google = `<button type="button" class="gate-btn" data-gate-google>${GOOGLE}<span>Google арқылы кіру</span></button>`;
      const body = {
        check: '<p class="gate-text">Тексеріп жатырмыз…</p>',
        signin: (waiting() ? '<p class="gate-text">Жобаны ашу үшін алдымен аккаунтыңа кір</p>' : '') + google,
        denied: `<p class="gate-deny" role="alert">Рұқсат жоқ</p>${google}`,
        offline: `<p class="gate-text">Интернет жоқ</p>
          <button type="button" class="gate-btn" data-gate-retry><span>Қайта тексеру</span></button>`,
      }[kind] || '';
      g.innerHTML = `<div class="gate-card"><span class="gate-mark">${MARK}</span><h1 id="gate-title">groowin</h1>${body}<p class="gate-msg" role="status"></p></div>`;
    };
    if (document.body) put(); else document.addEventListener('DOMContentLoaded', put, { once: true });
  }

  document.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-gate-google],[data-gate-retry],[data-gate-out]');
    if (!t) return;
    const msg = document.querySelector('.gate-msg');
    if (t.hasAttribute('data-gate-retry')) { check(); return; }
    try {
      if (t.hasAttribute('data-gate-out')) { await window.groowinAccount.signOut(); lock('signin'); return; }
      if (msg) msg.textContent = 'Google бетіне өтудеміз…';
      const how = await window.groowinAccount.google();
      if (how === 'browser' && msg) msg.textContent = 'Браузерде аккаунтыңды таңда. Кейін Groowin өзі ашылады.';
    } catch (err) { if (msg) msg.textContent = 'Болмады: ' + err.message; }
  });
  // Кірген/шыққан соң (account.js хабарлайды)
  document.addEventListener('groowin:user', (e) => { if (e.detail) check(); else if (state !== 'denied') lock('signin'); });

  /* ---------- Синхрон ---------- */
  const meta = () => rd(META, {});
  let pushTimer = null;
  const dirty = new Set();
  Storage.prototype.setItem = function (k, v) {
    setRaw.call(this, k, v);
    if (this === localStorage && KEYS.includes(k)) { dirty.add(k); clearTimeout(pushTimer); pushTimer = setTimeout(push, 2500); }
  };
  async function push() {
    if (state !== 'ok' || !dirty.size) return;
    const items = [...dirty].map((key) => ({ key, data: rd(key, null) })).filter((x) => x.data != null);
    dirty.clear();
    try { await call('push', { items }); const m = meta(); m.at = Date.now(); wr(META, m); } catch (e) { items.forEach((x) => dirty.add(x.key)); }
  }
  window.addEventListener('pagehide', push);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') push(); else if (state === 'ok') pull(); });

  // Біріктіру: екі құрылғыдағы прогресс жоғалмайды
  const MERGE = {
    'groowin-english'(a, b) {
      const out = { ...b, ...a, w: { ...(b.w || {}) }, g: { ...(b.g || {}) }, days: { ...(b.days || {}) } };
      Object.entries(a.w || {}).forEach(([id, c]) => { const o = out.w[id]; if (!o || (c.t || 0) > (o.t || 0) || (!c.t && !o.t && (c.due || 0) > (o.due || 0))) out.w[id] = c; });
      Object.entries(a.g || {}).forEach(([id, x]) => { const o = out.g[id] || {}; out.g[id] = { ...o, ...x, best: Math.max(x.best || 0, o.best || 0), done: !!(x.done || o.done) }; });
      Object.entries(a.days || {}).forEach(([d, n]) => { out.days[d] = Math.max(n || 0, out.days[d] || 0); });
      out.mine = { ...(b.mine || {}), ...(a.mine || {}) };
      return out;
    },
    'groowin-memory'(a, b) {
      // Бір дерек екі жақта болса, соңғы өзгерісі жеңеді (ұмытылғаны қайтып келмейді)
      const map = new Map();
      [...b, ...a].forEach((m) => { if (!m || !m.fact) return; const k = m.fact.toLowerCase(), o = map.get(k); if (!o || (m.at || 0) > (o.at || 0)) map.set(k, m); });
      const l = [...map.values()];
      return [...l.filter((m) => m.gone).slice(-40), ...l.filter((m) => !m.gone).slice(-60)];
    },
    'groowin-maestro-archive'(a, b) {
      const map = new Map();
      // Өшірілгені (gone) екінші құрылғыдан қайтып келмейді, қалғанында жаңасы жеңеді
      [...b, ...a].forEach((x) => { if (!x || !x.id) return; const o = map.get(x.id); if (!o || x.gone || (!o.gone && (x.at || 0) >= (o.at || 0))) map.set(x.id, x); });
      const l = [...map.values()].sort((x, y) => (y.at || 0) - (x.at || 0)), live = l.filter((x) => !x.gone).slice(0, 20);
      while (live.length > 1 && JSON.stringify(live).length > 380000) live.pop(); // сервер шегі: асса, бүкіл синхрон тоқтар еді
      return [...live, ...l.filter((x) => x.gone).slice(0, 40)];
    },
  };
  let pulling = false;
  async function pull() {
    if (pulling || state !== 'ok') return;
    pulling = true;
    try {
      const d = await call('pull');
      if (d.signin || !Array.isArray(d.items)) return;
      const changed = [];
      (d.items || []).forEach((it) => {
        if (!KEYS.includes(it.key) || it.data == null) return;
        const local = rd(it.key, null);
        const merged = local == null ? it.data : MERGE[it.key](local, it.data);
        const ms = JSON.stringify(merged);
        if (ms !== JSON.stringify(local)) { try { setRaw.call(localStorage, it.key, ms); } catch (e) {} changed.push(it.key); }
        if (ms !== JSON.stringify(it.data)) dirty.add(it.key);
      });
      // Бұлтта әлі жоқ кілттер: осы құрылғыдағысын жібереміз
      const have = new Set((d.items || []).map((x) => x.key));
      KEYS.forEach((k) => { if (!have.has(k) && rd(k, null) != null) dirty.add(k); });
      if (changed.length) document.dispatchEvent(new CustomEvent('groowin:synced', { detail: { keys: changed } }));
      if (dirty.size) push();
      document.dispatchEvent(new CustomEvent('groowin:pulled', { detail: { items: d.items || [] } }));
    } catch (e) { /* желі жоқ: келесі жолы */ } finally { pulling = false; }
  }

  /* ---------- Әкімші ---------- */
  window.groowinGate = {
    role: () => (cached() || {}).role || null,
    list: () => call('list'),
    grant: (email, role, note) => call('grant', { email, role, note }),
    revoke: (email) => call('revoke', { email }),
    token,
    sync: pull,
    push: (items) => call('push', { items }).then((d) => { if (!d.ok) throw new Error('push'); }),
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', check, { once: true }); else check();
})();
