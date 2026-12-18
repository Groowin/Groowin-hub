/*
  Тақырып: Ақ, Сүтті, Қара.
  Таңдау есте сақталады. Таңдалмаса, телефонның жарық/қараңғы режиміне қарай Сүтті не Қара.
  <head> ішінде ерте жүктеледі, бет жыпылықтамауы үшін.
*/
(function () {
  const KEY = 'groowin-theme';
  const THEMES = {
    white: { name: 'Ақ', bg: '#FFFFFF', dark: false },
    milk: { name: 'Сүтті', bg: '#F2EEE6', dark: false },
    black: { name: 'Қара', bg: '#111110', dark: true },
  };
  const dark = window.matchMedia('(prefers-color-scheme: dark)');

  function stored() {
    try { const t = localStorage.getItem(KEY); return THEMES[t] ? t : null; } catch (e) { return null; }
  }
  function current() { return stored() || (dark.matches ? 'black' : 'milk'); }

  function apply(t) {
    const root = document.documentElement;
    root.dataset.theme = t;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = THEMES[t].bg;
    const icon = document.querySelector('link[rel="icon"]');
    if (icon) icon.href = 'icons/icon-' + t + '.svg';
    // Android қосымшасының жоғарғы және төменгі жолағы
    try { window.GroowinApp && window.GroowinApp.setBars(THEMES[t].bg, !THEMES[t].dark); } catch (e) {}
    document.querySelectorAll('.themes button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.set === t)));
  }

  function set(t, silent) {
    if (!THEMES[t]) return;
    try { localStorage.setItem(KEY, t); } catch (e) {}
    apply(t);
    if (!silent) document.dispatchEvent(new CustomEvent('groowin:change'));
  }

  function mountPicker(el) {
    el.setAttribute('role', 'radiogroup');
    el.setAttribute('aria-label', 'Тақырып');
    el.innerHTML = Object.keys(THEMES).map((k) =>
      `<button type="button" role="radio" data-set="${k}" title="${THEMES[k].name}"><span class="dot" aria-hidden="true"></span><span class="sr">${THEMES[k].name}</span></button>`
    ).join('');
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-set]');
      if (b) set(b.dataset.set);
    });
    // Көрсеткі пернелерімен ауыстыру
    el.addEventListener('keydown', (e) => {
      if (!/Arrow(Left|Right|Up|Down)/.test(e.key)) return;
      e.preventDefault();
      const keys = Object.keys(THEMES);
      const i = keys.indexOf(current()) + (/Right|Down/.test(e.key) ? 1 : -1);
      const next = keys[(i + keys.length) % keys.length];
      set(next);
      el.querySelector(`[data-set="${next}"]`).focus();
    });
  }

  apply(current());
  dark.addEventListener('change', () => { if (!stored()) apply(current()); });
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.themes').forEach(mountPicker);
    apply(current());
  });

  window.groowinTheme = { set, current, stored };
})();
