(function () {
  const projects = window.GROOWIN_PROJECTS || [];
  const pages = window.GROOWIN_INDEX || [];
  const byId = (id) => projects.find((p) => p.id === id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (id) => document.getElementById(id);

  const inApp = /GroowinApp/.test(navigator.userAgent);
  const app = () => (inApp && window.GroowinApp) || null;
  if (inApp) document.documentElement.classList.add('in-app');

  const arrow = '<svg class="go" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18L18 6M9 5.5c3.5.3 6.6.2 9.5.5.3 3 .2 6 .5 9.5"/></svg>';

  /* ---------- Ашу және «Жалғастыру» ---------- */

  const RECENT_KEY = 'groowin-recent';
  const RECENT_MAX = 6;
  const live = new Set([...projects, ...pages].map((x) => x.url));

  function readRecent() {
    // Ескі зертхана беттері жойылған: тізімде жоқ физика сілтемесі «Жалғастыруда» қалмасын
    const alive = (r) => r && (r.project !== 'physics' || live.has(r.url));
    try { return (JSON.parse(localStorage.getItem(RECENT_KEY)) || []).filter(alive); } catch (e) { return []; }
  }
  function remember(item) {
    const list = readRecent().filter((r) => r.url !== item.url);
    list.unshift({ url: item.url, title: item.title, project: item.project, hint: item.hint || '', at: Date.now() });
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_MAX))); } catch (e) {}
    document.dispatchEvent(new CustomEvent('groowin:open', { detail: item }));
    document.dispatchEvent(new CustomEvent('groowin:change'));
  }

  // Аккаунт синхрондауы үшін
  window.groowinRecent = {
    read: readRecent,
    write(list) {
      try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_MAX))); } catch (e) {}
      renderRecent();
    },
  };

  /** Бір жерден ашу: тізімге жазады, қосымшада жобаның өз Android қосымшасын ашады */
  function open(item) {
    const p = byId(item.project);
    remember(item);
    const native = app();
    if (native && native.openApp && p && p.android && item.url === p.url) {
      native.openApp(p.android.package, p.android.apk || '', p.title, p.url);
      renderRecent();
      return;
    }
    location.href = item.url;
  }

  /** Сабақ режимі: зертхана үлкен экранда, жанында QR */
  function lessonUrl(item) {
    return 'lesson.html?' + new URLSearchParams({ u: item.url, t: item.title, p: item.project }).toString();
  }
  const lessonIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20l4-4 4 4"/></svg>';

  function projectItem(p) { return { url: p.url, title: p.title, project: p.id, hint: p.desc }; }

  // Маэстро сияқты басқа модульдер үшін
  window.groowinGo = { open, lessonUrl, projectItem, remember };

  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-open]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) {
      if (a) remember(JSON.parse(a.dataset.open));
      return;
    }
    e.preventDefault();
    open(JSON.parse(a.dataset.open));
  });

  /* ---------- Карточкалар ---------- */

  function tile(p) {
    const inner = `
      <span class="tile-art">${window.groowinArt(p.icon, p.title, p.color)}</span>
      <span class="tile-text">
        <span class="tile-title">${esc(p.title)}<span class="flags"></span></span>
        <span class="tile-desc">${esc(p.desc)}</span>
      </span>
      ${p.url || p.action ? arrow : '<span class="soon">Жақында</span>'}`;
    // Ішкі құрал (мысалы Маэстро): осы бетте ашылады
    if (p.action) return `<li><a class="tile" href="#${esc(p.action)}" data-id="${esc(p.id)}" aria-label="${esc(p.title)} ашу">${inner}</a></li>`;
    return p.url
      ? `<li><a class="tile" href="${esc(p.url)}" data-id="${esc(p.id)}" data-open="${esc(JSON.stringify(projectItem(p)))}" aria-label="${esc(p.title)} ашу">${inner}</a></li>`
      : `<li><div class="tile is-soon">${inner}</div></li>`;
  }

  function render(stage, el, emptyText) {
    const list = projects.filter((p) => (p.stage || 'beta') === stage);
    el.innerHTML = list.length ? list.map(tile).join('') : `<li class="empty">${emptyText}</li>`;
  }

  render('main', $('main-list'), 'Әзірге жоба жоқ.');
  // Сынақта жоба жоқ кезде Beta бөлімі көрінбейді, жаңасы қосылғанда өзі шығады
  if (projects.some((p) => (p.stage || 'beta') === 'beta')) render('beta', $('beta-list'), '');
  else document.querySelector('.shelf-beta').hidden = true;
  $('year').textContent = new Date().getFullYear();

  function renderRecent() {
    const list = readRecent().filter((r) => byId(r.project)).slice(0, 4);
    $('recent').hidden = !list.length;
    $('recent-list').innerHTML = list.map((r) => {
      const p = byId(r.project);
      const sub = r.url === p.url ? 'Жоба' : p.title;
      const lesson = r.url !== p.url ? `<a class="chip-lesson" href="${esc(lessonUrl(r))}" title="Сабақта көрсету" aria-label="${esc(r.title)}: сабақта көрсету">${lessonIcon}</a>` : '';
      return `<li class="chip-wrap"><a class="chip" href="${esc(r.url)}" data-open="${esc(JSON.stringify(r))}">
        <span class="chip-art">${window.groowinArt(p.icon, p.title, p.color)}</span>
        <span class="chip-text"><span class="chip-title">${esc(r.title)}</span><span class="chip-sub">${esc(sub)}</span></span>
      </a>${lesson}</li>`;
    }).join('');
    syncShortcuts();
  }
  $('recent-clear').addEventListener('click', () => {
    try { localStorage.removeItem(RECENT_KEY); } catch (e) {}
    renderRecent();
  });
  window.addEventListener('pageshow', renderRecent);
  renderRecent();

  /* ---------- Іздеу ---------- */

  // Қазақ әріптерін орыс пернетақтасымен де табу үшін
  const KZ = { 'ә': 'а', 'ғ': 'г', 'қ': 'к', 'ң': 'н', 'ө': 'о', 'ұ': 'у', 'ү': 'у', 'һ': 'х', 'і': 'и', 'ё': 'е' };
  const norm = (s) => String(s || '').toLowerCase().replace(/[әғқңөұүһіё]/g, (c) => KZ[c]).replace(/[–—\-.,]/g, ' ');

  const searchable = [
    ...projects.filter((p) => p.url).map((p) => ({ ...projectItem(p), kind: 'project' })),
    ...pages.filter((x) => byId(x.project)).map((x) => ({ ...x, kind: 'page' })),
  ].map((x) => ({ ...x, _t: norm(x.title), _h: norm([x.hint, x.keys, byId(x.project).title, byId(x.project).desc].join(' ')) }));

  function find(q) {
    const tokens = norm(q).split(/\s+/).filter(Boolean);
    if (!tokens.length) {
      const recent = readRecent().filter((r) => byId(r.project)).map((r) => ({ ...r, kind: 'recent' }));
      return [...recent, ...searchable.filter((x) => x.kind === 'project' && !recent.some((r) => r.url === x.url))];
    }
    return searchable
      .map((x) => {
        let score = 0;
        for (const t of tokens) {
          if (x._t.startsWith(t)) score += 4;
          else if (x._t.includes(' ' + t)) score += 3;
          else if (x._t.includes(t)) score += 2;
          else if ((' ' + x._h).includes(' ' + t)) score += 1.5;
          else if (x._h.includes(t)) score += 1;
          else return null;
        }
        // «виртуалды физика» деп іздесе, жобаның өзі ішкі беттерінен бұрын тұрсын
        if (x.kind === 'project') score += 4;
        return { x, score };
      })
      .filter(Boolean)
      .sort((a, b) => b.score - a.score)
      .map((r) => r.x)
      .slice(0, 40);
  }

  const finder = $('finder');
  const input = $('finder-input');
  const listEl = $('finder-list');
  let results = [];
  let active = 0;

  function mark(text, q) {
    const tokens = norm(q).split(/\s+/).filter(Boolean);
    if (!tokens.length) return esc(text);
    const n = norm(text);
    const hit = new Array(text.length).fill(false);
    for (const t of tokens) {
      let i = n.indexOf(t);
      while (i !== -1) { for (let k = i; k < i + t.length; k++) hit[k] = true; i = n.indexOf(t, i + t.length); }
    }
    let out = '';
    for (let i = 0; i < text.length; i++) {
      const c = esc(text[i]);
      out += hit[i] && !hit[i - 1] ? '<mark>' + c : c;
      if (hit[i] && !hit[i + 1]) out += '</mark>';
    }
    return out;
  }

  function draw() {
    const q = input.value;
    results = find(q);
    active = Math.min(active, Math.max(results.length - 1, 0));
    if (!results.length) {
      listEl.innerHTML = `<li class="finder-empty">«${esc(q)}» табылмады. Басқа сөзбен немесе қысқарақ жазып көр.</li>`;
      input.removeAttribute('aria-activedescendant');
      return;
    }
    let lastGroup = '';
    listEl.innerHTML = results.map((r, i) => {
      const p = byId(r.project);
      const group = r.kind === 'recent' ? 'Соңғы ашылғандар' : r.kind === 'project' ? 'Жобалар' : p.title;
      const head = group !== lastGroup ? `<li class="finder-group" role="presentation">${esc(group)}</li>` : '';
      lastGroup = group;
      const sub = r.kind === 'project' ? p.desc : r.hint || p.title;
      return `${head}<li class="finder-item" id="fi-${i}" role="option" aria-selected="${i === active}" data-i="${i}">
        <span class="finder-art">${window.groowinArt(p.icon, p.title, p.color)}</span>
        <span class="finder-text"><span class="finder-title">${mark(r.title, q)}</span><span class="finder-sub">${esc(sub)}</span></span>
        ${r.kind !== 'project' && r.url !== p.url ? `<button class="finder-lesson" type="button" data-lesson="${i}" title="Сабақта көрсету: үлкен экран және QR">${lessonIcon}<span>Сабақта</span></button>` : ''}
      </li>`;
    }).join('');
    input.setAttribute('aria-activedescendant', 'fi-' + active);
  }

  function setActive(i) {
    if (!results.length) return;
    active = (i + results.length) % results.length;
    listEl.querySelectorAll('.finder-item').forEach((el) => el.setAttribute('aria-selected', String(+el.dataset.i === active)));
    input.setAttribute('aria-activedescendant', 'fi-' + active);
    const el = $('fi-' + active);
    if (el) el.scrollIntoView({ block: 'nearest' });
  }

  function openFinder(q) {
    if (finder.open) { input.select(); return; }
    input.value = q || '';
    active = 0;
    draw();
    finder.showModal();
    input.focus();
  }
  function closeFinder() { if (finder.open) finder.close(); }

  function choose(i) {
    const r = results[i];
    if (!r) return;
    closeFinder();
    open({ url: r.url, title: r.title, project: r.project, hint: r.hint });
  }

  input.addEventListener('input', () => { active = 0; draw(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
    else if (e.key === 'Enter' && e.shiftKey) {
      e.preventDefault();
      const r = results[active];
      if (r && r.kind !== 'project' && r.url !== byId(r.project).url) { closeFinder(); remember(r); location.href = lessonUrl(r); }
    }
    else if (e.key === 'Enter') { e.preventDefault(); choose(active); }
  });
  listEl.addEventListener('click', (e) => {
    const lb = e.target.closest('[data-lesson]');
    if (lb) {
      const r = results[+lb.dataset.lesson];
      closeFinder();
      remember({ url: r.url, title: r.title, project: r.project, hint: r.hint });
      location.href = lessonUrl(r);
      return;
    }
    const li = e.target.closest('.finder-item');
    if (li) choose(+li.dataset.i);
  });
  listEl.addEventListener('mousemove', (e) => {
    const li = e.target.closest('.finder-item');
    if (li && +li.dataset.i !== active) setActive(+li.dataset.i);
  });
  finder.addEventListener('click', (e) => { if (e.target === finder) closeFinder(); });
  $('finder-close').addEventListener('click', closeFinder);
  $('find-open').addEventListener('click', () => openFinder());

  document.addEventListener('keydown', (e) => {
    const typing = /INPUT|TEXTAREA/.test(document.activeElement.tagName);
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openFinder(); }
    else if (e.key === '/' && !typing && !finder.open) { e.preventDefault(); openFinder(); }
  });
  if (/Mac|iPhone|iPad/.test(navigator.platform)) {
    document.querySelectorAll('kbd').forEach((k) => { k.textContent = k.textContent.replace('Ctrl', '⌘'); });
  }

  /* ---------- Тез жолдар: ?open=id, ?go=url, #search ---------- */

  const params = new URLSearchParams(location.search);
  if (params.has('open') || params.has('go')) {
    history.replaceState(null, '', location.pathname + location.hash);
    const p = byId(params.get('open'));
    const go = params.get('go');
    if (p && p.action) location.hash = p.action;
    else if (p && p.url) open(projectItem(p));
    else if (go) {
      const r = readRecent().find((x) => x.url === go);
      if (r) open(r);
    }
  }
  function hashSearch() {
    if (location.hash !== '#search') return;
    history.replaceState(null, '', location.pathname + location.search);
    openFinder();
  }
  window.addEventListener('hashchange', hashSearch);
  hashSearch();

  // Android: иконканы басып ұстағанда шығатын тез жолдар
  function syncShortcuts() {
    const native = app();
    if (!native || !native.setShortcuts) return;
    const base = location.origin + location.pathname;
    const list = [{ id: 'search', label: 'Іздеу', url: base + '#search' }];
    const last = readRecent().find((r) => byId(r.project) && r.url !== byId(r.project).url);
    if (last) list.push({ id: 'last', label: last.title, url: base + '?go=' + encodeURIComponent(last.url) });
    projects.filter((p) => p.stage === 'main' && p.url).slice(0, 4 - list.length)
      .forEach((p) => list.push({ id: 'p-' + p.id, label: p.title, url: base + '?open=' + encodeURIComponent(p.id) }));
    try { native.setShortcuts(JSON.stringify(list)); } catch (e) {}
  }

  /* ---------- Орнату, желі, кэш ---------- */

  if (!inApp && /Android/i.test(navigator.userAgent)) $('apk').hidden = false;

  const btn = $('install');
  let deferred = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    if (inApp) return;
    deferred = e;
    btn.hidden = false;
  });
  btn.addEventListener('click', async () => {
    if (!deferred) return;
    deferred.prompt();
    await deferred.userChoice;
    deferred = null;
    btn.hidden = true;
  });
  window.addEventListener('appinstalled', () => { btn.hidden = true; });

  const off = $('offline');
  const sync = () => { off.hidden = navigator.onLine; };
  window.addEventListener('online', sync);
  window.addEventListener('offline', sync);
  sync();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
})();
