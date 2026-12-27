/*
  Тақырып: Ақ, Сүтті, Қара. Бөлек қосқыш: қысқы режим (суық реңк, қар). Ол үшеуінің кез келгенімен жүреді.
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
  const WKEY = 'groowin-winter', COLD = { white: '#F4F8FC', milk: '#E3ECF4', black: '#0F1722' };
  const dark = window.matchMedia('(prefers-color-scheme: dark)');

  function stored() {
    try { const t = localStorage.getItem(KEY); return THEMES[t] ? t : null; } catch (e) { return null; }
  }
  function current() { return stored() || (dark.matches ? 'black' : 'milk'); }

  function winter() { try { return localStorage.getItem(WKEY) === '1'; } catch (e) { return false; } }

  function apply(t) {
    const root = document.documentElement, cold = winter(), bg = cold ? COLD[t] : THEMES[t].bg;
    root.dataset.theme = t;
    root.toggleAttribute('data-winter', cold);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = bg;
    const icon = document.querySelector('link[rel="icon"]');
    if (icon) icon.href = 'icons/icon-' + t + '.svg';
    // Android қосымшасының жоғарғы және төменгі жолағы
    try { window.GroowinApp && window.GroowinApp.setBars(bg, !THEMES[t].dark); } catch (e) {}
    document.querySelectorAll('.themes button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.set === t)));
    document.querySelectorAll('[data-winter-set]').forEach((b) => b.setAttribute('aria-pressed', String(cold)));
    snow(cold);
  }

  function setWinter(on) {
    try { localStorage.setItem(WKEY, on ? '1' : '0'); } catch (e) {}
    apply(current());
  }

  /* Қар: беттің астымен жауады, батырма мен мәтінді жаппайды. Терезе ашық не бет жасырын тұрса, тоқтайды */
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  let sky = null, raf = 0;
  function snow(on) {
    if (!on) { cancelAnimationFrame(raf); raf = 0; if (sky) sky.remove(); sky = null; return; }
    if (sky || !document.body) return;
    const cv = sky = document.createElement('canvas'), c = cv.getContext('2d');
    cv.className = 'snow'; cv.setAttribute('aria-hidden', 'true');
    document.body.prepend(cv);
    let w = 0, h = 0, flakes = [], last = 0;
    const rnd = (a, b) => a + Math.random() * (b - a);
    const draw = () => {
      c.clearRect(0, 0, w, h);
      c.fillStyle = getComputedStyle(cv).color;
      flakes.forEach((f) => { c.globalAlpha = f.a; c.beginPath(); c.arc(f.x + Math.sin(f.p) * f.r * 5, f.y, f.r, 0, 7); c.fill(); });
    };
    const fit = () => {
      const r = Math.min(2, devicePixelRatio || 1);
      if (w === innerWidth && Math.abs(h - innerHeight) < 120) return; // телефонда мекенжай жолағы жасырынғанда қайта құрмаймыз
      w = innerWidth; h = innerHeight;
      cv.width = w * r; cv.height = h * r; c.setTransform(r, 0, 0, r, 0, 0);
      flakes = Array.from({ length: Math.min(90, Math.round(w * h / 11000)) }, () => { const z = Math.random(); return { x: rnd(0, w), y: rnd(0, h), r: 1.2 + z * 2.6, v: 16 + z * 34, a: .45 + z * .5, p: rnd(0, 6.28) }; });
      draw();
    };
    const step = (t) => {
      if (sky !== cv) return;
      raf = requestAnimationFrame(step);
      const dt = Math.min(.1, (t - last) / 1000);
      if (dt < .03) return; // 30 кадр жетеді
      last = t;
      if (document.querySelector('dialog[open]')) return;
      flakes.forEach((f) => { f.y += f.v * dt; f.p += dt * .8; if (f.y > h + 5) { f.y = -5; f.x = rnd(0, w); } });
      draw();
    };
    const go = () => { cancelAnimationFrame(raf); if (sky === cv && !document.hidden && !calm.matches) raf = requestAnimationFrame(step); };
    addEventListener('resize', () => { if (sky === cv) fit(); });
    document.addEventListener('visibilitychange', go);
    calm.addEventListener('change', go);
    fit(); go();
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
    // Радио топтың ішінде емес, қасында: тақырыпқа тәуелсіз қосылып-өшеді
    const w = document.createElement('button');
    w.type = 'button'; w.className = 'winter'; w.dataset.winterSet = ''; w.title = 'Қысқы режим'; w.setAttribute('aria-label', 'Қысқы режим');
    w.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5M4.4 11l3.4-.9-.9-3.4M19.6 13l-3.4.9.9 3.4M19.6 11l-3.4-.9.9-3.4M4.4 13l3.4.9-.9 3.4"/></svg>';
    w.addEventListener('click', () => setWinter(!winter()));
    el.after(w);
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

  window.groowinTheme = { set, current, stored, winter, setWinter };
})();
