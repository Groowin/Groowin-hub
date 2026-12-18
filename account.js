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
          auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
        });
        sb.auth.onAuthStateChange((_e, session) => setUser(session ? session.user : null));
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

  let merged = false;
  function setUser(u) {
    const was = user && user.id;
    user = u;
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

  $('acc-google').addEventListener('click', async () => {
    try {
      await load();
      say('Google бетіне өтудеміз…');
      const { error } = await sb.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } },
      });
      if (error) say('Google арқылы кіру сәтсіз: ' + error.message, 'err');
    } catch (e) { say('Желі жоқ. Қайта көр.', 'err'); }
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

  /* ---------- Іске қосу ---------- */

  // Сессия бар болса (не Google-дан қайтсақ), кітапхананы бірден жүктейміз
  let hasSession = false;
  try { hasSession = !!localStorage.getItem(TOKEN_KEY); } catch (e) {}
  const oauthReturn = /access_token=|[?&]code=/.test(location.hash + location.search);
  if (hasSession || oauthReturn) {
    load().then(() => sb.auth.getSession()).then(({ data }) => setUser(data.session ? data.session.user : null)).catch(() => {});
  }
})();
