(function () {
  const projects = window.GROOWIN_PROJECTS || [];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const arrow = '<svg class="go" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18L18 6M9 5.5c3.5.3 6.6.2 9.5.5.3 3 .2 6 .5 9.5"/></svg>';

  function tile(p) {
    const art = window.groowinArt(p.icon, p.title);
    const inner = `
      <span class="tile-art">${art}</span>
      <span class="tile-text">
        <span class="tile-title">${esc(p.title)}</span>
        <span class="tile-desc">${esc(p.desc)}</span>
      </span>
      ${p.url ? arrow : '<span class="soon">Жақында</span>'}`;
    return p.url
      ? `<li><a class="tile" href="${esc(p.url)}" data-id="${esc(p.id)}" aria-label="${esc(p.title)} ашу">${inner}</a></li>`
      : `<li><div class="tile is-soon">${inner}</div></li>`;
  }

  function render(stage, el, emptyText) {
    const list = projects.filter((p) => (p.stage || 'beta') === stage);
    el.innerHTML = list.length ? list.map(tile).join('') : `<li class="empty">${emptyText}</li>`;
  }

  render('main', document.getElementById('main-list'), 'Әзірге жоба жоқ.');
  render('beta', document.getElementById('beta-list'), 'Қазір сынақта жоба жоқ. Жаңалары осында пайда болады.');
  document.getElementById('year').textContent = new Date().getFullYear();

  // Android қосымшасының ішінде ашылды ма
  const inApp = /GroowinApp/.test(navigator.userAgent);
  if (inApp) document.documentElement.classList.add('in-app');
  if (!inApp && /Android/i.test(navigator.userAgent)) document.getElementById('apk').hidden = false;

  // Groowin қосымшасында: жобаның өз Android қосымшасы болса, соны ашамыз
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a.tile[data-id]');
    if (!a || !inApp || !window.GroowinApp || !window.GroowinApp.openApp) return;
    const p = projects.find((x) => x.id === a.dataset.id);
    if (!p || !p.android) return;
    e.preventDefault();
    window.GroowinApp.openApp(p.android.package, p.android.apk || '', p.title, p.url);
  });

  // Android-қа орнату (PWA)
  const btn = document.getElementById('install');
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

  // Желі күйі
  const off = document.getElementById('offline');
  const sync = () => { off.hidden = navigator.onLine; };
  window.addEventListener('online', sync);
  window.addEventListener('offline', sync);
  sync();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
})();
