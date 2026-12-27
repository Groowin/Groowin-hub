/*
  «Қалада»: Орал, Алматы, Астана шаралары («Күнделікті» ішіндегі бет + Маэстро карточкасы).
  Дерек events функциясынан келеді, осы құрылғыда сақталады: желі болмаса да соңғы тізім көрінеді.
  «Барамын» басылса, телефон бір күн бұрын 18:00-де және сол күні ескертеді (Alarms.kt).
*/
(function () {
  const pane = document.getElementById('m-day');
  if (!pane) return;
  const API = 'https://okgphzubuldtdzsfqkap.supabase.co/functions/v1/events';
  const KEY = 'groowin-events', GO = 'groowin-events-go', CITY = 'groowin-events-city';
  const A = window.GroowinApp && window.GroowinApp.setAlarm ? window.GroowinApp : window.groowinPush ? window.groowinPush.bridge() : null;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const get = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const TICKET = svg('<path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h13A1.5 1.5 0 0 1 20 8.5v1.8a1.8 1.8 0 0 0 0 3.4v1.8a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 15.5v-1.8a1.8 1.8 0 0 0 0-3.4zM14 7v2M14 11v2M14 15v2"/>');
  const BACK = svg('<path d="M15 5l-7 7 7 7"/>');
  const CITIES = { oral: 'Орал', almaty: 'Алматы', astana: 'Астана' };
  const CAT = { concert: 'Концерт', theatre: 'Театр', fest: 'Фестиваль', holiday: 'Мереке', sport: 'Спорт', kids: 'Балаларға', expo: 'Көрме', standup: 'Стендап', cinema: 'Кино', game: 'Квиз, ойын', party: 'Кеш', class: 'Мастер-класс', tour: 'Экскурсия', other: 'Басқа' };
  const MON = ['қаңтар', 'ақпан', 'наурыз', 'сәуір', 'мамыр', 'маусым', 'шілде', 'тамыз', 'қыркүйек', 'қазан', 'қараша', 'желтоқсан'];
  const WD = ['Жексенбі', 'Дүйсенбі', 'Сейсенбі', 'Сәрсенбі', 'Бейсенбі', 'Жұма', 'Сенбі'];

  const two = (n) => String(n).padStart(2, '0');
  const iso = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  const plus = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
  const date = (s) => new Date(s + 'T00:00:00');
  const short = (s) => { const d = date(s); return `${d.getDate()} ${MON[d.getMonth()]}`; };
  const head = (s) => (s === plus(0) ? 'Бүгін, ' : s === plus(1) ? 'Ертең, ' : WD[date(s).getDay()] + ', ') + short(s) + (s.slice(0, 4) !== plus(0).slice(0, 4) && s > plus(60) ? ' ' + s.slice(0, 4) : '');
  const money = (p) => (p === 0 ? 'тегін' : p > 0 ? String(p).replace(/\B(?=(\d{3})+$)/g, '\u00a0') + '\u00a0₸ бастап' : '');
  // Жақын демалыс: осы аптаның сенбі-жексенбісі (жексенбіде тек сол күні)
  const weekend = () => { const w = new Date().getDay(); return w === 0 ? [plus(0)] : [plus(6 - w), plus(7 - w)]; };

  /* ---------- Дерек ---------- */
  const known = {};
  const seen = (l) => { l.forEach((e) => { known[e.id] = e; }); return l; };
  // Өткені көрінбейді; бүгінгі шара басталғаннан кейін бір сағат тұрады
  const live = (l) => { const t = plus(0), h = new Date(Date.now() - 3600e3), was = iso(h) === t ? `${two(h.getHours())}:${two(h.getMinutes())}` : ''; return (l || []).filter((e) => e && (e.day > t || (e.day === t && (!e.time || e.time >= was)))); };
  function city() {
    const c = get(CITY, '');
    if (CITIES[c]) return c;
    const n = String((window.groowinCity ? window.groowinCity().city : '') || '').toLowerCase();
    return /алматы/.test(n) ? 'almaty' : /астана|нұр-сұлтан/.test(n) ? 'astana' : 'oral';
  }
  const tellCity = () => { try { if (window.GroowinApp && window.GroowinApp.setWidget) window.GroowinApp.setWidget('evcity', JSON.stringify({ city: city() })); } catch (e) {} };
  async function call(body, token) {
    const r = await fetch(API, { method: 'POST', signal: AbortSignal.timeout(30000), headers: { 'Content-Type': 'application/json', ...(token ? { 'x-hub-token': token } : {}) }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Сервер жауап бермеді');
    return d;
  }
  const wait = {};
  function load(c, force) {
    const old = get(KEY, {})[c];
    if (!force && old && Date.now() - old.t < 3600e3 && Date.now() >= old.t) return Promise.resolve(seen(live(old.items)));
    if (!wait[c]) wait[c] = call({ op: 'list', city: c }).then((d) => {
      const all = get(KEY, {}); all[c] = { t: Date.now(), items: d.items }; put(KEY, all);
      moved(c, d.items);
      return seen(live(d.items));
    }).finally(() => { delete wait[c]; });
    return wait[c];
  }
  const cached = (c) => seen(live((get(KEY, {})[c] || {}).items));

  /* ---------- Барамын ---------- */
  const going = () => { const g = get(GO, {}); return Object.fromEntries(Object.entries(g).filter(([, e]) => e && e.day >= plus(0))); };
  // Екі ескерту: бір күн бұрын 18:00, сол күні 09:00 (ерте басталса, 2 сағат бұрын; 09:00 өтіп кетсе, 1 сағат бұрын)
  function times(e) {
    const at = (day, t) => new Date(`${day}T${t}:00`), now = Date.now();
    const prev = at(e.day, '18:00'); prev.setDate(prev.getDate() - 1);
    const start = e.time ? at(e.day, e.time) : null;
    let same = at(e.day, '09:00');
    if (start && start - same < 2 * 3600e3) same = new Date(start - 2 * 3600e3);
    if (same <= now && start) same = new Date(start - 3600e3);
    return [prev > now ? prev : null, same > now ? same : null];
  }
  const stamp = (d) => `${iso(d)} ${two(d.getHours())}:${two(d.getMinutes())}`;
  function unset(id) { if (A) [0, 1].forEach((n) => { try { A.cancelAlarm(`ev-${id}-${n}`); } catch (e) {} }); }
  function ring(e) {
    if (!A) return null;
    unset(e.id);
    let r = null;
    times(e).forEach((t, n) => {
      if (!t) return;
      const day = iso(t) === e.day ? 'Бүгін' : 'Ертең';
      try { r = JSON.parse(A.setAlarm(JSON.stringify({ id: `ev-${e.id}-${n}`, title: `${day}${e.time ? ' ' + e.time : ''}: ${e.title}`.slice(0, 118), text: [e.place, CITIES[e.city] || ''].filter(Boolean).join(', '), at: stamp(t) }))); } catch (er) {}
    });
    return r;
  }
  // Ұйымдастырушы күнін не сағатын ауыстырса, ескерту де ауысады
  function moved(c, items) {
    const g = going(); let ch = false;
    items.forEach((e) => { const o = g[e.id]; if (o && (o.day !== e.day || o.time !== e.time || o.place !== e.place)) { g[e.id] = { ...e, city: c }; ring(g[e.id]); ch = true; } });
    if (ch) put(GO, g);
  }
  let msg = '';
  function toggle(id) {
    const g = going(), e = g[id] || known[id];
    if (!e) return;
    if (g[id]) { delete g[id]; unset(id); msg = 'Ескерту алынды.'; }
    else {
      g[id] = { id: e.id, title: e.title, day: e.day, time: e.time, place: e.place, cat: e.cat, city: e.city || view.city };
      const r = ring(g[id]), t = times(e).filter(Boolean);
      if (!A) msg = window.groowinPush ? 'Белгіленді. Ескерту келуі үшін: Профиль → Хабарландыру.' : 'Белгіленді. Ескерту телефондағы Groowin қосымшасында ғана келеді.';
      else if (!t.length) msg = 'Белгіленді. Шара бүгін, бөлек ескерту болмайды.';
      else if (!r || !r.ok) msg = 'Белгіленді, бірақ ескерту қойылмады.';
      else if (r.notif === false) { msg = 'Хабарландыруға рұқсат берсең, ескертемін.'; try { A.askNotify(); } catch (er) {} }
      else msg = `Ескертемін: ${t.map((x) => `${short(iso(x))} ${two(x.getHours())}:${two(x.getMinutes())}`).join(' және ')}.`;
    }
    put(GO, g);
    document.dispatchEvent(new CustomEvent('groowin:local'));
    document.querySelectorAll(`[data-ev-go="${CSS.escape(id)}"]`).forEach((b) => { const on = !!g[id]; b.setAttribute('aria-pressed', String(on)); b.textContent = on ? 'Барамын ✓' : 'Барамын'; });
    return !!g[id];
  }

  /* ---------- Көрініс ---------- */
  const view = { on: false, city: 'oral', f: 'all', n: 30, add: false, busy: false, err: '' };
  const admin = () => window.groowinGate && window.groowinGate.role() === 'admin';
  function row(e, g, day) {
    const meta = [CAT[e.cat], money(e.price)].filter(Boolean).join(', ');
    if (e.cat === 'holiday') return `<li class="ev ev-day"><span class="ev-time"></span><span class="ev-txt"><b>${esc(e.title)}</b><small>Мереке</small></span></li>`;
    return `<li class="ev"><span class="ev-time">${esc(e.time || '')}</span><span class="ev-txt">${day ? `<small class="ev-when">${esc(head(e.day))}</small>` : ''}<b>${esc(e.title)}</b>${e.place ? `<small>${esc(e.place)}</small>` : ''}<span class="ev-do"><small>${esc(meta)}</small><button type="button" class="ev-go" data-ev-go="${esc(e.id)}" aria-pressed="${!!g[e.id]}" aria-label="${esc(e.title)}: барамын">${g[e.id] ? 'Барамын ✓' : 'Барамын'}</button>${e.own && !day && admin() ? `<button type="button" class="ev-x" data-ev-del="${esc(e.id)}">Өшіру</button>` : ''}</span></span></li>`;
  }
  const pick = (l, f) => (f === 'all' ? l : f === 'wk' ? l.filter((e) => weekend().includes(e.day)) : f === 'free' ? l.filter((e) => e.price === 0) : l.filter((e) => e.cat === f));
  const chip = (k, v, t, on) => `<button type="button" class="rt-chip" data-ev-${k}="${v}" aria-pressed="${on}">${t}</button>`;
  function listHtml() {
    const all = cached(view.city), g = going();
    const l = pick(all, view.f), cut = l.slice(0, view.n);
    if (!l.length) return view.busy ? '<p class="ev-none">Шаралар жүктеліп жатыр…</p>'
      : `<p class="ev-none">${view.err ? esc(view.err) + ' <button type="button" class="conn-link" data-ev-again>Қайталау</button>' : view.f === 'all' ? 'Әзірге жарияланған шара жоқ. Шықса, осында көрінеді.' : 'Мұндай шара әзірге жоқ.'}</p>`;
    let day = '', out = '';
    cut.forEach((e) => { if (e.day !== day) { out += `${day ? '</ul>' : ''}<h4 class="ev-h">${esc(head(e.day))}</h4><ul class="ev-list">`; day = e.day; } out += row(e, g); });
    return out + '</ul>' + (l.length > cut.length ? `<button type="button" class="btn ev-more" data-ev-more>Тағы ${l.length - cut.length} шара</button>` : '');
  }
  function filters() {
    const all = cached(view.city), has = new Set(all.map((e) => e.cat));
    if (view.f !== 'all' && !pick(all, view.f).length) view.f = 'all';
    const f = [['all', 'Бәрі'], ...(pick(all, 'wk').length ? [['wk', 'Демалыста']] : []), ...(pick(all, 'free').length ? [['free', 'Тегін']] : []), ...Object.entries(CAT).filter(([k]) => has.has(k))];
    return f.length > 2 ? f.map(([k, t]) => chip('f', k, t, view.f === k)).join('') : '';
  }
  function mine() {
    const l = Object.values(going()).sort((a, b) => (a.day + a.time < b.day + b.time ? -1 : 1)), g = going();
    return l.length ? `<h4 class="ev-h">Баратының</h4><ul class="ev-list ev-mine">${l.map((e) => row(e, g, true)).join('')}</ul>` : '';
  }
  function draw() {
    if (!view.on) return;
    const sc = pane.querySelector('.rt-scroll'), top = sc && pane.querySelector('.ev-page') ? sc.scrollTop : 0;
    const strip = pane.querySelector('.ev-filters'), left = strip ? strip.scrollLeft : 0;
    pane.innerHTML = `<div class="rt-scroll"><div class="rt-wrap ev-page">
      <div class="rt-head"><button type="button" class="icon-btn" data-ev-back aria-label="Артқа">${BACK}</button><h3>Қалада</h3>${admin() ? '<button type="button" class="btn ev-plus" data-ev-add>Шара қосу</button>' : ''}</div>
      <div class="rt-chips ev-cities" role="group" aria-label="Қала">${Object.entries(CITIES).map(([k, t]) => chip('city', k, t, view.city === k)).join('')}</div>
      <div class="ev-filters" role="group" aria-label="Түрі">${filters()}</div>
      <div class="ev-mybox">${mine()}</div>
      ${listHtml()}
      <p class="ev-say" role="status"></p>
    </div></div>`;
    pane.querySelector('.rt-scroll').scrollTop = top;
    pane.querySelector('.ev-filters').scrollLeft = left;
    say(pane);
  }
  // Хабар экранның төменгі жағында бірнеше секунд тұрады
  let sayT = 0;
  function say(box) {
    const s = box && box.querySelector('.ev-say');
    if (s && msg) { s.textContent = msg; clearTimeout(sayT); sayT = setTimeout(() => { s.textContent = ''; }, 7000); }
    msg = '';
  }
  function form(err) {
    const o = Object.entries(CAT).filter(([k]) => k !== 'holiday').map(([k, t]) => `<option value="${k}">${t}</option>`).join('');
    pane.innerHTML = `<div class="rt-scroll"><form class="rt-wrap rt-form ev-page" id="ev-form" novalidate>
      <div class="rt-head"><button type="button" class="icon-btn" data-ev-back aria-label="Артқа">${BACK}</button><h3>Шара қосу</h3></div>
      <div class="rt-f"><label for="ev-title">Атауы</label><input id="ev-title" type="text" maxlength="160" placeholder="Орталық алаңдағы концерт"></div>
      <div class="ev-two"><div class="rt-f"><label for="ev-city">Қаласы</label><select id="ev-city">${Object.entries(CITIES).map(([k, t]) => `<option value="${k}"${k === view.city ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
      <div class="rt-f"><label for="ev-cat">Түрі</label><select id="ev-cat">${o}</select></div>
      <div class="rt-f"><label for="ev-day">Күні</label><input id="ev-day" type="date" min="${plus(0)}"></div>
      <div class="rt-f"><label for="ev-time">Сағаты</label><input id="ev-time" type="time"></div></div>
      <div class="rt-f"><label for="ev-place">Орны</label><input id="ev-place" type="text" maxlength="140" placeholder="Орталық алаң"></div>
      <div class="rt-f"><label for="ev-price">Бағасы, ₸</label><input id="ev-price" type="number" inputmode="numeric" min="0" placeholder="Тегін болса, 0"></div>
      <p class="rt-hint rt-bad" id="ev-err" role="alert">${esc(err || '')}</p>
      <div class="rt-acts"><button type="submit" class="btn btn-ink">Қосу</button></div></form></div>`;
  }
  async function refresh(force) {
    const c = view.city;
    view.busy = true; view.err = '';
    try { await load(c, force); } catch (e) { view.err = cached(c).length ? '' : 'Шаралар жүктелмеді: интернетті тексер.'; }
    view.busy = false;
    if (view.on && !view.add && view.city === c && !pane.hidden) draw();
  }
  function open(c) {
    view.on = true; view.add = false; view.city = CITIES[c] ? c : city(); view.f = 'all'; view.n = 30; view.busy = !cached(view.city).length;
    draw(); refresh();
  }
  function close() { view.on = false; view.add = false; if (window.groowinRoutines) window.groowinRoutines.render(); }

  pane.addEventListener('submit', async (e) => {
    if (e.target.id !== 'ev-form') return;
    e.preventDefault(); e.stopImmediatePropagation();
    const v = (k) => document.getElementById('ev-' + k).value.trim(), btn = e.target.querySelector('[type="submit"]'), err = (t) => { document.getElementById('ev-err').textContent = t; };
    const b = { op: 'add', title: v('title'), city: v('city'), cat: v('cat'), day: v('day'), time: v('time'), place: v('place'), price: v('price') === '' ? null : Number(v('price')) };
    if (b.title.length < 3) return err('Атауын жаз.');
    if (!b.day) return err('Күнін қой.');
    btn.disabled = true; err('');
    try {
      await call(b, await window.groowinGate.token());
      view.add = false; view.city = b.city; view.f = 'all'; msg = 'Шара қосылды.'; view.busy = true;
      draw(); await refresh(true);
    } catch (x) { btn.disabled = false; err(x.message); }
  }, true);
  document.addEventListener('click', async (e) => {
    const b = e.target.closest && e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.evGo) {
      const my = pane.contains(b) && pane.querySelector('.ev-mybox');
      toggle(d.evGo);
      if (!my) return say(b.closest('.m-ev'));
      // «Баратының» жоғарыда өседі: саусақ астындағы қатар орнынан жылжымасын
      const sc = pane.querySelector('.rt-scroll'), h = my.offsetHeight, inside = my.contains(b);
      my.innerHTML = mine();
      if (!inside) sc.scrollTop += my.offsetHeight - h;
      return say(pane);
    }
    if (!pane.contains(b)) return;
    if ('evOpen' in d) open();
    else if ('evBack' in d) { if (view.add) { view.add = false; draw(); } else close(); }
    else if (d.evCity) { put(CITY, d.evCity); tellCity(); open(d.evCity); }
    else if (d.evF) { view.f = d.evF; view.n = 30; draw(); }
    else if ('evMore' in d) { view.n += 40; draw(); }
    else if ('evAgain' in d) { view.busy = true; view.err = ''; draw(); refresh(true); }
    else if ('evAdd' in d) { view.add = true; form(); }
    else if (d.evDel) {
      if (d.sure !== '1') { d.sure = '1'; b.textContent = 'Өшірейін бе?'; return; }
      b.disabled = true;
      try { await call({ op: 'del', id: d.evDel }, await window.groowinGate.token()); unset(d.evDel); const g = going(); delete g[d.evDel]; put(GO, g); msg = 'Шара өшірілді.'; await refresh(true); } catch (x) { msg = x.message; draw(); }
    }
  });

  window.groowinEvents = {
    get on() { return view.on; },
    // «Күнделікті» қайта салынғанда: ашық тұрған бет сол күйінде қалады
    render() { if (view.add && document.getElementById('ev-form')) return; if (view.add) form(); else draw(); },
    entry() {
      if (!cached(city()).length && !this.asked) { this.asked = true; load(city()).then(() => { const b = pane.querySelector('[data-ev-open]'); if (b) b.outerHTML = this.entry(); }, () => {}); }
      const c = city(), l = cached(c), w = pick(l, 'wk').filter((e) => e.cat !== 'holiday').length, nx = l[0];
      const sub = w ? `${CITIES[c]}: демалыста ${w} шара` : nx ? `${CITIES[c]}, ${short(nx.day)}: ${nx.title}` : 'Концерт, театр, мереке, спорт';
      return `<button type="button" class="ev-entry" data-ev-open><span class="rt-ic">${TICKET}</span><span class="rt-txt"><b>Қалада</b><small>${esc(sub)}</small></span>${svg('<path d="M9 5l7 7-7 7"/>')}</button>`;
    },
    CITIES, city, going,
    // Синхрон (sync.js): басқа құрылғыда белгіленгенге осы телефонда да ескерту қойылады
    adopt(g) {
      const old = going();
      Object.keys(old).forEach((id) => { if (!g[id]) unset(id); });
      put(GO, g);
      Object.values(going()).forEach((e) => { const o = old[e.id]; if (!o || o.day !== e.day || o.time !== e.time) ring(e); });
      if (view.on && !view.add && !pane.hidden) draw();
    },
    /** Маэстро құралы: қала, мерзім, түрі бойынша іздеу */
    async find(a) {
      const n = String((a && a.city) || '').toLowerCase();
      const c = /алмат/.test(n) ? 'almaty' : /астан/.test(n) ? 'astana' : /орал|уральск/.test(n) ? 'oral' : n ? '' : city();
      if (!c) return { error: 'Әзірге тек Орал, Алматы, Астана шаралары бар' };
      const all = await load(c).catch(() => cached(c)), w = String((a && a.when) || '');
      const to = w === 'today' ? plus(0) : w === 'week' ? plus(7) : w === 'month' ? plus(31) : '9999', day = /^\d{4}-\d\d-\d\d$/.test(w) ? w : '';
      let l = all.filter((e) => (day ? e.day === day : w === 'weekend' ? weekend().includes(e.day) : w === 'tomorrow' ? e.day === plus(1) : e.day <= to));
      if (a && CAT[a.cat]) l = l.filter((e) => e.cat === a.cat);
      const q = String((a && a.query) || '').toLowerCase().trim();
      if (q) l = l.filter((e) => (e.title + ' ' + e.place).toLowerCase().includes(q));
      // Бір түрі тізімді толтырып тастамасын: әр түрінен кезекпен, мастер-класс пен экскурсия соңында
      if (!(a && a.cat) && !q) {
        const by = {}; l.forEach((e) => (by[e.cat] = by[e.cat] || []).push(e));
        const ks = Object.keys(CAT).filter((k) => by[k]), late = ks.filter((k) => /^(class|tour|game)$/.test(k)), out = [];
        for (const g of [ks.filter((k) => !late.includes(k)), late]) for (let i = 0; g.some((k) => by[k][i]); i++) g.forEach((k) => { if (by[k][i]) out.push(by[k][i]); });
        l = out;
      }
      return { city: CITIES[c], total: l.length, items: l.map((e) => ({ ...e, city: c })) };
    },
    card(a) {
      const l = seen((a.items || []).filter((e) => e && e.id && e.day).sort((x, y) => (x.day + x.time < y.day + y.time ? -1 : 1))), g = going();
      return l.length ? `<div class="m-ev"><ul class="ev-list">${l.map((e) => (e.day < plus(0) ? row(e, g, true).replace('<button type="button" class="ev-go"', '<button type="button" class="ev-go" disabled') : row(e, g, true))).join('')}</ul><p class="ev-say" role="status"></p></div>` : '';
    },
    brief: (e) => [head(e.day), e.time, e.title, e.place, money(e.price)].filter(Boolean).join('; '),
    text: () => Object.values(going()).sort((x, y) => (x.day < y.day ? -1 : 1)).map((e) => `${e.day} ${e.time} ${e.title}`).join('; '),
  };
  tellCity();
  // «Күнделікті» ашылмай тұрып та барамын деген шараның күні тексеріледі
  if (Object.keys(going()).length) setTimeout(() => { new Set(Object.values(going()).map((e) => e.city)).forEach((c) => { if (CITIES[c]) load(c).catch(() => {}); }); }, 6000);
})();
