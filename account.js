/*
  Groowin аккаунты.
  Платформамен бір Supabase жобасы: бір аккаунт, бір доменде сессия ортақ
  (платформада кірген адам хабта да кірген болып көрінеді).

  Синхрондалатын деректер аккаунттың user_metadata.groowin_hub ішінде сақталады:
  «Жалғастыру» тізімі, тақырып және жобаларды соңғы ашқан уақыт. Бөлек кесте керек емес.

  Supabase кітапханасы (vendor/supabase.js) тек керек кезде жүктеледі.
*/
(function () {
  const SUPABASE_URL = 'https://bllkkofusnxwuynuvvnn.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_Snu16I4gPs3EFSrYfjUl0g_6pdvuIRi';
  const TOKEN_KEY = 'sb-bllkkofusnxwuynuvvnn-auth-token';

  const $ = (id) => document.getElementById(id);
  const dlg = $('account');
  const native = /GroowinApp/.test(navigator.userAgent) && window.GroowinApp && window.GroowinApp.openAuth ? window.GroowinApp : null;

  // Android қосымшасынан Google-ға кірген адам браузерде осында қайтады:
  // кіру деректерін Groowin қосымшасына береміз
  if (/[?&]app-auth=1/.test(location.search) && /access_token=/.test(location.hash)) {
    const hash = location.hash;
    history.replaceState(null, '', location.pathname);
    document.querySelector('.intro h1').textContent = 'Кірдің';
    document.querySelector('.intro p').innerHTML = 'Groowin қосымшасы өзі ашылуы керек. Ашылмаса, <a href="groowin://auth' + hash.replace(/"/g, '') + '">осы жерді бас</a>.';
    location.href = 'groowin://auth' + hash;
    return;
  }
  let sb = null;
  let user = null;
  let mode = 'in'; // 'in' — кіру, 'up' — тіркелу
  let pushTimer = null;

  /* ---------- Кітапхананы жүктеу ---------- */

  function load() {
    if (sb) return Promise.resolve(sb);
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'vendor/supabase.js';
      s.onload = () => {
        sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
          auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' },
        });
        sb.auth.onAuthStateChange((_e, session) => {
          // Google рұқсат берген соң: Calendar/Drive токенін сақтаймыз (google.js)
          if (session && session.provider_token && window.groowinGoogle) window.groowinGoogle.save(session.provider_token, 3600);
          setUser(session ? session.user : null);
        });
        resolve(sb);
      };
      s.onerror = () => reject(new Error('Кітапхана жүктелмеді'));
      document.head.appendChild(s);
    });
  }

  /* ---------- Синхрондау ---------- */

  function localData() {
    return {
      recent: window.groowinRecent ? window.groowinRecent.read() : [],
      theme: window.groowinTheme ? window.groowinTheme.stored() : null,
      seen: window.groowinSeen ? window.groowinSeen.read() : {},
      plan: window.groowinPlan ? window.groowinPlan.raw() : [],
      projects: window.groowinPlan ? window.groowinPlan.rawProjects() : [],
      at: Date.now(),
    };
  }

  function merge(remote) {
    if (!remote) return;
    // «Жалғастыру»: екі тізімді біріктіріп, ең соңғылары алдымен
    if (window.groowinRecent && Array.isArray(remote.recent)) {
      const map = new Map();
      [...remote.recent, ...window.groowinRecent.read()].forEach((r) => {
        const prev = map.get(r.url);
        if (!prev || (r.at || 0) > (prev.at || 0)) map.set(r.url, r);
      });
      window.groowinRecent.write([...map.values()].sort((a, b) => (b.at || 0) - (a.at || 0)));
    }
    // Тақырып: осы құрылғыда таңдалмаса, аккаунттағысы
    if (remote.theme && window.groowinTheme && !window.groowinTheme.stored()) window.groowinTheme.set(remote.theme, true);
    // Соңғы ашқан уақыт: әр жоба бойынша кешірегі
    if (window.groowinSeen && remote.seen) {
      const local = window.groowinSeen.read();
      const out = { ...remote.seen };
      Object.keys(local).forEach((k) => { out[k] = Math.max(local[k] || 0, out[k] || 0); });
      window.groowinSeen.write(out);
    }
    // Жобаларым мен қадамдар: әр жазбаның соңғы өзгергені
    const P = window.groowinPlan;
    const latest = (a, b) => {
      const map = new Map();
      [...(a || []), ...(b || [])].forEach((t) => {
        if (!t || !t.id) return;
        const prev = map.get(t.id);
        if (!prev || (t.at || 0) > (prev.at || 0)) map.set(t.id, t);
      });
      return [...map.values()];
    };
    if (P && Array.isArray(remote.projects)) P.writeProjects(latest(remote.projects, P.rawProjects()).sort((a, b) => a.at - b.at));
    if (P && Array.isArray(remote.plan)) P.write(latest(remote.plan, P.raw()).sort((a, b) => a.at - b.at));
  }

  async function push() {
    if (!sb || !user) return;
    const { error } = await sb.auth.updateUser({ data: { groowin_hub: localData() } });
    $('acc-sync').textContent = error ? 'Синхрондау сәтсіз: ' + error.message : 'Синхрондалды: ' + new Date().toLocaleTimeString('kk-KZ', { hour: '2-digit', minute: '2-digit' });
  }
  function schedulePush() {
    if (!user) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(push, 1500);
  }
  document.addEventListener('groowin:change', schedulePush);

  /* ---------- Күй ---------- */

  function initials(u) {
    const name = (u.user_metadata && (u.user_metadata.full_name || u.user_metadata.name)) || u.email || '?';
    return name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  }

  // Маэстро контекстіне: кім кірген
  window.groowinUser = () => (user ? ((user.user_metadata && (user.user_metadata.full_name || user.user_metadata.name)) || user.email.split('@')[0]) : null);

  let merged = false;
  function setUser(u) {
    const was = user && user.id;
    user = u;
    if ((u && u.id) !== was) document.dispatchEvent(new CustomEvent('groowin:user', { detail: u }));
    const btn = $('account-open');
    const av = btn.querySelector('.avatar');
    btn.classList.toggle('signed', !!u);
    av.hidden = !u;
    $('account-out').hidden = !!u;
    $('account-in').hidden = !u;
    if (!u) { merged = false; btn.setAttribute('aria-label', 'Аккаунт: кіру'); return; }

    const name = (u.user_metadata && (u.user_metadata.full_name || u.user_metadata.name)) || u.email.split('@')[0];
    av.textContent = initials(u);
    $('acc-avatar').textContent = initials(u);
    $('acc-name').textContent = name;
    $('acc-mail').textContent = u.email || '';
    btn.setAttribute('aria-label', 'Аккаунт: ' + name);

    if (!merged || was !== u.id) {
      merged = true;
      merge(u.user_metadata && u.user_metadata.groowin_hub);
      schedulePush();
    }
  }

  /* ---------- Терезе ---------- */

  function say(text, kind) {
    const m = $('acc-msg');
    m.textContent = text || '';
    m.className = 'acc-msg' + (kind ? ' is-' + kind : '');
  }

  function setMode(m) {
    mode = m;
    $('acc-submit').textContent = m === 'in' ? 'Кіру' : 'Тіркелу';
    $('acc-switch-text').textContent = m === 'in' ? 'Аккаунтың жоқ па?' : 'Аккаунтың бар ма?';
    $('acc-switch').textContent = m === 'in' ? 'Тіркелу' : 'Кіру';
    $('acc-pass').autocomplete = m === 'in' ? 'current-password' : 'new-password';
    say('');
  }

  $('account-open').addEventListener('click', async () => {
    say('');
    dlg.showModal();
    try { await load(); } catch (e) { say('Желі жоқ. Интернетті тексеріп, қайта аш.', 'err'); }
  });
  $('account-close').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  $('acc-switch').addEventListener('click', () => setMode(mode === 'in' ? 'up' : 'in'));

  // Google арқылы кіру (профиль терезесі мен есік экраны ортақ)
  async function google() {
    await load();
    const base = location.origin + location.pathname;
    if (native) {
      // Қосымшада: Google браузерде ашылады, кіргеннен кейін Groowin-ге қайтады
      const { data, error } = await sb.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: base + '?app-auth=1', skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
      });
      if (error) throw error;
      native.openAuth(data.url);
      return 'browser';
    }
    const { error } = await sb.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: base, queryParams: { prompt: 'select_account' } },
    });
    if (error) throw error;
    return 'redirect';
  }
  $('acc-google').addEventListener('click', async () => {
    try {
      say('Google бетіне өтудеміз…');
      const how = await google();
      if (how === 'browser') say('Браузерде Google аккаунтыңды таңда. Кейін Groowin өзі ашылады.');
    } catch (e) { say('Google арқылы кіру сәтсіз: ' + (e.message || 'желі жоқ'), 'err'); }
  });

  $('acc-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('acc-email').value.trim();
    const password = $('acc-pass').value;
    if (!/^\S+@\S+\.\S+$/.test(email)) { say('Поштаны толық жаз, мысалы: aty@mail.kz', 'err'); return; }
    if (password.length < 6) { say('Құпиясөз кемінде 6 таңба болсын.', 'err'); return; }
    const submit = $('acc-submit');
    submit.disabled = true;
    try {
      await load();
      if (mode === 'in') {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) say(/invalid/i.test(error.message) ? 'Пошта не құпиясөз қате.' : 'Кіру сәтсіз: ' + error.message, 'err');
        else { say('Кірдің.', 'ok'); setTimeout(() => dlg.close(), 700); }
      } else {
        const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
        if (error) say('Тіркелу сәтсіз: ' + error.message, 'err');
        else if (!data.session) say('Поштаңа хат жібердік. Ондағы сілтемені бассаң, тіркелу аяқталады.', 'ok');
        else { say('Тіркелдің.', 'ok'); setTimeout(() => dlg.close(), 700); }
      }
    } catch (err) {
      say('Желі жоқ. Қайта көр.', 'err');
    } finally {
      submit.disabled = false;
    }
  });

  $('acc-out').addEventListener('click', async () => {
    await push();
    await sb.auth.signOut();
    say('Шықтың. Деректер осы құрылғыда қалады.', 'ok');
  });

  /* ---------- Google қосылымы (Calendar, Drive) ---------- */
  // Google рұқсат сұрайды. Қайтқанда provider_token келеді, оны google.js сақтайды.
  async function connectGoogle(scopes) {
    await load();
    const base = location.origin + location.pathname;
    try { localStorage.setItem('groowin-google-return', String(Date.now())); } catch (e) {}
    const opts = { scopes, queryParams: { prompt: 'consent', include_granted_scopes: 'true', access_type: 'online' } };
    if (native) {
      const { data, error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { ...opts, redirectTo: base + '?app-auth=1', skipBrowserRedirect: true } });
      if (error) throw error;
      native.openAuth(data.url);
      return 'browser';
    }
    const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { ...opts, redirectTo: base } });
    if (error) throw error;
    return 'redirect';
  }
  // Маэстро платформа деректерін (кітапхана, ҚМЖ, жоспарлағыш) осы клиент арқылы оқиды: RLS тек өз деректерін береді
  window.groowinAccount = {
    connectGoogle,
    google,
    async signOut() { await load(); try { await push(); } catch (e) {} await sb.auth.signOut(); },
    user: () => user,
    async client() { await load(); return sb; },
  };

  /* ---------- Іске қосу ---------- */

  // Қосымшаға Google-дан қайтқанда бет қайта жүктелмейді, тек # өзгереді
  async function takeHashSession() {
    if (!/access_token=/.test(location.hash)) return;
    const h = new URLSearchParams(location.hash.slice(1));
    history.replaceState(null, '', location.pathname + location.search);
    try {
      await load();
      if (h.get('provider_token') && window.groowinGoogle) window.groowinGoogle.save(h.get('provider_token'), 3600);
      const { error } = await sb.auth.setSession({ access_token: h.get('access_token'), refresh_token: h.get('refresh_token') });
      if (error) throw error;
      if (dlg.open) dlg.close();
    } catch (e) {
      dlg.showModal();
      say('Кіру аяқталмады. Қайта көр.', 'err');
    }
  }
  window.addEventListener('hashchange', takeHashSession);

  // Сессия бар болса (не Google-дан қайтсақ), кітапхананы бірден жүктейміз
  let hasSession = false;
  try { hasSession = !!localStorage.getItem(TOKEN_KEY); } catch (e) {}
  const oauthReturn = /access_token=|[?&]code=/.test(location.hash + location.search);
  if (hasSession || oauthReturn) {
    load().then(() => sb.auth.getSession()).then(({ data }) => setUser(data.session ? data.session.user : null)).catch(() => {});
  }
})();

/* ---------- Әкімші: кіру рұқсаттарын басқару (gate.js арқылы hub функциясы) ---------- */
(function () {
  const $ = (id) => document.getElementById(id);
  const sec = $('adm-sec');
  if (!sec || !window.groowinGate) return;
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ago = (t) => {
    if (!t) return 'әлі кірмеген';
    const m = Math.round((Date.now() - new Date(t)) / 60000);
    return m < 2 ? 'қазір желіде' : m < 60 ? m + ' мин бұрын' : m < 1440 ? Math.round(m / 60) + ' сағ бұрын' : Math.round(m / 1440) + ' күн бұрын';
  };
  const note = (t, kind) => { const m = $('acc-msg'); m.textContent = t; m.className = 'acc-msg' + (kind ? ' is-' + kind : ''); };

  async function render() {
    const show = window.groowinGate.role() === 'admin';
    sec.hidden = !show;
    if (!show) return;
    const ul = $('adm-list');
    try {
      const d = await window.groowinGate.list();
      const me = (JSON.parse(localStorage.getItem('groowin-gate') || '{}').email || '');
      ul.innerHTML = (d.list || []).map((x) => `<li>
        <span class="adm-who"><b>${esc(x.note || x.email.split('@')[0])}</b><small>${esc(x.email)}</small></span>
        <span class="adm-meta">${x.role === 'admin' ? '<span class="adm-badge">Әкімші</span>' : ''}<small>${ago(x.last_seen)}</small></span>
        ${x.email === me ? '' : `<button type="button" class="adm-x" data-adm-x="${esc(x.email)}" aria-label="${esc(x.email)} рұқсатын алу">Алу</button>`}
      </li>`).join('');
    } catch (e) { ul.innerHTML = `<li class="adm-err">Тізім ашылмады: ${esc(e.message)}</li>`; }
  }

  $('adm-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('adm-email').value.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { note('Поштаны толық жаз, мысалы: aty@gmail.com', 'err'); $('adm-email').focus(); return; }
    try {
      await window.groowinGate.grant(email, $('adm-admin').checked ? 'admin' : 'user', $('adm-note').value.trim());
      $('adm-email').value = ''; $('adm-note').value = ''; $('adm-admin').checked = false;
      note(email + ' енді кіре алады.', 'ok');
      render();
    } catch (err) { note('Рұқсат берілмеді: ' + err.message, 'err'); }
  });
  $('adm-list').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-adm-x]');
    if (!b) return;
    const email = b.dataset.admX;
    if (!confirm(email + ' хабқа енді кіре алмайды. Рұқсатын аласың ба?')) return;
    try { await window.groowinGate.revoke(email); note(email + ' рұқсаты алынды.', 'ok'); render(); } catch (err) { note('Болмады: ' + err.message, 'err'); }
  });
  document.addEventListener('groowin:gate', render);
  $('account-open').addEventListener('click', render);
})();
