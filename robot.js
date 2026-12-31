/*
  Маэстро робот: басындағы Groowin жапырағы, көбелек галстугы, дирижер таяқшасы бар кейіпкер.
  Бәрі SVG мен CSS (styles.css → «Робот»), кітапхана жоқ. window.groowinRobot:
    html(mode)  — робот белгілемесі. mode: 'big' (тұтас, басуға болады) не 'mini' (тек басы)
    hello(name) — тәулік бөлігіне, күнге, мезгілге сай { title, line }; бір ашылғанда бірдей қалады
    fresh()     — чат қайта ашылды: келесі hello басқа сөз таңдайды
    mood(m)     — тақырыптағы кішкентай роботтың күйі: '' | 'think' | 'happy'
*/
(function () {
  const pick = (l, last) => { const x = l.filter((t) => t !== last); return x[Math.floor(Math.random() * x.length)] || l[0]; };
  const rd = (k) => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch (e) { return {}; } };
  const part = (h) => (h < 5 ? 'night' : h < 8 ? 'dawn' : h < 12 ? 'morning' : h < 17 ? 'day' : h < 22 ? 'evening' : 'night');

  /* ---------- Сөздер ---------- */
  // {n} — «, Есімі», аты белгісіз болса бос
  const TITLE = {
    dawn: ['Қайырлы таң{n}!', 'Ерте тұрыпсың{n}!', 'Арайлы таң{n}!'],
    morning: ['Қайырлы таң{n}!', 'Арайлы таң{n}!', 'Таңың нұрлы болсын{n}!'],
    day: ['Қайырлы күн{n}!', 'Сәлем{n}!', 'Күнің сәтті өтсін{n}!'],
    evening: ['Қайырлы кеш{n}!', 'Кеш жарық{n}!', 'Кешің көңілді болсын{n}!'],
    night: ['Түн жарым болды ғой{n}!', 'Әлі ояусың ба{n}?', 'Түнгі ауысымға қош келдің{n}!'],
  };
  const LINE = {
    dawn: ['Күн енді оянып жатыр, ал біз дайынбыз.', 'Ерте тұрғанның ырысы артық дейді. Тексеріп көрейік.', 'Шай қайнағанша бір істі бітіріп қоямыз ба?'],
    morning: ['Кофең дайын ба? Менің батареям толық.', 'Ең қиын істі қазір бітірейік, түстен кейін мақтанамыз.', 'Таяқшам қолымда, оркестр сені күтіп тұр.', 'Бүгінгі бас рөлде сен, мен сүйемелдеймін.'],
    day: ['Түскі ас іштің бе? Аш миға формула қонбайды.', 'Бір стақан су ішіп ал да, жалғастырайық.', 'Күннің екінші жартысы біздікі.', 'Иығыңды түзе, терең дем ал. Енді айта бер.'],
    evening: ['Бүгін де біраз жер алдық.', 'Бір істі жабайық та, тыныш демалайық.', 'Ертеңгі өзіңе сыйлық жасап, жоспарды қазір құрып қояйық па?', 'Күн батты, ал менің көзім әлі жанып тұр.'],
    night: ['Жұлдыздар екеумізге қарап отыр.', 'Маған ұйқы керек емес, саған керек. Тез бітірейік.', 'Қысқа жауап берем, ұйқыңды қимаймын.', 'Сыбырлап сөйлейік, көршілер ұйықтап жатыр.'],
  };
  const DAY = {
    mon: ['Дүйсенбі оңай емес, бірақ екеуміз бармыз ғой.', 'Жаңа апта, таза парақ. Неден бастаймыз?'],
    fri: ['Жұма да келді! Соңғы екпін қалды.', 'Аптаны әдемі аяқтайық.'],
    off: ['Демалыс күні де келдің бе? Қол шапалақтаймын.', 'Бүгін асықпайтын күн. Не қызық?'],
  };
  const SEASON = {
    winter: ['Далада қыс, ал осында жылы.', 'Орамалымды тағып алдым. Сен де жылы киін.'],
    spring: ['Көктем келді, жапырағым қайта көгерді.', 'Далада көктем, басымда бүршік.'],
    summer: ['Жаз! Жапырағым көлеңке іздеп тұр.', 'Күн ыстық, су ішуді ұмытпа.'],
    autumn: ['Күз келді, бірақ жапырағым әлі орнында.', 'Жапырақ түсетін шақ. Менікі түспейді, ұстап тұрмын.'],
  };
  const DATE = [
    [12, 26, 12, 31, ['Жаңа жылға санаулы күн қалды. Бітпей қалған іс бар ма?', 'Шырша жарқырап тұр, менің көзім де.']],
    [1, 1, 1, 3, ['Жаңа жыл құтты болсын! Жаңа жоспардан бастайық.']],
    [3, 21, 3, 23, ['Наурыз құтты болсын! Ақ мол болсын.']],
    [9, 1, 9, 1, ['Білім күні құтты болсын! Қоңырауды мен соғайын ба?']],
    [10, 5, 10, 5, ['Бүгін ұстаздар күні ғой. Құрметпен бас иемін.']],
  ];
  const TAP = ['Қытығым келеді!', 'Бір, екі, үш, музыка!', 'Осы қимылды түнімен жаттықтым.', 'Тағы бір бас, тағы бірдеңе көрсетем.', 'Мен қозғалсам, саған идея келеді.', 'Жапырағымды тартпа, өсіп келе жатыр.', 'Шапалақ қайда?', 'Ой, басым айналды.'];

  let now = null;
  function hello(name) {
    const d = new Date(), p = part(d.getHours());
    if (!now || now.p !== p) {
      const wd = d.getDay(), md = (d.getMonth() + 1) * 100 + d.getDate(), last = rd('groowin-robot');
      const l = [...LINE[p]];
      if (wd === 1 && p !== 'night') l.push(...DAY.mon);
      if (wd === 5 && p !== 'night') l.push(...DAY.fri);
      if ((wd === 0 || wd === 6) && p !== 'night') l.push(...DAY.off);
      if (p !== 'night') l.push(...SEASON[['winter', 'spring', 'summer', 'autumn'][Math.floor(((d.getMonth() + 1) % 12) / 3)]]);
      DATE.forEach(([m1, d1, m2, d2, x]) => { if (md >= m1 * 100 + d1 && md <= m2 * 100 + d2) l.push(...x, ...x); });
      now = { p, t: pick(TITLE[p], last.t), l: pick(l, last.l) };
      try { localStorage.setItem('groowin-robot', JSON.stringify({ t: now.t, l: now.l })); } catch (e) {}
    }
    return { title: now.t.replace('{n}', name ? ', ' + name : ''), line: now.l };
  }

  /* ---------- Суреті ---------- */
  const HEAD = `<g class="rb-head"><g class="rb-leaf"><path class="rb-l" d="M60 31c-1-8 1-13 6-17"/><path class="rb-green" d="M65 15c4-9 14-11 23-7-3 9-13 13-23 7z"/></g>
    <rect class="rb-skin" x="15" y="49" width="9" height="18" rx="4.5"/><rect class="rb-skin" x="96" y="49" width="9" height="18" rx="4.5"/>
    <rect class="rb-skin" x="21" y="30" width="78" height="57" rx="25"/><rect class="rb-face" x="30" y="39" width="60" height="39" rx="17"/>
    <g class="rb-eyes"><rect class="rb-eye" x="42" y="48" width="9" height="15" rx="4.5"/><rect class="rb-eye e2" x="69" y="48" width="9" height="15" rx="4.5"/></g>
    <path class="rb-smile" d="M42 58c1.5-6 7.5-6 9 0M69 58c1.5-6 7.5-6 9 0"/><path class="rb-mouth" d="M55 67c2.5 3 7.5 3 10 0"/>
    <circle class="rb-blush" cx="38" cy="68" r="3.5"/><circle class="rb-blush" cx="82" cy="68" r="3.5"/>
    <g class="rb-cap"><path class="rb-blue" d="M26 41c8-17 48-24 66-6 9 2 14 9 14 18-7-6-11-9-16-9-20-6-44-7-64-3z"/><circle class="rb-pom" cx="106" cy="55" r="5"/></g></g>`;
  const BODY = `<ellipse class="rb-shade" cx="60" cy="133" rx="26" ry="3.5"/><g class="rb-all">
    <path class="rb-l" d="M52 121v8M68 121v8"/><path class="rb-l rb-foot" d="M47 130h7M66 130h7"/>
    <path class="rb-l rb-arm" d="M41 101c-8 1-12 6-13 13"/><g class="rb-hand"><path class="rb-l" d="M79 101c8-1 13-5 15-11"/><path class="rb-stick" d="M92 93L109 70"/></g>
    <rect class="rb-skin" x="40" y="90" width="40" height="32" rx="14"/><circle class="rb-l rb-btn" cx="60" cy="112" r="1.5"/>
    ${HEAD}
    <path class="rb-coral" d="M60 94l-11-6v12zM60 94l11-6v12z"/><circle class="rb-coral" cx="60" cy="94" r="3"/>
    <path class="rb-blue rb-scarf" d="M39 86c12 7 30 7 42 0l1 8c-6 4-12 5-17 6l2 16-9 1-2-17c-7 0-13-2-18-6z"/></g>
    <g class="rb-notes"><path d="M104 62v-14l8-2v13"/><circle cx="101" cy="62" r="3"/><circle cx="109" cy="59" r="3"/></g>
    <g class="rb-zzz"><path d="M98 30h9l-9 10h9"/><path d="M110 14h7l-7 8h7"/></g>`;
  const night = () => part(new Date().getHours()) === 'night', cold = () => [11, 0, 1].includes(new Date().getMonth());
  const cls = () => (night() ? ' night' : '') + (cold() ? ' cold' : '');
  function html(mode) {
    if (mode === 'mini') return `<span class="rb mini${cls()}" aria-hidden="true"><svg viewBox="10 4 100 88">${HEAD}</svg></span>`;
    return `<button type="button" class="rb big wave${cls()}" data-robot aria-label="Маэстро робот"><svg viewBox="0 0 120 140" aria-hidden="true">${BODY}</svg></button>`;
  }

  /* ---------- Қимылдар ---------- */
  const TRICKS = { jump: 900, spin: 1000, dance: 2400, conduct: 2600, shy: 1500, peek: 1700 };
  let trick = '', said = '', busyT = 0;
  function act(el, name) {
    clearTimeout(busyT);
    el.classList.remove('wave', ...Object.keys(TRICKS));
    void el.getBoundingClientRect(); // анимация басынан басталсын
    el.classList.add(name);
    busyT = setTimeout(() => el.classList.remove(name), TRICKS[name]);
  }
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-robot]');
    if (!el) return;
    trick = pick(Object.keys(TRICKS), trick); said = pick(TAP, said);
    act(el, trick);
    const t = document.querySelector('.m-hello-say');
    if (t) { t.textContent = said; t.classList.remove('pop'); void t.offsetWidth; t.classList.add('pop'); }
  });
  // Арасында өзі де бір қимыл жасайды; түнде қалғып отырады
  setInterval(() => {
    const el = document.querySelector('.maestro[open] .rb.big');
    if (el && document.visibilityState === 'visible' && !night() && !Object.keys(TRICKS).some((k) => el.classList.contains(k))) act(el, pick(['conduct', 'peek', 'dance'], ''));
  }, 14000);
  // Көзі саусаққа не тінтуірге қарайды
  document.addEventListener('pointermove', (e) => {
    const el = document.querySelector('.maestro[open] .rb.big');
    if (!el) return;
    const r = el.getBoundingClientRect(), k = (v) => Math.max(-1, Math.min(1, v));
    el.style.setProperty('--ex', (k((e.clientX - r.left - r.width / 2) / 160) * 5).toFixed(1) + 'px');
    el.style.setProperty('--ey', (k((e.clientY - r.top - r.height / 2) / 160) * 4).toFixed(1) + 'px');
  }, { passive: true });

  let moodT = 0;
  function mood(m) {
    const el = document.querySelector('#m-robot .rb');
    if (!el) return;
    clearTimeout(moodT);
    el.classList.remove('think', 'happy');
    if (m) el.classList.add(m);
    if (m === 'happy') moodT = setTimeout(() => el.classList.remove('happy'), 2200);
  }
  const put = (id) => { const x = document.getElementById(id); if (x) x.innerHTML = html('mini'); };
  put('m-robot'); put('m-fab-robot');

  /* ---------- Хат: жаңа мүмкіндік туралы бір рет айтады ---------- */
  const LETTER = 'groowin-letter', NEWS = 'scenes';
  function letter() {
    const el = document.getElementById('letter'), T = window.groowinTheme;
    if (!el || !T || !T.setScene || !window.WebGL2RenderingContext || T.scene()) return;
    try { if (localStorage.getItem(LETTER) === NEWS) return; } catch (e) { return; }
    el.innerHTML = `<span class="letter-robot" aria-hidden="true">${html('mini')}</span>
      <div class="letter-say"><b>Жаңа тема қосылды</b><p>Артыңда пойыз жүріп бара жатады. Кеме мен әуе шары да бар.</p>
      <button type="button" class="btn btn-ink" data-letter="go">Қосып көру</button></div>
      <button type="button" class="letter-x" data-letter="no" aria-label="Хатты жабу"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`;
    // Компьютерде сол жақ баған тар: хат жобалардың үстінде тұрады
    if (matchMedia('(min-width: 64rem)').matches) document.querySelector('main').prepend(el);
    el.hidden = false;
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-letter]');
      if (!b) return;
      try { localStorage.setItem(LETTER, NEWS); } catch (er) {}
      el.hidden = true;
      if (b.dataset.letter !== 'go') return;
      T.setScene('train');
      scrollTo({ top: 0 });
      if (window.groowinToast) window.groowinToast('Қосылды. Ауыстыру мен өшіру профильде');
    });
  }
  letter();
  window.groowinRobot = { html, hello, mood, fresh() { now = null; put('m-robot'); } };
})();
