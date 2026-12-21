/*
  Groowin SDK: экожүйенің кез келген өнімі бір жолмен хабқа қосылады.
    <script src="https://groowin.github.io/Groowin-hub/sdk.js"></script>
    const g = await Groowin.init('ubt');        // өнім id: кіші әріп, сан, сызықша
    if (!g.user) return Groowin.signIn();       // хабқа жібереді, кіргеннен кейін қайта оралады
    Groowin.store.set('best', 42);              // құрылғыда сақталады, бұлтқа өзі жіберіледі
    Groowin.progress.add(20);                   // экожүйенің ортақ XP-і мен streak-іне қосылады

  Қауіпсіздік: токенді тек хаб сервері тексереді. Мұндағы user (аты, суреті) тек көрсету үшін, оған сүйеніп
  рұқсат берме. Кіру жалпы localStorage арқылы бөлінеді, сондықтан өнім groowin.github.io доменінде тұруы керек.
*/
(function () {
  if (window.Groowin) return;
  const HUB_FN = 'https://okgphzubuldtdzsfqkap.supabase.co/functions/v1/hub';
  const HUB_PAGE = 'https://groowin.github.io/Groowin-hub/';
  const AUTH = 'https://bllkkofusnxwuynuvvnn.supabase.co';
  const AKEY = 'sb_publishable_Snu16I4gPs3EFSrYfjUl0g_6pdvuIRi';
  const TOKEN_KEY = 'sb-bllkkofusnxwuynuvvnn-auth-token';
  const ID = /^[a-z0-9-]{2,24}$/;

  const rd = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  const wr = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const emit = (name, detail) => document.dispatchEvent(new CustomEvent('groowin:' + name, { detail }));

  /* ---------- Токен ---------- */
  let refreshing = null;
  async function token(force) {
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
  // Тек көрсету үшін: JWT ішіндегі аты мен суреті. Рұқсат шешімі үшін ЕМЕС.
  function profile() {
    const s = rd(TOKEN_KEY, null);
    if (!s || !s.access_token) return null;
    try {
      const p = JSON.parse(decodeURIComponent(escape(atob(s.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))));
      const m = p.user_metadata || {};
      return { id: p.sub || '', email: p.email || '', name: m.full_name || m.name || (p.email || '').split('@')[0], avatar: m.avatar_url || m.picture || '' };
    } catch (e) { return null; }
  }

  async function call(op, body, retry) {
    const t = await token(retry);
    if (!t) return { signin: true };
    const r = await fetch(HUB_FN, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-hub-token': t }, body: JSON.stringify({ op, ...(body || {}) }) });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401 && !retry) return call(op, body, true);
    if (r.status === 401) return { signin: true };
    if (!r.ok) throw new Error(d.error || 'Қате ' + r.status);
    return d;
  }

  /* ---------- Күй ---------- */
  let product = '';
  let me = null;           // { allowed, role } немесе null
  let ready = null;
  const dirty = new Set();
  let pushTimer = null;
  const lk = (p, k) => 'groowin-app:' + p + ':' + k;   // localStorage кілті
  const ck = (p, k) => 'app:' + p + ':' + k;           // бұлттағы кілт (hub_state)

  // Мәнді уақыт белгісімен сақтаймыз: екі құрылғыда соңғы өзгерген жеңеді. progress бөлек біріктіріледі.
  function merge(key, a, b) {
    if (!a) return b; if (!b) return a;
    if (key === 'app:hub:progress') {
      const out = { days: { ...(b.v && b.v.days || {}) }, t: Math.max(a.t || 0, b.t || 0) };
      Object.entries((a.v && a.v.days) || {}).forEach(([d, prods]) => {
        out.days[d] = { ...(out.days[d] || {}) };
        Object.entries(prods).forEach(([p, n]) => { out.days[d][p] = Math.max(n || 0, out.days[d][p] || 0); });
      });
      return { v: { days: out.days }, t: out.t };
    }
    return (a.t || 0) >= (b.t || 0) ? a : b;
  }

  async function push() {
    if (!me || !me.allowed || !dirty.size) return;
    const items = [...dirty].map((c) => { const [, p, k] = c.match(/^app:([^:]+):(.+)$/); return { key: c, data: rd(lk(p, k), null) }; }).filter((x) => x.data != null);
    dirty.clear();
    try { await call('push', { items }); } catch (e) { items.forEach((x) => dirty.add(x.key)); }
  }
  async function pull() {
    if (!me || !me.allowed) return;
    try {
      const d = await call('pull', { app: product });
      const changed = [];
      (d.items || []).forEach((it) => {
        const m = String(it.key).match(/^app:([^:]+):(.+)$/);
        if (!m || it.data == null) return;
        const local = rd(lk(m[1], m[2]), null);
        const merged = merge(it.key, local, it.data);
        if (JSON.stringify(merged) !== JSON.stringify(local)) { wr(lk(m[1], m[2]), merged); changed.push(it.key); }
        if (JSON.stringify(merged) !== JSON.stringify(it.data)) dirty.add(it.key);
      });
      if (dirty.size) push();
      if (changed.length) emit('app-synced', { keys: changed });
    } catch (e) { /* желі жоқ: келесі жолы */ }
  }
  const queue = (c) => { dirty.add(c); clearTimeout(pushTimer); pushTimer = setTimeout(push, 2500); };

  /* ---------- Жария API ---------- */
  const store = {
    get(key, dflt) { const o = rd(lk(product, key), null); return o && 'v' in o ? o.v : dflt; },
    set(key, value) {
      if (!ID.test(product) || !/^[a-z0-9_.-]{1,40}$/.test(key)) throw new Error('Groowin.store: кілт қате');
      wr(lk(product, key), { v: value, t: Date.now() });
      queue(ck(product, key));
    },
  };
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const progress = {
    add(xp) {
      xp = Math.round(Number(xp));
      if (!ID.test(product) || !(xp > 0) || xp > 1000) return;
      const o = rd(lk('hub', 'progress'), { v: { days: {} }, t: 0 });
      const days = (o.v && o.v.days) || {};
      const d = today();
      days[d] = { ...(days[d] || {}), [product]: ((days[d] || {})[product] || 0) + xp };
      wr(lk('hub', 'progress'), { v: { days }, t: Date.now() });
      queue(ck('hub', 'progress'));
      emit('progress', progress.summary());
    },
    // Барлық өнімнің ортақ қорытындысы: жалпы XP, бүгінгі XP, қатарынан неше күн
    summary() {
      const days = ((rd(lk('hub', 'progress'), null) || {}).v || {}).days || {};
      const sum = (o) => Object.values(o || {}).reduce((a, n) => a + (n || 0), 0);
      let total = 0; Object.values(days).forEach((o) => { total += sum(o); });
      let streak = 0; const c = new Date();
      if (!sum(days[today()])) c.setDate(c.getDate() - 1);   // бүгін әлі ештеңе істемесе, кешегіден санаймыз
      for (;;) {
        const k = c.getFullYear() + '-' + String(c.getMonth() + 1).padStart(2, '0') + '-' + String(c.getDate()).padStart(2, '0');
        if (!sum(days[k])) break;
        streak++; c.setDate(c.getDate() - 1);
      }
      return { total, today: sum(days[today()]), streak };
    },
  };

  function signIn() { location.href = HUB_PAGE + '?return=' + encodeURIComponent(location.href); }

  window.Groowin = {
    version: 1,
    store, progress, signIn, token,
    get user() { return profile(); },
    get role() { return me && me.role || null; },
    async init(id) {
      if (!ID.test(String(id))) throw new Error('Groowin.init: өнім id қате (кіші әріп, сан, сызықша)');
      product = id;
      if (ready) return ready;
      ready = (async () => {
        const u = profile();
        if (!u) return { user: null, allowed: false };
        try { me = await call('me'); } catch (e) { me = null; }
        if (!me || me.signin) { me = null; return { user: null, allowed: false }; }
        if (me.allowed) pull();
        return { user: u, allowed: !!me.allowed, role: me.role || null };
      })();
      return ready;
    },
    sync: pull,
  };
  window.addEventListener('pagehide', push);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') push(); else pull(); });
})();
