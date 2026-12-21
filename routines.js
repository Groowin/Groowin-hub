/*
  «Күнделікті»: белгілі күндері, белгілі уақытта қайталанатын істер. Хабарландыруды телефон өзі шығарады (Routines.kt).
  Түрлері: news — жаңалық, weather — ауа райы, todo — кез келген іс.
  Тізім осы құрылғыда сақталады. Мекенжайды қосымшада телефонның Geocoder-і, сайтта OpenStreetMap табады.
*/
(function () {
  const pane = document.getElementById('m-day');
  if (!pane) return;
  const KEY = 'groowin-routines';
  const A = window.GroowinApp && window.GroowinApp.setRoutines ? window.GroowinApp : null;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const DAYS = ['Дс', 'Сс', 'Ср', 'Бс', 'Жм', 'Сб', 'Жс'];
  const MODE = { bus: 'Автобус', car: 'Көлік', walk: 'Жаяу' };
  const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const KIND = {
    news: { name: 'Жаңалықтар', sub: 'Өзің таңдаған тақырып бойынша', color: 'ochre', time: '08:30', days: [1, 2, 3, 4, 5, 6, 7], icon: svg('<rect x="4" y="5" width="16" height="14" rx="2.5"/><path d="M8 9.5h8M8 13h8M8 16h4"/>') },
    weather: { name: 'Ауа райы', sub: 'Шығар алдында не киерін біл', color: 'teal', time: '07:00', days: [1, 2, 3, 4, 5, 6, 7], icon: svg('<circle cx="9" cy="9" r="3.5"/><path d="M9 2.8v1M2.8 9h1M4.6 4.6l.7.7M8.5 19.5h8a3.3 3.3 0 0 0 0-6.6 4.8 4.8 0 0 0-8.9 1.4 2.6 2.6 0 0 0 .9 5.2z"/>') },
    todo: { name: 'Өз ісім', sub: 'Кітап оқу, дәрі ішу, жаттығу', color: 'coral', time: '20:00', days: [1, 2, 3, 4, 5, 6, 7], icon: svg('<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2.2 2.2 0 0 0 4 0"/>') },
  };
  const tint = (k) => `--wash:var(--wash-${KIND[k].color});--accent:var(--accent-${KIND[k].color})`;

  /* ---------- Сақтау ---------- */
  const okTime = (t) => /^([01]?\d|2[0-3]):[0-5]\d$/.test(t || '');
  function clean(x) {
    if (!x || !KIND[x.kind] || !okTime(x.time)) return null;
    const days = [...new Set((Array.isArray(x.days) && x.days.length ? x.days : KIND[x.kind].days).map(Number).filter((d) => d >= 1 && d <= 7))].sort();
    return {
      id: /^[a-z0-9]{3,24}$/.test(x.id || '') ? x.id : 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      kind: x.kind, title: String(x.title || '').trim().slice(0, 80) || (x.kind === 'news' ? String(x.topic || 'Қазақстан') : KIND[x.kind].name),
      time: x.time.padStart(5, '0'), days: days.length ? days : KIND[x.kind].days, on: x.on !== false,
      ...(x.kind === 'news' ? { topic: String(x.topic || 'Қазақстан').trim().slice(0, 60) } : {}),
      ...(x.kind === 'todo' ? { text: String(x.text || '').trim().slice(0, 300) } : {}),
    };
  }
  const parse = (s) => { try { const v = JSON.parse(s); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
  const read = () => parse(localStorage.getItem(KEY)).map(clean).filter(Boolean);
  let status = {};
  function push() { if (A) { try { status = JSON.parse(A.setRoutines(JSON.stringify(read()))); } catch (e) {} } }
  function write(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, 30))); } catch (e) {}
    push(); render();
  }
  function save(x) {
    const r = clean(x);
    if (!r) return null;
    const list = read(), i = list.findIndex((y) => y.id === r.id);
    if (i < 0 && list.length >= 30) return null;
    if (i < 0) list.push(r); else list[i] = r;
    write(list);
    if (A && r.on && status.notif === false) A.askNotify();
    return r;
  }
  const remove = (id) => write(read().filter((x) => x.id !== id));

  /* ---------- Орын және жол ---------- */
  const city = () => (window.groowinCity ? window.groowinCity() : { city: 'Орал', lat: 51.2333, lon: 51.3667 });
  const waits = {};
  window.__geo = (id, list) => { if (waits[id]) { waits[id](Array.isArray(list) ? list : []); delete waits[id]; } };
  // Мекенжай, орын атауы не 2GIS сілтемесі → [{name, lat, lon}]
  async function geocode(q) {
    q = String(q || '').trim().slice(0, 300);
    const link = /2gis\./i.test(q) && decodeURIComponent(q.replace(/%(?![0-9a-f]{2})/gi, '%25')).match(/(\d{1,3}\.\d{3,}),(\d{1,2}\.\d{3,})/);
    if (link) return [{ name: '2GIS-тегі орын', lat: +link[2], lon: +link[1] }];
    if (q.length < 3) return [];
    const c = city();
    if (A) {
      const list = await new Promise((res) => {
        const id = 'g' + Date.now() + Math.random().toString(36).slice(2, 6);
        waits[id] = res;
        setTimeout(() => window.__geo(id, []), 12000);
        A.geocode(id, q, c.city || '', c.lat, c.lon);
      });
      if (list.length) return list;
    }
    const ask = async (text, box) => {
      const p = new URLSearchParams({ q: text, format: 'jsonv2', limit: '4', 'accept-language': 'ru', ...(box ? { viewbox: [c.lon - 0.6, c.lat + 0.4, c.lon + 0.6, c.lat - 0.4].join(','), bounded: '1' } : { countrycodes: 'kz' }) });
      const r = await fetch('https://nominatim.openstreetmap.org/search?' + p, { signal: AbortSignal.timeout(8000) });
      const d = r.ok ? await r.json() : [];
      // Қаланың өзін тапса, мекенжай табылған жоқ
      return d.filter((x) => !(x.category === 'boundary' || (x.category === 'place' && /^(city|town|state|region|country|county)$/.test(x.type)))).map((x) => ({ name: x.display_name.split(', ').slice(0, 4).join(', '), lat: +x.lat, lon: +x.lon }));
    };
    const near = await ask(q, true);
    return near.length ? near : ask(q, false);
  }
  const outside = (u) => { const g = window.GroowinApp; if (g && g.openExternal) g.openExternal(u); else window.open(u, '_blank', 'noopener'); };
  const webRoute = (p, mode) => `https://2gis.kz/directions/tab/${{ car: 'car', walk: 'pedestrian' }[mode] || 'bus'}/points/%7C${(+p.lon).toFixed(6)},${(+p.lat).toFixed(6)}`;
  function route(p, mode) { if (A) A.openRoute(+p.lat, +p.lon, mode || 'bus'); else outside(webRoute(p, mode)); }
  const point = (p) => `https://2gis.kz/geo/${(+p.lon).toFixed(6)},${(+p.lat).toFixed(6)}`;

  /* ---------- Мәтін ---------- */
  function daysText(d) {
    const s = d.join('');
    return s === '1234567' ? 'Күн сайын' : s === '12345' ? 'Дс–Жм' : s === '67' ? 'Сб, Жс' : d.map((x) => DAYS[x - 1]).join(', ');
  }
  function when(x) {
    const now = new Date(), [h, m] = x.time.split(':').map(Number);
    for (let n = 0; n < 8; n++) {
      const t = new Date(now); t.setDate(now.getDate() + n); t.setHours(h, m, 0, 0);
      if (x.days.includes((t.getDay() + 6) % 7 + 1) && t > now) return { t, day: n === 0 ? 'бүгін' : n === 1 ? 'ертең' : DAYS[(t.getDay() + 6) % 7] };
    }
    return null;
  }
  const subOf = (x) => [daysText(x.days), x.kind === 'todo' ? x.text : x.kind === 'news' && x.title !== x.topic ? x.topic : ''].filter(Boolean).join(', ');

  /* ---------- Тізім ---------- */
  let ed = null;      // өңделіп жатқан іс
  let openNews = '';  // хабарландырудан ашылған жаңалық
  const newsOf = (id) => { try { return (JSON.parse(A.routineNews()) || {})[id]; } catch (e) { return null; } };
  const tiles = () => `<div class="rt-tiles">${Object.entries(KIND).map(([k, v]) => `<button type="button" class="rt-tile" data-new-r="${k}" style="${tint(k)}"><span class="rt-ic">${v.icon}</span><b>${v.name}</b><small>${v.sub}</small></button>`).join('')}</div>`;
  function notice() {
    if (!window.GroowinApp) return '<p class="rt-note">Хабарландыру телефондағы Groowin қосымшасында келеді. Мұнда қойған іс телефонға көшпейді.</p>';
    if (!A) return '<p class="rt-note">Хабарландыру келуі үшін қосымшаны жаңарт: Профиль → жаңарту.</p>';
    if (status.notif === false) return '<p class="rt-note rt-warn">Хабарландыруға рұқсат жоқ, сондықтан ештеңе келмейді. <button type="button" class="conn-link" data-r-notif>Рұқсат беру</button></p>';
    if (status.exact === false) return '<p class="rt-note">Телефон дәл дабылға рұқсат бермеген: хабарландыру бірнеше минут кешігуі мүмкін. Баптау → Қолданбалар → Groowin → «Дабылдар мен еске салғыштар».</p>';
    return '';
  }
  function renderList() {
    const list = read().sort((a, b) => (a.time < b.time ? -1 : 1));
    const nx = list.filter((x) => x.on).map((x) => ({ x, w: when(x) })).filter((y) => y.w).sort((a, b) => a.w.t - b.w.t)[0];
    pane.innerHTML = `<div class="rt-scroll"><div class="rt-wrap">
      ${list.length ? `<div class="rt-top"><p>${nx ? `Келесі: <b>${esc(nx.x.title)}</b>, ${nx.w.day} ${nx.x.time}` : 'Қосулы іс жоқ'}</p>
        <button type="button" class="btn btn-ink pl-new" data-r-add>${svg('<path d="M12 5v14M5 12h14"/>')}Қосу</button></div>`
      : '<div class="rt-hello"><h3>Күнде не қайталанады?</h3><p>Біреуін таңда, уақытын қой. Қалғанын телефон есіңе салады.</p></div>'}
      ${notice()}
      ${list.length ? `<ul class="rt-list">${list.map((x) => {
        const n = x.kind === 'news' && A ? newsOf(x.id) : null;
        return `<li class="rt${x.on ? '' : ' off'}" style="${tint(x.kind)}" data-rid="${x.id}">
          <button type="button" class="rt-main" data-r-edit="${x.id}"><span class="rt-ic">${KIND[x.kind].icon}</span><span class="rt-time">${x.time}</span><span class="rt-txt"><b>${esc(x.title)}</b><small>${esc(subOf(x))}</small></span></button>
          <button type="button" class="conn-sw" role="switch" aria-checked="${x.on}" data-r-sw="${x.id}" aria-label="${esc(x.title)}: қосу не өшіру"><i></i></button>
          ${n && n.items && n.items.length ? `<details class="rt-news"${openNews === x.id ? ' open' : ''}><summary>Соңғы жаңалықтар, ${new Date(n.at).toLocaleTimeString('kk', { hour: '2-digit', minute: '2-digit' })}</summary><ul>${n.items.map((i) => `<li><a href="${/^https:\/\//.test(i.u) ? esc(i.u) : '#'}" target="_blank" rel="noopener">${esc(i.t)}<small>${esc(i.s || '')}</small></a></li>`).join('')}</ul></details>` : ''}
        </li>`; }).join('')}</ul>` : tiles()}
    </div></div>`;
  }

  /* ---------- Өңдеу ---------- */
  const TOPICS = () => ['Қазақстан', city().city || 'Орал', 'Білім', 'Ғылым', 'Технология', 'Спорт'];
  const chips = (name, opts, val) => `<div class="rt-chips" role="group">${opts.map(([v, t]) => `<button type="button" class="rt-chip" data-set="${name}" data-v="${esc(v)}" aria-pressed="${String(v) === String(val)}">${esc(t)}</button>`).join('')}</div>`;
  function renderEdit() {
    const k = ed.kind, isNew = !ed.id;
    pane.innerHTML = `<div class="rt-scroll"><form class="rt-wrap rt-form" id="rt-form" style="${tint(k)}" novalidate>
      <div class="rt-head"><button type="button" class="icon-btn" data-r-back aria-label="Артқа">${svg('<path d="M15 5l-7 7 7 7"/>')}</button><span class="rt-ic">${KIND[k].icon}</span><h3>${KIND[k].name}</h3></div>
      <div class="rt-f rt-when"><label for="rt-time">Уақыты</label><input id="rt-time" type="time" value="${esc(ed.time)}" required></div>
      <div class="rt-f"><span class="rt-l">Күндері</span><div class="rt-days">${DAYS.map((d, i) => `<button type="button" data-r-day="${i + 1}" aria-pressed="${ed.days.includes(i + 1)}">${d}</button>`).join('')}</div></div>
      ${k === 'news' ? `<div class="rt-f"><label for="rt-topic">Тақырып</label><input id="rt-topic" type="text" maxlength="60" placeholder="Мысалы: физика олимпиадасы" value="${esc(ed.topic || '')}">${chips('topic', TOPICS().map((t) => [t, t]), ed.topic)}</div>` : ''}
      ${k === 'todo' ? `<div class="rt-f"><label for="rt-title">Атауы</label><input id="rt-title" type="text" maxlength="80" placeholder="Кітап оқу" value="${esc(ed.title || '')}"></div>` : ''}
      ${k === 'todo' ? `<div class="rt-f"><label for="rt-text">Қосымша жазба</label><input id="rt-text" type="text" maxlength="300" placeholder="20 бет" value="${esc(ed.text || '')}"></div>` : ''}
      <p class="rt-hint rt-bad" id="rt-err" role="alert"></p>
      <div class="rt-acts"><button type="submit" class="btn btn-ink">Сақтау</button>${!isNew && A ? '<button type="button" class="btn" data-r-test>Сынап көру</button>' : ''}${isNew ? '' : '<button type="button" class="btn rt-del" data-r-del>Өшіру</button>'}</div>
    </form></div>`;
  }
  const grab = () => { ['time', 'topic', 'title', 'text'].forEach((f) => { const el = document.getElementById('rt-' + f); if (el) ed[f] = el.value; }); };
  function edit(x) { ed = { topic: 'Қазақстан', ...x, days: [...(x.days || KIND[x.kind].days)], time: x.time || KIND[x.kind].time }; render(); }
  function submit() {
    grab();
    const err = (t) => { document.getElementById('rt-err').textContent = t; };
    if (!okTime(ed.time)) return err('Уақытын қой.');
    if (!ed.days.length) return err('Кемінде бір күн таңда.');
    if (ed.kind === 'todo' && !ed.title.trim()) return err('Істің атауын жаз.');
    if (ed.kind === 'news') { if (!ed.topic.trim()) return err('Тақырыбын жаз.'); ed.title = ed.topic; }
    if (!save({ ...ed, on: true })) return err('Сақталмады: 30 істен артық қоюға болмайды.');
    ed = null; render();
  }
  function render() {
    if (pane.hidden) return;
    if (A) { try { status = JSON.parse(A.routineStatus()); } catch (e) {} }
    if (ed) renderEdit(); else renderList();
  }

  pane.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
  pane.addEventListener('input', (e) => {
    if (e.target.id === 'rt-topic') pane.querySelectorAll('[data-set="topic"]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === e.target.value)));
  });
  pane.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset, by = (id) => read().find((x) => x.id === id);
    if (d.newR) edit({ kind: d.newR });
    else if ('rAdd' in d) { pane.querySelector('.rt-wrap').innerHTML = `<div class="rt-head"><button type="button" class="icon-btn" data-r-back aria-label="Артқа">${svg('<path d="M15 5l-7 7 7 7"/>')}</button><h3>Не қосамыз?</h3></div>${tiles()}`; }
    else if ('rBack' in d) { ed = null; render(); }
    else if (d.rEdit) edit(by(d.rEdit));
    else if (d.rSw) { const x = by(d.rSw); save({ ...x, on: !x.on }); }
    else if ('rNotif' in d) { A.askNotify(); setTimeout(render, 2500); }
    else if (d.rDay) { const n = +d.rDay; ed.days = ed.days.includes(n) ? ed.days.filter((x) => x !== n) : [...ed.days, n].sort(); b.setAttribute('aria-pressed', String(ed.days.includes(n))); }
    else if (d.set) {
      ed[d.set] = d.v;
      if (d.set === 'topic') document.getElementById('rt-topic').value = d.v;
      b.parentNode.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    }
    else if ('rTest' in d) { A.routineTest(ed.id); b.textContent = 'Хабарландыруды қара'; }
    else if ('rDel' in d) { const id = ed.id; ed = null; remove(id); }
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !ed) render(); });

  window.groowinRoutines = {
    render, read, save, remove, geocode, route, edit, MODE,
    // Хабарландырудан ашылды: сол істі көрсетеміз
    show(id) { ed = null; openNews = id; render(); const el = pane.querySelector(`[data-rid="${CSS.escape(id)}"]`); if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('hit'); } },
    text: () => read().map((x, i) => `${i + 1}. ${x.time} ${x.title} (${KIND[x.kind].name}; ${subOf(x)}${x.on ? '' : '; өшірулі'})`).join('\n'),
  };
  // Телефондағы тізім мен беттегі тізім бірдей болсын
  if (A) {
    if (localStorage.getItem(KEY) == null) { const n = parse(A.routines()); if (n.length) localStorage.setItem(KEY, JSON.stringify(n)); }
    push();
  }
})();
