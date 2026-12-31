/*
  Тақырып: Ақ, Сүтті, Қара. Бөлек қосқыш: қысқы режим (суық реңк, қар). Ол үшеуінің кез келгенімен жүреді.
  Көрініс (Пойыз, Кеме, Әуе шары): хабтың артындағы тірі 3D әлем, scenes.js. Ақ пен Сүттіде күндіз, Қарада кеш.
  Көрініс пен қысқы режим бірге жүрмейді: бірі қосылса, екіншісі өшеді.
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
  // Жоғарғы жолақтың түсі аспанмен бірдей: [күндіз, кеш]
  const SKEY = 'groowin-scene', SCENES = {
    train: { name: 'Пойыз', bg: ['#CAD9E4', '#1B1343'] },
    sea: { name: 'Кеме', bg: ['#A9D0E6', '#221C40'] },
    air: { name: 'Әуе шары', bg: ['#A6C5DE', '#22245C'] },
  };
  const hub = document.currentScript && 'hub' in document.currentScript.dataset; // көрініс тек хабтың басты бетінде
  const dark = window.matchMedia('(prefers-color-scheme: dark)');

  function stored() {
    try { const t = localStorage.getItem(KEY); return THEMES[t] ? t : null; } catch (e) { return null; }
  }
  function current() { return stored() || (dark.matches ? 'black' : 'milk'); }

  function winter() { try { return localStorage.getItem(WKEY) === '1'; } catch (e) { return false; } }

  function scene() { try { const s = localStorage.getItem(SKEY); return hub && SCENES[s] ? s : ''; } catch (e) { return ''; } }

  function apply(t) {
    const sc = scene(), root = document.documentElement, cold = winter() && !sc, bg = sc ? SCENES[sc].bg[THEMES[t].dark ? 1 : 0] : cold ? COLD[t] : THEMES[t].bg;
    if (sc) root.dataset.scene = sc; else delete root.dataset.scene;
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
    document.querySelectorAll('[data-scene-set]').forEach((b) => { b.setAttribute('aria-checked', String(b.dataset.sceneSet === sc)); b.tabIndex = b.dataset.sceneSet === sc ? 0 : -1; });
    snow(cold);
    live(sc, THEMES[t].dark);
  }

  /* Көрініс файлы тек керек кезде жүктеледі. Кіріспе анимация бітер алдында басталады, оны баяулатпайды */
  let asked = false;
  function live(sc, night) {
    const S = window.groowinScenes;
    if (S) { if (sc) S.start(sc, night); else S.stop(); return; }
    if (!sc || asked || !document.body) return;
    asked = true;
    setTimeout(() => {
      const x = document.createElement('script');
      x.src = 'scenes.js';
      x.onload = () => apply(current());
      x.onerror = () => { asked = false; }; // желі жоқ: CSS-тегі аспан түсі қалады
      document.head.append(x);
    }, document.documentElement.classList.contains('is-splash') ? 1450 : 0);
  }

  function setScene(s) {
    try { if (SCENES[s]) { localStorage.setItem(SKEY, s); localStorage.setItem(WKEY, '0'); } else localStorage.removeItem(SKEY); } catch (e) {}
    apply(current());
  }

  function setWinter(on) {
    try { localStorage.setItem(WKEY, on ? '1' : '0'); if (on) localStorage.removeItem(SKEY); } catch (e) {}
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

  /* Профильдегі көрініс таңдау: шағын сурет, түсі қазіргі жарыққа сай */
  const ART = {
    '': '<path class="a-g" d="M0 0h96v60H0z"/><path class="a-l" d="M14 20h40M14 29h26"/><rect class="a-c" x="14" y="38" width="68" height="30" rx="6"/>',
    train: '<path class="a-g" d="M0 29q26-7 52-3t44-2v36H0z"/><path class="a-t" d="M6 40l6-17 6 17zM17 36l5-14 5 14zM0 46l5-15 5 15zM29 33l4-11 4 11zM80 40l5-14 5 14zM89 45l5-16 5 16z"/><path class="a-r" d="M58 32q12-4 15-9"/><path class="a-h" d="M-4 62Q30 48 58 32"/><path class="a-w" d="M2 58Q32 45 54 33.500"/>',
    sea: '<circle class="a-m" cx="74" cy="13" r="5"/><path class="a-g" d="M0 36h96v24H0z"/><path class="a-s" d="M44 9v28H25zM49 13v24h13zM51 13l19 22-6 1z"/><path class="a-h2" d="M23 39h46l-5 7H28z"/><path class="a-l" d="M8 50h22M42 53h34M66 44h18"/>',
    air: '<path class="a-g" d="M0 46l20-14 16 10 22-16 38 20v14H0z"/><path class="a-b" d="M50 6c10 0 16 7 16 15 0 7-7 12-12 18h-8c-5-6-12-11-12-18 0-8 6-15 16-15z"/><path class="a-s" d="M46 6.500c-4 8-4 22 1 32.500h6c5-10.500 5-24.500 1-32.500z"/><path class="a-k" d="M46.500 42h7v5h-7z"/><path class="a-b" d="M17 13c5 0 8 3.500 8 7.500 0 3.500-3.500 6-6 9h-4c-2.500-3-6-5.500-6-9 0-4 3-7.500 8-7.500z"/>',
  };
  function mountScenes(el) {
    el.setAttribute('role', 'radiogroup');
    el.setAttribute('aria-label', 'Көрініс');
    const keys = Object.keys(ART);
    el.innerHTML = keys.map((k) => `<button type="button" role="radio" data-scene-set="${k}"><svg viewBox="0 0 96 60" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${ART[k]}</svg><span>${k ? SCENES[k].name : 'Қарапайым'}</span></button>`).join('');
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-scene-set]'); if (b) setScene(b.dataset.sceneSet); });
    el.addEventListener('keydown', (e) => {
      if (!/Arrow(Left|Right|Up|Down)/.test(e.key)) return;
      e.preventDefault();
      const next = keys[(keys.indexOf(scene()) + (/Right|Down/.test(e.key) ? 1 : -1) + keys.length) % keys.length];
      setScene(next);
      el.querySelector(`[data-scene-set="${next}"]`).focus();
    });
  }

  apply(current());
  dark.addEventListener('change', () => { if (!stored()) apply(current()); });
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.themes').forEach(mountPicker);
    document.querySelectorAll('.scenes').forEach(mountScenes);
    apply(current());
  });

  window.groowinTheme = { set, current, stored, winter, setWinter, scene, setScene };
})();
