/*
  Жаңалықтар және жаңартулар.

  1. Жаңалықтар: projects.js → source { repo, path } бойынша GitHub-тағы соңғы өзгерістерді алады.
     Адам жобаны соңғы ашқаннан кейін өзгеріс болса, карточкада «Жаңа» белгісі шығады.
  2. Жаңартулар (тек Groowin Android қосымшасында): android.release репосындағы соңғы APK
     нөмірін телефондағы нұсқамен салыстырады. Жаңасы болса, «Жаңарту бар» деп көрсетеді.
*/
(function () {
  const projects = window.GROOWIN_PROJECTS || [];
  const byId = (id) => projects.find((p) => p.id === id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (id) => document.getElementById(id);
  const store = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  };

  const API = 'https://api.github.com/repos/';
  const NEWS_KEY = 'groowin-news';
  const SEEN_KEY = 'groowin-seen';
  const READ_KEY = 'groowin-news-read';
  const TTL = 30 * 60 * 1000;
  const WEEK = 7 * 24 * 60 * 60 * 1000;

  /* ---------- Көрген уақыт ---------- */

  // Бірінші кіргенде соңғы бір аптадағы өзгерістер «Жаңа» болып көрінеді
  if (!localStorage.getItem(SEEN_KEY)) store.set(SEEN_KEY, { _start: Date.now() - WEEK });
  const seenAt = (id) => { const s = store.get(SEEN_KEY, {}); return s[id] || s._start || 0; };
  function markSeen(id) {
    const s = store.get(SEEN_KEY, {});
    s[id] = Date.now();
    store.set(SEEN_KEY, s);
    paint();
  }
  document.addEventListener('groowin:open', (e) => { if (e.detail && e.detail.project) markSeen(e.detail.project); });

  /* ---------- GitHub-тан жаңалықтар ---------- */

  function clean(msg) {
    let t = String(msg || '').split('\n')[0].trim();
    if (/^Merge (pull request|branch)/i.test(t)) return '';
    t = t.replace(/\s*\(#\d+\)\s*$/, '').replace(/^\w+(\([^)]*\))?!?:\s+/, (m) => (/^(feat|fix|chore|docs|style|refactor|perf|test|build|ci)\b/i.test(m) ? '' : m));
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  async function fetchNews() {
    const cached = store.get(NEWS_KEY, null);
    if (cached && Date.now() - cached.at < TTL) return cached.items;
    const items = {};
    await Promise.all(projects.filter((p) => p.source && p.url).map(async (p) => {
      try {
        const r = await fetch(`${API}${p.source.repo}/commits?path=${encodeURIComponent(p.source.path)}&per_page=8`, { headers: { Accept: 'application/vnd.github+json' } });
        if (!r.ok) throw new Error(r.status);
        const list = await r.json();
        items[p.id] = list
          .map((c) => ({ date: Date.parse(c.commit.committer.date || c.commit.author.date), text: clean(c.commit.message) }))
          .filter((x) => x.text && x.date)
          .slice(0, 5);
      } catch (e) {
        if (cached && cached.items[p.id]) items[p.id] = cached.items[p.id];
      }
    }));
    store.set(NEWS_KEY, { at: Date.now(), items });
    return items;
  }

  let news = store.get(NEWS_KEY, { items: {} }).items || {};
  const latest = (id) => (news[id] && news[id][0] && news[id][0].date) || 0;
  const isNew = (id) => latest(id) > seenAt(id);

  /* ---------- Жаңартулар (Android қосымшасында) ---------- */

  const native = /GroowinApp/.test(navigator.userAgent) && window.GroowinApp && window.GroowinApp.versionCode ? window.GroowinApp : null;
  const updates = {}; // id → { apk, title }

  async function latestBuild(repo) {
    const r = await fetch(`${API}${repo}/releases/tags/latest`, { headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) return 0;
    const j = await r.json();
    const m = /build\s+(\d+)/i.exec(j.body || '');
    return m ? +m[1] : 0;
  }

  async function checkUpdates() {
    if (!native) return;
    const targets = projects.filter((p) => p.android && p.android.release).map((p) => ({ id: p.id, title: p.title, ...p.android }));
    if (window.GROOWIN_HUB_APP) targets.push({ id: '_hub', title: 'Groowin', ...window.GROOWIN_HUB_APP });
    // Фондағы тексеру мен хабарлама үшін тізімді қосымшаға береміз
    try { native.setWatch && native.setWatch(JSON.stringify(targets.map((t) => ({ id: t.id, title: t.title, package: t.package, release: t.release })))); } catch (e) {}
    await Promise.all(targets.map(async (t) => {
      try {
        const have = +native.versionCode(t.package);
        if (have <= 0) return; // орнатылмаған
        const build = await latestBuild(t.release);
        if (build > have) updates[t.id] = { apk: t.apk, title: t.title };
      } catch (e) {}
    }));
    paint();
  }

  function install(id) {
    const u = updates[id];
    if (!u || !native) return;
    if (native.installUpdate) native.installUpdate(id, u.apk);
    else if (native.openExternal) native.openExternal(u.apk);
  }

  // Жүктеу барысы (Android қосымшасы шақырады): dl — жүктелуде, ready — орнату терезесі, err — қате
  const progress = {};
  window.__upd = function (id, state, pct) {
    progress[id] = { state, pct };
    const btn = document.querySelector(`[data-update="${CSS.escape(id)}"]`);
    const text = state === 'dl' ? `Жүктелуде… ${pct}%` : state === 'ready' ? 'Орнату терезесі ашылды' : 'Жүктелмеді. Қайта бас';
    if (btn) { btn.textContent = text; btn.disabled = state === 'dl'; }
    else showToast(text);
  };

  let toastTimer = null;
  function showToast(text) {
    let t = $('toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = text;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 4000);
  }

  /* ---------- Көрсету ---------- */

  const months = ['қаңтар', 'ақпан', 'наурыз', 'сәуір', 'мамыр', 'маусым', 'шілде', 'тамыз', 'қыркүйек', 'қазан', 'қараша', 'желтоқсан'];
  function when(ts) {
    const d = new Date(ts);
    const days = Math.floor((Date.now() - ts) / 864e5);
    if (days < 1 && new Date().getDate() === d.getDate()) return 'Бүгін';
    if (days < 2) return 'Кеше';
    return `${d.getDate()} ${months[d.getMonth()]}`;
  }

  function paint() {
    document.querySelectorAll('a.tile[data-id]').forEach((a) => {
      const id = a.dataset.id;
      const flags = a.querySelector('.flags');
      if (!flags) return;
      let html = '';
      if (updates[id]) html += '<span class="flag flag-update">Жаңарту бар</span>';
      else if (isNew(id)) html += '<span class="flag">Жаңа</span>';
      flags.innerHTML = html;
    });

    // Хабтың өз жаңартуы және жобалар жаңартулары — жоғарыда жолақ
    const bar = $('update-bar');
    const ids = Object.keys(updates);
    if (bar) {
      bar.hidden = !ids.length;
      if (ids.length) {
        const names = ids.map((id) => updates[id].title).join(', ');
        bar.innerHTML = `<span>${esc(names)}: жаңа нұсқа шықты.</span>` +
          ids.map((id) => `<button type="button" data-update="${esc(id)}">${ids.length > 1 ? esc(updates[id].title) + ' жаңарту' : 'Жаңарту'}</button>`).join('');
      }
    }

    // Жаңалықтар батырмасындағы нүкте
    const read = store.get(READ_KEY, 0);
    const unread = projects.some((p) => latest(p.id) > Math.max(read, seenAt(p.id)));
    const dot = document.querySelector('#news-open .dot-new');
    const box = window.groowinInbox;
    if (dot) dot.hidden = !unread && !(box && box.unread());
    const btn = $('news-open');
    if (btn) btn.hidden = !(box && box.can()) && !Object.values(news).some((l) => l && l.length);
  }

  // Жоба астына жоба; әрқайсысында тек соңғы өзгеріс (тарих емес)
  function renderNews() {
    const list = projects
      .filter((p) => p.url && p.source)
      .sort((a, b) => latest(b.id) - latest(a.id));
    $('news-list').innerHTML = list.map((p) => {
      const last = news[p.id] && news[p.id][0];
      return `
      <li class="news-project">
        <div class="news-head">
          <span class="news-art">${window.groowinArt(p.icon, p.title, p.color)}</span>
          <span class="news-name">${esc(p.title)}</span>
          ${isNew(p.id) ? '<span class="flag">Жаңа</span>' : ''}
        </div>
        ${last
          ? `<div class="news-last"><span>${esc(last.text)}</span><time datetime="${new Date(last.date).toISOString()}">${when(last.date)}</time></div>`
          : '<div class="news-last news-quiet">Әзірге өзгеріс жоқ.</div>'}
      </li>`;
    }).join('');
  }

  /** Қоңырауды ашу. target: хабарландырудан келген жазба (inbox.js) */
  function openBell(target) {
    const box = window.groowinInbox;
    renderNews();
    if (!$('news').open) $('news').showModal();
    if (box) { box.render(target); box.seen(); }
    store.set(READ_KEY, Date.now());
    paint();
  }
  window.groowinBell = { open: openBell, paint };
  window.groowinToast = showToast;

  document.addEventListener('click', (e) => {
    const up = e.target.closest('[data-update]');
    if (up) { install(up.dataset.update); return; }
    if (e.target.closest('#news-open')) { openBell(); return; }
    if (e.target.closest('#news-close') || e.target === $('news')) $('news').close();
  });

  paint();
  if (window.groowinInbox) window.groowinInbox.hash();
  fetchNews().then((n) => { news = n; paint(); }).catch(() => {});
  checkUpdates();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkUpdates(); });

  window.groowinSeen = {
    read: () => store.get(SEEN_KEY, {}),
    write(v) { store.set(SEEN_KEY, v); paint(); },
  };
})();
