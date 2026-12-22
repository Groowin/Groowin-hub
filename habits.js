/*
  Әдет: Groowin ішінде нені, қай уақытта жиі істейтінін байқап, Маэстро ұсыныс айтады.
  - Қолданушы рұқсат бергенде ғана басталады, өшірсе жиналғаны да өшеді.
  - Тек әрекеттің түрі мен уақыты жазылады («ҚМЖ, 20:10»), жазған мәтіні емес. Дерек осы құрылғыдан шықпайды:
    аккаунтқа да, ЖИ-ге де жіберілмейді, әдетті осы файлдағы қарапайым санақ табады.
  - Ұсынысты карточка етіп көрсететін — maestro.js, қабылданса «Күнделікті» тізіміне түседі (routines.js).
*/
(function () {
  const KEY = 'groowin-habits', DAY = 864e5, KEEP = 35 * DAY, LEARN = 7 * DAY;
  // Чатта не сұрағанын түріне қарай ғана белгілейміз
  const ASKS = [
    ['lesson', /қмж|сабақ жоспар|қысқа мерзімді жоспар|поурочн|краткосрочн/i],
    ['test', /тест|викторина|бжб|тжб|бақылау жұмыс|(^|\s)(сор|соч)(\s|$)/i],
    ['news', /жаңалық|новост/i],
    ['weather', /ауа рай|погод/i],
  ];
  const DOW = ['дүйсенбіде', 'сейсенбіде', 'сәрсенбіде', 'бейсенбіде', 'жұмада', 'сенбіде', 'жексенбіде'];
  const project = (k) => (window.GROOWIN_PROJECTS || []).find((p) => 'open:' + p.id === k && p.url);
  function info(k) {
    const p = project(k);
    if (p) return { name: p.title, does: `«${p.title}» ашасың`, offer: 'Сол кезде есіңе салып, бір басқанда ашылатын етіп қояйын ба?', add: { kind: 'todo', title: p.title, text: 'Басып қалсаң, бірден ашылады', go: { t: 'open', v: p.id } } };
    return {
      lesson: { name: 'ҚМЖ', does: 'ҚМЖ жасайсың', offer: 'Хабарлама келіп, бассаң ертеңгі ҚМЖ-ны өзім бастап берейін бе?', add: { kind: 'todo', title: 'Ертеңгі ҚМЖ', text: 'Бассаң, Маэстро бастап береді', go: { t: 'say', v: 'Ертеңгі сабағыма ҚМЖ дайындап бер. Пәні мен тақырыбын платформадағы ҚМЖ-ларым мен жоспарымнан қара, таппасаң сұра.' } } },
      test: { name: 'Тест', does: 'тест жасайсың', offer: 'Хабарлама келіп, бассаң тестті өзім бастап берейін бе?', add: { kind: 'todo', title: 'Тест дайындау', text: 'Бассаң, Маэстро бастап береді', go: { t: 'say', v: 'Келесі сабағыма қысқа тест дайындап бер. Пәні мен тақырыбын платформадағы ҚМЖ-ларым мен жоспарымнан қара, таппасаң сұра.' } } },
      news: { name: 'Жаңалық', does: 'жаңалық сұрайсың', offer: 'Сол уақытта жаңалықты дайындап, өзім жіберіп тұрайын ба?', add: { kind: 'news', topic: 'Қазақстан' } },
      weather: { name: 'Ауа райы', does: 'ауа райын сұрайсың', offer: 'Сол уақытта ауа райын өзім жіберіп тұрайын ба?', add: { kind: 'weather' } },
    }[k] || null;
  }

  function read() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
    s = s && typeof s === 'object' ? s : {};
    return { set: s.set === true, on: s.on === true, since: Number(s.since) || 0, ev: Array.isArray(s.ev) ? s.ev.filter((x) => x && x.k && x.t) : [], ans: s.ans || {}, shown: s.shown || {} };
  }
  const write = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} };

  function note(k) {
    const s = read(), now = Date.now();
    if (!s.on || !info(k)) return;
    if (s.ev.some((x) => x.k === k && now - x.t < 90 * 6e4)) return; // бір отырыста бірнеше рет ашқаны бір рет саналады
    s.ev = [...s.ev.filter((x) => now - x.t < KEEP), { k, t: now }].slice(-600);
    write(s);
  }

  const min = (t) => { const d = new Date(t); return d.getHours() * 60 + d.getMinutes(); };
  const date = (t) => new Date(t).toDateString();
  const dow = (t) => (new Date(t).getDay() + 6) % 7 + 1;
  const diff = (a, b) => ((a - b + 2160) % 1440) - 720; // түн ортасынан асса да дұрыс
  const hm = (m) => { m = ((m % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  const dates = (l) => new Set(l.map((x) => date(x.t))).size;

  /**
   * Әдет: бір сағат шамасында қайталанатын әрекет.
   * Күнделікті — соңғы 7 күннің кемінде 4-інде; апталық — сол апта күні кемінде 3 аптада.
   */
  function find(s, now, skip) {
    if (!s.on || now - s.since < LEARN) return null;
    let best = null;
    for (const k of new Set(s.ev.map((x) => x.k))) {
      if (s.ans[k] || !info(k) || (skip && skip(k)) || now - (s.shown[k] || 0) < 7 * DAY) continue;
      const ev = s.ev.filter((x) => x.k === k && now - x.t < 28 * DAY);
      for (const c of ev) {
        const w = ev.filter((x) => Math.abs(diff(min(x.t), min(c.t))) <= 60);
        const week = w.filter((x) => now - x.t < 7 * DAY), n = dates(week);
        let days, use, score, times;
        if (n >= 4) {
          use = w.filter((x) => now - x.t < 14 * DAY);
          days = use.some((x) => dow(x.t) > 5) ? [1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 4, 5];
          score = 100 + n; times = n;
        } else {
          days = [1, 2, 3, 4, 5, 6, 7].filter((d) => dates(w.filter((x) => dow(x.t) === d)) >= 3);
          if (!days.length) continue;
          use = w.filter((x) => days.includes(dow(x.t)));
          times = dates(use); score = 10 + times;
        }
        if (best && best.score >= score) continue;
        const off = use.map((x) => diff(min(x.t), min(c.t))).sort((a, b) => a - b);
        const at = min(c.t) + off[Math.floor(off.length / 2)];
        best = { k, score, times, days, daily: n >= 4, at: hm(Math.round(at / 5) * 5), time: hm(Math.round(at / 5) * 5 - (((at % 1440) + 1440) % 1440 >= 15 ? 10 : 0)) };
      }
    }
    return best;
  }

  function text(h) {
    const when = !h.daily ? 'Соңғы апталарда ' + h.days.map((d) => DOW[d - 1]).join(', ') : `Соңғы 7 күннің ${h.times} күнінде`;
    const i = info(h.k);
    return `${when} сағат ${h.at} шамасында ${i.does}. ${i.offer}`;
  }

  // Тізімде бұрыннан бар нәрсені қайта ұсынбаймыз
  function has(k) {
    const l = window.groowinRoutines ? window.groowinRoutines.read() : [];
    const A = window.GroowinApp;
    try {
      if (k === 'weather' && A.morningOn && A.morningOn()) return true; // таңғы шолуда ауа райы бар
      if (k === 'open:english' && A.alarms && /"en-\d"/.test(A.alarms())) return true; // English-тің өз ескерткіші қосулы
    } catch (e) {}
    if (k === 'news' || k === 'weather') return l.some((x) => x.kind === k);
    const go = info(k).add.go;
    return l.some((x) => x.go && x.go.t === go.t && x.go.v === go.v);
  }

  window.groowinHabits = {
    // Хабарландыру тек қосымшада келеді, сайтта бақылаудың пайдасы жоқ
    can: () => !!(window.GroowinApp && window.GroowinApp.setRoutines && window.groowinRoutines),
    read, note, find, text,
    said(t) { const a = ASKS.find((x) => x[1].test(String(t || ''))); if (a) note(a[0]); },
    turn(on) { write(on ? { set: true, on: true, since: Date.now(), ev: [], ans: {}, shown: {} } : { set: true, on: false }); },
    next() { return this.can() ? find(read(), Date.now(), has) : null; },
    mark(k) { const s = read(); s.shown[k] = Date.now(); write(s); },
    answer(h, yes) {
      const s = read(), i = info(h.k);
      let r = null;
      if (yes) { r = i && window.groowinRoutines.save({ ...i.add, time: h.time, days: h.days }); if (!r) return null; }
      s.ans[h.k] = yes ? 'yes' : 'no';
      write(s);
      return r || true;
    },
    // Профильде: не жазылғаны түсінікті көрінсін
    list() {
      const m = new Map();
      read().ev.forEach((x) => { const o = m.get(x.k) || { n: 0, t: 0 }; o.n += 1; o.t = Math.max(o.t, x.t); m.set(x.k, o); });
      return [...m].map(([k, o]) => ({ name: (info(k) || { name: k }).name, n: o.n, t: o.t })).sort((a, b) => b.n - a.n);
    },
  };
  document.addEventListener('groowin:open', (e) => { if (e.detail && e.detail.project) note('open:' + e.detail.project); });
})();
