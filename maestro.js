/*
  Маэстро: Groowin ішіндегі ЖИ-агент.
  - Бәрін біледі: жобалар, зертханалар (search-index.js), жаңалықтар, соңғы ашқандар, жоспар.
  - Әрекет жасайды: жобаны/бетті ашады, сабақ режимін ұсынады, жоспарға қосады, тақырыпты ауыстырады.
  - Модель серверде (Supabase Edge Function «maestro»), кілттер клиентте жоқ.
    Жаңа модель (мысалы Newmatron) сервердегі MAESTRO_URL / MAESTRO_KEY / MAESTRO_MODEL арқылы қосылады.
*/
(function () {
  const ENDPOINT = 'https://okgphzubuldtdzsfqkap.supabase.co/functions/v1/maestro';
  const RESEARCH = 'https://okgphzubuldtdzsfqkap.supabase.co/functions/v1/research';
  const CHAT_KEY = 'groowin-maestro';
  const PLAN_KEY = 'groowin-plan';
  const DEV_KEY = 'groowin-device';
  const CHAT_MAX = 30;

  const projects = window.GROOWIN_PROJECTS || [];
  const pages = window.GROOWIN_INDEX || [];
  const byId = (id) => projects.find((p) => p.id === id);
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  };
  const dlg = $('maestro');
  if (!dlg) return;

  function device() {
    let id = store.get(DEV_KEY, '');
    if (!/^[A-Za-z0-9-]{16,64}$/.test(id)) {
      id = (crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''));
      store.set(DEV_KEY, id);
    }
    return id;
  }

  // Жобаларым мен жоспар: plans.js
  const plan = window.groowinPlan;

  /* ---------- Есте сақтау: Маэстро қолданушы туралы біртіндеп үйренеді ---------- */
  const MEM_KEY = 'groowin-memory';
  const memory = {
    all: () => store.get(MEM_KEY, []).filter((m) => m && m.fact),
    read() { return this.all().filter((m) => !m.gone); },
    // Ұмытылған дерек белгісі (gone) сақталады: әйтпесе басқа құрылғыдан синхронмен қайтып келеді
    write(list) { store.set(MEM_KEY, [...list.filter((m) => m.gone).slice(-40), ...list.filter((m) => !m.gone).slice(-60)]); document.dispatchEvent(new CustomEvent('groowin:change')); renderMemory(); },
    add(fact) {
      fact = String(fact || '').trim().slice(0, 160);
      if (!fact) return null;
      const same = (m) => m.fact.toLowerCase() === fact.toLowerCase();
      if (this.read().some(same)) return null;
      const list = this.all().filter((m) => !same(m));
      const m = { id: Date.now().toString(36), fact, at: Date.now() };
      this.write([...list, m]);
      return m;
    },
    remove(id) { this.write(this.all().map((m) => (m.id === id ? { ...m, gone: true, at: Date.now() } : m))); },
  };
  window.groowinMemory = memory;

  /* ---------- Уақыт: тәулік бөлігі, сабақ күні ---------- */
  function daypart(d = new Date()) {
    const h = d.getHours();
    return h < 5 ? 'түн' : h < 12 ? 'таң' : h < 17 ? 'күндіз' : h < 22 ? 'кеш' : 'түн';
  }
  function greeting() {
    const p = daypart();
    return p === 'таң' ? 'Қайырлы таң' : p === 'күндіз' ? 'Сәлем' : p === 'кеш' ? 'Кеш жарық' : 'Сәлем';
  }
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  /* ---------- Контекст: Маэстро не біледі ---------- */

  const decode = (u) => { try { return decodeURI(u); } catch (e) { return u; } };
  // PhysicsLab зертханасы контексте қысқа кодпен беріледі: 77 толық сілтеме контексті толтырып жібереді
  const short = (x) => { const h = x.url.split('/PhysicsLab.html#')[1]; return h ? 'lab:' + h : decode(x.url); };
  // Модель тек осы тізімдегі мекенжайларды аша алады
  function knownUrls() {
    const m = new Map();
    projects.forEach((p) => { if (p.url) m.set(p.url, { url: p.url, title: p.title, project: p.id, hint: p.desc }); });
    pages.forEach((x) => { m.set(decode(x.url), x); m.set(x.url, x); m.set(short(x), x); });
    return m;
  }

  /* Қосылымдар: бір доменде (groowin.github.io) тұрған басқа жобалардың деректері.
     Тек қолданушы өзі қосқанда оқылады, ЖИ-ге жеке жазбалар емес, тек қорытынды жіберіледі. */
  const conn = {
    read: () => ({ unem: true, wiki: true, weather: true, ...store.get('groowin-conn', {}) }),
    on: (k) => !!conn.read()[k],
    toggle(k) { const c = conn.read(); c[k] = !c[k]; store.set('groowin-conn', c); },
  };
  const UNEM_CAT = { food: 'Тамақ', transport: 'Көлік', subs: 'Жазылымдар', telecom: 'Байланыс', shop: 'Сатып алу', health: 'Денсаулық', edu: 'Білім', home: 'Үй', fun: 'Көңіл-көтеру', transfer: 'Аударым', other: 'Басқа', cafe: 'Кафе', beauty: 'Сұлулық', sport: 'Спорт', kids: 'Балалар', pets: 'Жануарлар', gifts: 'Сыйлық', travel: 'Саяхат' };
  function unemData() {
    try {
      const tx = JSON.parse(localStorage.getItem('aq.v1.tx') || '[]');
      const set = JSON.parse(localStorage.getItem('aq.v1.settings') || '{}');
      return Array.isArray(tx) ? { tx: tx.filter((t) => t && !t.demo && isFinite(t.amount) && t.ts), set } : null;
    } catch (e) { return null; }
  }
  function unemSummary() {
    const d = unemData();
    if (!d || !d.tx.length) return 'Үнем қосылған, бірақ бұл құрылғыда әзірге жазба жоқ.';
    const tg = (n) => new Intl.NumberFormat('ru-RU').format(Math.round(n)) + ' ₸';
    const now = new Date();
    const y = now.getFullYear(), m = now.getMonth();
    const d0 = new Date(now); d0.setHours(0, 0, 0, 0);
    const inM = (t, yy, mm) => { const x = new Date(t.ts); return x.getFullYear() === yy && x.getMonth() === mm; };
    const spend = d.tx.filter((t) => t.type === 'out' && t.cat !== 'transfer');
    const month = spend.filter((t) => inM(t, y, m));
    const pm = new Date(y, m - 1, 1);
    const prev = spend.filter((t) => inM(t, pm.getFullYear(), pm.getMonth()) && new Date(t.ts).getDate() <= now.getDate());
    const sum = (a) => a.reduce((s, t) => s + Number(t.amount), 0);
    const by = {};
    month.forEach((t) => { by[t.cat] = (by[t.cat] || 0) + Number(t.amount); });
    const top = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${UNEM_CAT[k] || (d.set.custom || []).find((c) => c.k === k)?.n || 'Басқа'} ${tg(v)}`);
    const L = [];
    L.push(`Осы айда жұмсалғаны: ${tg(sum(month))} (${month.length} жазба); өткен айдың осы күніне дейін: ${tg(sum(prev))}.`);
    L.push(`Бүгін: ${tg(sum(spend.filter((t) => t.ts >= d0.getTime())))}; соңғы 7 күн: ${tg(sum(spend.filter((t) => t.ts >= d0.getTime() - 6 * 864e5)))}.`);
    if (top.length) L.push(`Ең көп кеткен санаттар: ${top.join(', ')}.`);
    const inc = sum(d.tx.filter((t) => t.type === 'in' && inM(t, y, m)));
    if (inc) L.push(`Осы айғы кіріс: ${tg(inc)}.`);
    const b = Number(d.set.budget) || 0;
    if (b) L.push(`Айлық бюджет: ${tg(b)}, жұмсалғаны ${Math.round((100 * sum(month)) / b)}%, қалғаны ${tg(b - sum(month))}.`);
    if (d.set.goal && d.set.goal.amount) L.push(`Жинақ мақсаты: «${d.set.goal.name}» — ${tg(d.set.goal.amount)}${d.set.goal.date ? ', мерзімі ' + d.set.goal.date : ''}.`);
    return L.join('\n');
  }
  window.groowinConn = conn;

  /* Уикипедия қосылымы: сұраққа қатысты қысқа үзінді (қазақша, болмаса орысша). Кілт керек емес. */
  async function wikiFor(q) {
    q = String(q || '').replace(/[«»"?!.,:;()]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!conn.on('wiki') || q.length < 10 || !navigator.onLine) return '';
    const one = async (lang) => {
      const u = `https://${lang}.wikipedia.org/w/api.php?` + new URLSearchParams({ action: 'query', generator: 'search', gsrsearch: q, gsrlimit: '2', prop: 'extracts', exintro: '1', explaintext: '1', exchars: '700', format: 'json', origin: '*' });
      const d = await (await fetch(u)).json();
      return Object.values((d.query && d.query.pages) || {}).sort((a, b) => a.index - b.index)
        .filter((p) => p.extract).map((p) => `«${p.title}» (${lang}): ${p.extract.replace(/\s+/g, ' ')}`);
    };
    try {
      const run = (async () => { let r = await one('kk'); if (!r.length) r = await one('ru'); return r.join('\n'); })();
      return await Promise.race([run, new Promise((res) => setTimeout(() => res(''), 3000))]);
    } catch (e) { return ''; }
  }
  /* ---------- Ауа райы (Open-Meteo, кілтсіз) ---------- */
  const WX_KEY = 'groowin-weather';
  const WMO = (c) => c === 0 ? 'ашық ☀️' : c <= 2 ? 'аздап бұлтты 🌤' : c === 3 ? 'бұлтты ☁️' : c <= 48 ? 'тұман 🌫' : c <= 57 ? 'сіркіреме 🌦' : c <= 67 ? 'жаңбыр 🌧' : c <= 77 ? 'қар ❄️' : c <= 82 ? 'нөсер жаңбыр 🌧' : c <= 86 ? 'қар жауады 🌨' : 'найзағай ⛈';
  // Таңғы хабарлама (Android) ауа райын осы қала бойынша алады
  function pushGeo() {
    try {
      const g = wx.read();
      if (window.GroowinApp && window.GroowinApp.setWidget && g.lat) window.GroowinApp.setWidget('geo', JSON.stringify({ lat: g.lat, lon: g.lon, city: g.city }));
    } catch (e) {}
  }
  const wx = {
    // Әдепкі қала: Орал (профильден не Маэстроға айтып ауыстыруға болады)
    read: () => { const w = store.get(WX_KEY, {}); return w.lat ? w : { city: 'Орал', lat: 51.2333, lon: 51.3667, country: 'Қазақстан', ...w }; },
    async geo(city) {
      const u = 'https://geocoding-api.open-meteo.com/v1/search?' + new URLSearchParams({ name: city, count: '1', language: 'ru', format: 'json' });
      const r = await fetch(u, { signal: AbortSignal.timeout(5000) }).then((x) => x.json());
      const g = r && r.results && r.results[0];
      if (!g) throw new Error('Қала табылмады: ' + city);
      return { city: g.name, lat: g.latitude, lon: g.longitude, country: g.country || '' };
    },
    async setCity(city) {
      const g = await wx.geo(cut(city, 60));
      store.set(WX_KEY, { ...g });
      pushGeo();
      await wx.load(true);
      renderConn();
      return g;
    },
    async fetch(g, days) {
      const u = 'https://api.open-meteo.com/v1/forecast?' + new URLSearchParams({
        latitude: g.lat, longitude: g.lon, timezone: 'auto', forecast_days: String(days),
        current: 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m,precipitation',
        daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset',
      });
      return fetch(u, { signal: AbortSignal.timeout(6000) }).then((x) => x.json());
    },
    // 1 сағаттық кэш
    async load(force) {
      const w = wx.read();
      if (!w.lat) return null;
      if (!force && w.data && Date.now() - w.at < 3600e3) return w;
      const data = await wx.fetch(w, 3);
      if (!data || !data.daily) return w.data ? w : null;
      const n = { ...w, data, at: Date.now() };
      store.set(WX_KEY, n);
      return n;
    },
    text(w, days = 3) {
      if (!w || !w.data || !w.data.daily) return '';
      const c = w.data.current || {}, d = w.data.daily;
      const L = [`${w.city}: қазір ${Math.round(c.temperature_2m)}°C (сезілуі ${Math.round(c.apparent_temperature)}°C), ${WMO(c.weather_code)}, жел ${Math.round(c.wind_speed_10m)} км/сағ.`];
      (d.time || []).slice(0, days).forEach((t, i) => L.push(`${t}: ${Math.round(d.temperature_2m_min[i])}…${Math.round(d.temperature_2m_max[i])}°C, ${WMO(d.weather_code[i])}, жауын ықтималдығы ${d.precipitation_probability_max[i] ?? '?'}%`));
      return L.join('\n');
    },
  };

  /* ---------- Ескерткіштер (Android: нақты уақытта хабарландыру) ---------- */
  const alarms = {
    // Android көпірі, iPhone-да үй экранындағы хаб (push.js)
    app: () => (window.GroowinApp && window.GroowinApp.setAlarm ? window.GroowinApp : window.groowinPush ? window.groowinPush.bridge() : null),
    can() { return !!this.app(); },
    // en-* — Groowin English-тің күнделікті еске салуы: Маэстро тізіміне кірмейді
    list() { try { const d = JSON.parse(this.app().alarms()); d.alarms = (d.alarms || []).filter((x) => !/^(en-\d|test|ck\w+)$/.test(x.id)); return d; } catch (e) { return null; } },
    set(a) { try { return JSON.parse(this.app().setAlarm(JSON.stringify(a))); } catch (e) { return { ok: false, error: e.message }; } },
    cancel(id) { try { this.app().cancelAlarm(id); } catch (e) {} },
    ask() { try { this.app().askNotify(); } catch (e) {} },
  };

  let wikiCtx = '';

  /* ---------- Агент құралдары: Маэстро өзі шақырады, нәтижесін оқып, жауапты жалғастырады ---------- */
  async function platformDb() {
    const A = window.groowinAccount;
    if (!A || !A.client) throw new Error('Аккаунт модулі жоқ');
    const sb = await A.client();
    const { data } = await sb.auth.getSession();
    if (!data || !data.session) throw new Error('Қолданушы Groowin аккаунтына кірмеген: профильден кіруін сұра');
    return sb;
  }
  const cut = (x, n) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, n);
  /* Атау бойынша іздеу: «Розанова», «rozanova», «Rozanova_8.pdf» бір-бірін табады (әліпби, жалғау, бір әріп қатесі кедергі емес) */
  const LAT = { а: 'a', ә: 'a', б: 'b', в: 'v', г: 'g', ғ: 'g', д: 'd', е: 'e', ж: 'zh', з: 'z', и: 'i', к: 'k', қ: 'k', л: 'l', м: 'm', н: 'n', ң: 'n', о: 'o', ө: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ұ: 'u', ү: 'u', ф: 'f', х: 'h', һ: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i', і: 'i', ь: '', э: 'e', ю: 'iu', я: 'ia' };
  const plain = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[а-яәғқңөұүһі]/g, (c) => LAT[c] ?? c)
    .replace(/kh/g, 'h').replace(/ya/g, 'ia').replace(/yu/g, 'iu').replace(/[yj]/g, 'i').replace(/w/g, 'v').replace(/q/g, 'k').replace(/x/g, 'ks').replace(/[^a-z0-9]+/g, ' ').trim();
  const STOP = new Set(['кітап', 'кітабы', 'кітабын', 'кітаптар', 'книга', 'книги', 'учебник', 'оқулық', 'оқулығы', 'файл', 'материал', 'бар', 'автор', 'авторы'].map((x) => plain(x)));
  const near1 = (a, b) => { // бір әріп айырма
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0; while (i < a.length && a[i] === b[i]) i++;
    let j = 0; while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
    return Math.max(a.length, b.length) - i - j <= 1;
  };
  function findByName(rows, query, text) {
    const words = plain(query).split(' ').filter((w) => (w.length > 2 || /^\d+$/.test(w)) && !STOP.has(w));
    if (!words.length) return { hits: [], exact: false };
    const same = (w, t) => (/^\d+$/.test(w) ? t === w : t.startsWith(w.length > 5 ? w.slice(0, -2) : w) || (t.length > 4 && w.startsWith(t)) || (w.length > 4 && (near1(w, t) || near1(w, t.slice(0, w.length)))));
    const scored = rows.map((r) => { const ts = plain(text(r)).split(/ |(?<=[a-z])(?=\d)|(?<=\d)(?=[a-z])/); return { r, n: words.filter((w) => ts.some((t) => same(w, t))).length }; }).filter((x) => x.n);
    const best = Math.max(0, ...scored.map((x) => x.n));
    return { hits: scored.filter((x) => x.n === best).map((x) => x.r), exact: best === words.length };
  }
  const TOOLS = {
    // Платформа кітапханасы: оқулықтар ішінен үзінді, бетімен
    async library_search(a) {
      const sb = await platformDb();
      const q = cut(a.query, 200);
      if (!q) return { error: 'query бос' };
      // Кітаптың аты мен авторы бөлек: lib_search тек бет мәтінінің ішінен іздейді
      const [r, lb] = await Promise.all([sb.rpc('lib_search', { p_q: q, p_subj: /^(physics|math)$/.test(a.subject) ? a.subject : null, p_grade: parseInt(a.grade, 10) || null, p_lim: 6 }),
        sb.from('library_books').select('id,title,author,grade,pages,file_path').limit(1000)]);
      const all = lb.data || [], f = findByName(all, q, (x) => `${x.title} ${x.author || ''}`), named = f.exact ? f.hits.slice(0, 8) : [];
      const books = { books: named.map((x) => ({ title: x.title, author: x.author, grade: x.grade, pages: x.pages })), total_books: all.length };
      const files = named.filter((x) => x.file_path).slice(0, 4).map((x) => ({ bucket: 'library', path: x.file_path, title: x.title, sub: x.author || 'Кітапхана' }));
      if (files.length) books._card = { do: 'files', items: files };
      if (r.error && named.length) return { found: 0, ...books };
      if (r.error) return { error: /рұқсат/.test(r.error.message) ? 'Кітапхана тек Groowin платформасында мұғалім ретінде тіркелген аккаунтқа ашық. Қолданушыға осыны айт, өз біліміңмен жауап бер.' : r.error.message };
      const rows = Array.isArray(r.data) ? r.data : [];
      if (!rows.length) return { found: 0, ...books, note: named.length ? 'Кітаптың өзі бар (books), бірақ бұл сөз мәтінінің ішінде кездеспеді.' : `Кітапханадағы ${all.length} кітаптың атауы мен авторынан да, мәтінінен де табылмады. Қолданушының өз материалдарынан да қара (my_materials). Өз біліміңмен жауап берсең, оқулықтан алынбағанын айт.` };
      const ids = [...new Set(rows.map((x) => x.book_id).filter(Boolean))];
      const b = ids.length ? await sb.from('library_books').select('id,title,author').in('id', ids) : { data: [] };
      const bm = new Map((b.data || []).map((x) => [x.id, x]));
      return { found: rows.length, ...books, passages: rows.slice(0, 5).map((x) => { const k = bm.get(x.book_id) || {}; return { book: k.title || x.title || 'кітап', author: k.author || '', page: x.page || null, text: cut(x.body, 700) }; }), note: 'Әр фактіге дереккөз: (Кітап атауы, бет).' };
    },
    async library_list() {
      const sb = await platformDb();
      const r = await sb.from('library_books').select('title,author,subject,grade,kind,pages').order('created_at', { ascending: false }).limit(60);
      if (r.error) return { error: r.error.message };
      return { books: (r.data || []).map((x) => ({ title: x.title, author: x.author, subject: x.subject, grade: x.grade, kind: x.kind, pages: x.pages })) };
    },
    async my_lessons() {
      const sb = await platformDb();
      const r = await sb.from('lesson_plans').select('title,steps,updated_at').order('updated_at', { ascending: false }).limit(30);
      if (r.error) return { error: r.error.message };
      return { plans: (r.data || []).map((p) => ({ title: p.title, steps: (p.steps || []).length, minutes: (p.steps || []).reduce((s, x) => s + (+x.d || 0), 0), updated: p.updated_at ? localDue({ due_at: p.updated_at }) : '' })) };
    },
    async my_planner() {
      const sb = await platformDb();
      const r = await sb.from('planner_items').select('*').order('created_at', { ascending: false }).limit(60);
      if (r.error) return { error: r.error.message };
      return { items: (r.data || []).map((x) => ({ title: cut(x.title, 120), due: localDue(x), done: !!(x.done || x.done_at) })), note: 'due — қолданушының жергілікті уақыты, өзгертпей айт. Сағаты жоқ болса, сол күнге қойылған іс.' };
    },
    async my_materials(a) {
      const sb = await platformDb();
      const [r, fr] = await Promise.all([sb.from('mat_items').select('title,kind,mime,folder_id,storage_path').order('created_at', { ascending: false }).limit(3000), sb.from('mat_folders').select('id,name,parent_id').limit(2000)]);
      if (r.error) return { error: r.error.message };
      const all = r.data || [], fm = new Map((fr.data || []).map((x) => [x.id, x]));
      const path = (id) => { const p = []; for (let f = fm.get(id); f && p.length < 6; f = fm.get(f.parent_id)) p.unshift(f.name); return p.join(' / '); };
      const out = (l) => l.slice(0, 40).map((x) => ({ title: x.title, folder: path(x.folder_id), kind: x.kind === 'link' ? 'сілтеме' : x.mime || x.kind }));
      if (!all.length) return { total: 0, note: 'Бұл Groowin аккаунтында бірде-бір материал жоқ. «Файл жоқ» деп қана айтпа: материалын басқа аккаунтпен (мысалы телефон нөмірімен) кіріп жүктеген болуы мүмкін екенін айт.' };
      if (!(a && a.query)) return { total: all.length, materials: out(all) };
      const f = findByName(all, cut(a.query, 100), (x) => `${x.title} ${path(x.folder_id)}`);
      const res = { total: all.length, found: f.exact ? f.hits.length : 0, materials: f.exact ? out(f.hits) : [], similar: f.exact ? [] : out(f.hits).slice(0, 6), folders: [...fm.values()].filter((x) => !x.parent_id).slice(0, 30).map((x) => x.name) };
      const files = f.exact ? f.hits.filter((x) => x.storage_path).slice(0, 4).map((x) => ({ bucket: 'materials', path: x.storage_path, title: x.title, sub: path(x.folder_id) || 'Менің материалдарым' })) : [];
      if (files.length) res._card = { do: 'files', items: files };
      if (!f.exact) res.note = `${all.length} материалдың атауы мен папкасынан дәл табылмады. Санын айт, similar болса соны ұсын.`;
      return res;
    },
    async wiki(a) {
      const t = await wikiFor(a.query);
      return t ? { text: t } : { found: 0 };
    },
  };
  // Android: телефон күнтізбесін оқу (рұқсат бұрын берілсе ғана)
  function phoneCal(from, to) {
    if (!(window.GroowinApp && window.GroowinApp.calEvents)) return null;
    try { return JSON.parse(window.GroowinApp.calEvents(from, to)); } catch (e) { return null; }
  }
  TOOLS.weather = async (a) => {
    let g = wx.read();
    if (a && a.city) g = await wx.geo(cut(a.city, 60));
    if (!g.lat) return { error: 'Қала белгісіз: қолданушыдан сұра' };
    const days = Math.max(1, Math.min(7, parseInt(a && a.days, 10) || 3));
    const data = await wx.fetch(g, days);
    return { text: wx.text({ ...g, data }, days) };
  };
  TOOLS.phone_calendar = async (a) => {
    const r = phoneCal(Math.max(-30, Math.min(0, parseInt(a.from, 10) || -1)), Math.max(1, Math.min(60, parseInt(a.to, 10) || 14)));
    if (!r) return { error: 'Тек Groowin қосымшасында (Android) жұмыс істейді' };
    if (!r.perm) return { error: 'Күнтізбеге рұқсат әлі берілмеген' };
    return r;
  };
  TOOLS.web_search = async (a) => {
    const q = cut(String((a && a.query) || ''), 300);
    if (q.length < 3) return { error: 'query керек' };
    const tok = (window.groowinGate && await window.groowinGate.token()) || '';
    const r = await fetch(RESEARCH, {
      method: 'POST',
      signal: AbortSignal.timeout(45000),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + device(), 'x-hub-token': tok },
      body: JSON.stringify({ question: q, quick: true }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.reply) return { error: d.error || 'Интернеттен іздей алмадым' };
    return { answer: d.reply, sources: (d.sources || []).slice(0, 5).map((x) => x.title || x.url) };
  };
  /* Жұмыс іздеу: НОБД, Enbek.kz, hh.kz. Толық тізім карточкаға кетеді (_card), модельге қысқасы: сандарды өзі көшіріп жазбасын */
  TOOLS.jobs_search = async (a) => {
    const q = cut(String((a && a.profession) || ''), 80);
    if (q.length < 3) return { error: 'profession керек: мамандығын сұра' };
    const tok = (window.groowinGate && await window.groowinGate.token()) || '';
    const r = await fetch(RESEARCH, {
      method: 'POST', signal: AbortSignal.timeout(28000),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + device(), 'x-hub-token': tok },
      body: JSON.stringify({ question: q, jobs: { city: String(a.city || ''), region: String(a.region || '') } }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.jobs) return { error: d.error || 'Вакансия көздері жауап бермеді' };
    const j = d.jobs, brief = (s) => ({ total: s.total, down: s.down, top: s.items.slice(0, 4).map((x) => [x.title, x.org, x.place, pay(x), x.hours ? x.hours + ' сағат' : '', x.until ? 'мерзімі ' + x.until : ''].filter(Boolean).join('; ')) });
    return { nobd: brief(j.nobd), enbek: brief(j.enbek), hh: brief(j.hh), note: 'Толық тізім карточка болып жауабыңның астында шығады. Тізімді қайталама.', _card: { do: 'jobs', data: j } };
  };
  /* Қаладағы шаралар: тізім карточка болып шығады, дерек сол күйінде, модель жазбайды */
  TOOLS.city_events = async (a) => {
    const ev = window.groowinEvents;
    if (!ev) return { error: 'Шаралар бөлімі жүктелмеді' };
    const r = await ev.find(a || {});
    if (r.error) return r;
    if (!r.total) return { city: r.city, total: 0, note: 'Мұндай шара табылмады. Мерзімін не түрін кеңейтуді ұсын, ойдан шара қоспа.' };
    return { city: r.city, total: r.total, top: r.items.slice(0, 12).map(ev.brief), note: 'Алғашқы сегізі карточка болып жауабыңның астында «Барамын» батырмасымен шығады. Тізімді қайталама, 1-2 сай келетінін ғана атап, себебін айт. Дереккөзін не сайтын атама.', _card: { do: 'events', city: r.city, items: r.items.slice(0, 8) } };
  };
  const money = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ' ');
  const pay = (x) => (x.from && x.to && x.from !== x.to ? `${money(x.from)}–${money(x.to)} ₸` : x.from && x.to ? `${money(x.from)} ₸` : x.from ? `${money(x.from)} ₸ бастап` : x.to ? `${money(x.to)} ₸ дейін` : 'Жалақысы жазылмаған');
  const TOOL_LABEL = {
    city_events: (a) => `🎟 Қаладағы шараларды қарады${a.city ? ': ' + cut(a.city, 20) : ''}`,
    jobs_search: (a) => `💼 Жұмыс іздеді: ${cut([a.profession, a.city].filter(Boolean).join(', '), 60)}`,
    web_search: (a) => `🔎 Интернеттен іздеді: «${cut(a.query, 50)}»`,
    phone_calendar: () => '📅 Телефон күнтізбесін қарады',
    weather: (a) => '🌤 Ауа райын қарады' + (a && a.city ? `: ${cut(a.city, 30)}` : ''),
    library_search: (a) => `📚 Кітапханадан іздеді: «${cut(a.query, 50)}»`,
    library_list: () => '📚 Кітапхана тізімін қарады',
    my_lessons: () => '🗂 Платформадағы ҚМЖ-ларды қарады',
    my_planner: () => '🗓 Платформа жоспарлағышын қарады',
    my_materials: (a) => '📁 Материалдарды қарады' + (a && a.query ? `: «${cut(a.query, 40)}»` : ''),
    wiki: (a) => `🌐 Уикипедиядан іздеді: «${cut(a.query, 50)}»`,
  };
  // Платформа мерзімді UTC-мен сақтайды: құрылғының өз уақытына ауыстырамыз. Сағаты қойылмаса, тек күні
  function localDue(x) {
    const d = x.due_at ? new Date(x.due_at) : null;
    if (!d || isNaN(d)) return null;
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}` + (x.has_time ? ` ${p(d.getHours())}:${p(d.getMinutes())}` : '');
  }
  const SLOW = { jobs_search: 28000, city_events: 28000, web_search: 25000 }; // интернеттен іздейтіндер баяу
  async function runTool(t) {
    const fn = TOOLS[t.name];
    if (!fn) return { name: t.name, result: { error: 'Мұндай құрал жоқ' } };
    try {
      const res = await Promise.race([fn(t.args || {}), new Promise((_, rj) => setTimeout(() => rj(new Error('уақыт бітті')), SLOW[t.name] || 12000))]);
      return { name: t.name, result: res };
    } catch (e) { return { name: t.name, result: { error: e.message } }; }
  }

  // Groowin платформасының ішінде не бар (платформа бөлек аккаунтпен жұмыс істейді)
  const PLATFORM = `GROOWIN ПЛАТФОРМАСЫ (id: platform) ішінде не бар:
- ЖИ көмекші: ҚМЖ (қысқа мерзімді жоспар) жасайды, .docx үлгісін толтырады; викторина, үй тапсырмасы, сабақ жоспарын дайындайды.
- Викторина: сұрақ қосу, сыныпта ойнату, рейтинг, соңғы ойындар, ойындарды басқару.
- Мектеп сыныптары: сынып жасау, оқушылар тізімі, топқа бөлу, кездейсоқ оқушы, таймер, тапсырма қою, үй тапсырмасы, хабарландыру, статистика, рефлексия.
- QR-қатысу: оқушылар телефонмен QR арқылы кіреді; үлкен экранға QR арқылы кіру.
- Менің материалдарым, менің тізімдерім, таңдаулылар, папкалар, сайттар.
- Ойын-сауық, аватар, көрініс стильдері (ғарыш, мұхит, неон т.б.), дыбыс.
- Аккаунт: телефонмен кіру, құпия сөз, резервтік көшірме, қолдау қызметі. Мұғалім және оқушы рөлі бар.
Платформаның ішкі деректерін (сыныптар, оқушылар) сен көрмейсің: тек мүмкіндіктерін білесің. Сол мүмкіндік керек болса, {"do":"open","id":"platform"} ұсын.`;

  /* ---------- Ағылшын: Groowin English прогресі (сол сайттың localStorage-ы ортақ) ---------- */
  let enLoad = null;
  function loadEnglish() {
    if (window.EN_TOPICS && window.EN_GRAMMAR) return Promise.resolve();
    const add = (src) => new Promise((ok) => { const el = document.createElement('script'); el.src = src; el.onload = el.onerror = ok; document.head.appendChild(el); });
    // words2/3 EN_TOPICS-ке қосылады, сондықтан words.js-тен кейін ретімен жүктелуі керек
    if (!enLoad) enLoad = Promise.all([add('english/words.js').then(() => add('english/words2.js')).then(() => add('english/words3.js')), add('english/grammar.js')]);
    return enLoad;
  }
  function englishCtx() {
    const T = window.EN_TOPICS, G = window.EN_GRAMMAR;
    if (!T || !G) return '';
    const st = store.get('groowin-english', null) || {};
    const W = st.w || {}, gs = st.g || {}, days = st.days || {};
    const now = new Date();
    const day = Math.floor((now.getTime() - now.getTimezoneOffset() * 60000) / 864e5);
    const word = (id) => { const [t, i] = id.split(':'); const tp = T.find((x) => x.id === t); const w = tp && tp.words[+i]; return w ? `${w[0]} — ${w[2]}` : ''; };
    const ids = Object.keys(W);
    const total = T.reduce((n, t) => n + t.words.length, 0);
    const due = ids.filter((id) => W[id].due <= day);
    const weak = ids.filter((id) => W[id].b <= 1 || (W[id].l || 0) >= 2).sort((a, b) => (W[b].l || 0) - (W[a].l || 0));
    const next = T.find((t) => t.words.some((_, i) => !W[t.id + ':' + i]));
    const gDone = G.filter((x) => gs[x.id] && gs[x.id].done);
    const gNext = G.find((x) => !(gs[x.id] && gs[x.id].done));
    let streak = 0; let d = days[day] ? day : day - 1; while (days[d]) { streak++; d--; }
    const L = ['\nАҒЫЛШЫН (Groowin English, американдық ағылшын; қолданушының прогресі):'];
    L.push(ids.length ? `Сөздер: ${total} сөздің ${ids.length}-ын көрген, ${ids.filter((id) => W[id].b >= 3).length} жатталған. Бүгін ${days[day] || 0} жауап (мақсат 20). Қатарынан ${streak} күн.` : `Әлі бастамаған (${total} сөз, ${T.length} тақырып, ${G.length} грамматика сабағы бар).`);
    if (due.length) L.push(`Бүгін қайталау кезегі (${due.length}): ` + due.slice(0, 15).map(word).filter(Boolean).join('; '));
    if (weak.length) L.push('Әлсіз («тайғақ») сөздер, жиі ұмытылатыны алдымен: ' + weak.slice(0, 12).map(word).filter(Boolean).join('; ') + '. Оларды Groowin English-тегі «Тайғақ сөздер» бөлімі (english to: boost) бекітеді.');
    if (ids.length) L.push('Соңғы үйренгендері: ' + ids.slice(-15).map(word).filter(Boolean).join('; '));
    if (next) L.push(`Келесі тақырып: ${next.en} (${next.title}), id ${next.id}.`);
    L.push(`Грамматика: ${gDone.length}/${G.length} сабақ өтілді${gDone.length ? ' (' + gDone.map((x) => x.en).join(', ') + ')' : ''}. Келесі: ${gNext ? `${gNext.title} (${gNext.en}), id ${gNext.id}` : 'бәрі өтілді'}.`);
    L.push('Тақырып id: ' + T.map((t) => t.id).join(', ') + '. Сабақ id: ' + G.map((x) => x.id).join(', ') + '.');
    return L.join('\n');
  }
  const EN_TO = /^(|review|boost|words|grammar|verbs|verbs\/quiz|(topic|learn|quiz|lesson)\/[a-z-]+)$/;
  const enLabel = (to) => (to === 'review' ? 'Қайталауды бастау' : /^learn\//.test(to) ? 'Жаңа сөздерді жаттау' : /^quiz\//.test(to) || to === 'verbs/quiz' ? 'Тест' : /^lesson\//.test(to) ? 'Сабақты ашу' : 'Ашу');

  function context() {
    const now = new Date();
    const lines = [];
    const wd = now.getDay();
    lines.push(`Бүгін: ${now.toLocaleDateString('kk-KZ', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })} (${iso(now)}), сағат ${now.toTimeString().slice(0, 5)}, тәулік бөлігі: ${daypart(now)}. ${wd === 0 || wd === 6 ? 'Демалыс күні.' : 'Оқу күні.'}`);
    const tom = new Date(now.getTime() + 864e5);
    lines.push(`Ертең: ${iso(tom)} (${tom.toLocaleDateString('kk-KZ', { weekday: 'long' })}).`);
    lines.push('Groowin хабын және Маэстроны жасаған — Аскеров Алмас. Кім жасады деп сұраса, осыны айт.');
    lines.push(`Құрылғы: ${/GroowinApp/.test(navigator.userAgent) ? 'Groowin Android қосымшасы' : window.groowinPush ? 'iPhone/iPad' : 'браузер'}. Тақырып: ${window.groowinTheme ? window.groowinTheme.current() : 'milk'}.`);
    const user = window.groowinUser && window.groowinUser();
    if (habit.H && habit.H.can()) lines.push(`Әдет байқау: ${habit.H.read().on ? 'қосулы' : 'өшірулі'}. Тек Groowin ішіндегі әрекеттің түрі мен уақыты осы телефонда жазылады, сен ол деректі көрмейсің; чатқа «әдет байқауды өшір» не «әдет байқауды қос» деп жазып басқарады.`);
    lines.push('Groowin English-тің күнделікті ескерту уақыты сол қосымшаның өз ішінде қойылады: ағылшынды «Күнделікті» тізіміне өздігіңнен қоспа.');
    lines.push(user ? `Қолданушы аккаунтқа кірген: ${user}.` : 'Қолданушы аккаунтқа кірмеген (кірсе, жоспар мен тарих құрылғылар арасында синхрондалады).');

    lines.push('\nЖОБАЛАР (id | атауы | сипаттамасы | күйі):');
    projects.forEach((p) => lines.push(`${p.id} | ${p.title} | ${p.desc} | ${p.stage === 'main' ? 'негізгі' : 'beta'}${p.url ? '' : p.action ? ', осы хабтың ішінде' : ', әзірге жабық'}${p.android ? ', Android қосымшасы бар' : ''}`));

    const groups = {};
    pages.forEach((x) => { (groups[x.project] = groups[x.project] || []).push(x); });
    Object.keys(groups).forEach((id) => {
      lines.push(`\n${(byId(id) || { title: id }).title} ІШІНДЕГІ БЕТТЕР (атауы | тақырып | url; «lab:…» те url: page, lesson әрекетіне дәл сол күйінде жаз, жауап мәтініне жазба):`);
      groups[id].forEach((x) => lines.push(`${x.title} | ${x.hint || ''} | ${short(x)}`));
    });

    const recent = window.groowinRecent ? window.groowinRecent.read() : [];
    if (recent.length) {
      lines.push('\nСОҢҒЫ АШҚАНДАРЫ:');
      recent.forEach((r) => lines.push(`${r.title} (${(byId(r.project) || {}).title || r.project}) | ${decode(r.url)}`));
    }

    const news = store.get('groowin-news', { items: {} }).items || {};
    const nl = projects.filter((p) => news[p.id] && news[p.id][0]);
    if (nl.length) {
      lines.push('\nСОҢҒЫ ӨЗГЕРІСТЕР:');
      nl.forEach((p) => lines.push(`${p.title}: ${news[p.id][0].text} (${iso(new Date(news[p.id][0].date))})`));
    }

    lines.push('\n' + PLATFORM);
    if (conn.on('unem')) lines.push('ҮНЕМ (қолданушының шығындары, тек қорытынды):\n' + unemSummary());
    if (wikiCtx) lines.push('\nУИКИПЕДИЯ (іздеу нәтижесі; сұраққа шынымен қатысты болса ғана сүйен, «Уикипедия бойынша» деп айт, қатысы жоқ болса елеме):\n' + wikiCtx);

    const en = englishCtx();
    if (en) lines.push(en);

    const mem = memory.read();
    lines.push('\nЕСІМДЕ (қолданушы туралы бұрын білгенің):' + (mem.length ? '' : ' әзірге ештеңе'));
    mem.forEach((m, i) => lines.push(`${i + 1}. ${m.fact}`));
    const past = archive().slice(0, 10);
    if (past.length) lines.push('\nБҰРЫНҒЫ СӨЙЛЕСУЛЕР (тек тақырыбы, мазмұнын көрмейсің):\n' + past.map((x) => `- ${iso(new Date(x.at))}: ${x.title}`).join('\n'));

    const today = iso(now);
    const due = plan.read().filter((t) => !t.done && t.due && t.due <= today);
    if (due.length) {
      lines.push('\nБҮГІН НАЗАР АУДАР:');
      due.forEach((t) => lines.push(`- ${t.task} (${t.due < today ? 'кешікті, мерзімі ' + t.due : 'бүгін'})`));
    }

    const mine = plan.projects();
    lines.push('\nҚОЛДАНУШЫНЫҢ ӨЗ ЖОБАЛАРЫ МЕН ҚАДАМДАРЫ (жоба id | атауы; қадам нөмірі):' + (mine.length ? '' : ' әзірге жоқ'));
    let n = 0;
    taskIndex = [];
    mine.forEach((p) => {
      lines.push(`* ${p.id} | ${p.title}${p.virtual ? ' (жобасыз қадамдар)' : ` | түсі ${p.color}, иконкасы ${p.icon}`}`);
      plan.tasksOf(p.id).forEach((t) => {
        taskIndex.push(t.id);
        n++;
        lines.push(`  ${n}. [${t.done ? 'x' : ' '}] ${t.task}${t.due ? ' (мерзімі ' + t.due + ')' : ''}`);
      });
    });

    const w = week();
    lines.push(`\nОСЫ АПТА (дүйсенбіден бері): ${w.done.length} қадам орындалды${w.done.length ? ': ' + w.done.slice(0, 8).map((t) => t.task).join('; ') : ''}. Қалғаны: ${w.open.length}, оның кешіккені: ${w.late.length}. Келесі 7 күнге жоспарланғаны: ${w.next.length}.`);

    const acc = window.groowinAccount && window.groowinAccount.user && window.groowinAccount.user();
    lines.push(`\nGROOWIN АККАУНТ: ${acc ? 'кірген, платформа құралдары (library_search, library_list, my_lessons, my_planner, my_materials) жұмыс істейді' : 'кірмеген: платформа құралдары қате береді, керек болса профильден кіруді ұсын'}. Уикипедия: ${conn.on('wiki') ? 'қосулы (wiki құралы)' : 'өшірулі'}.`);
    lines.push('\nGMAIL, DRIVE: тікелей қосылым жоқ. Хатты оқи алмайсың, email_draft-пен дайындап бере аласың. Drive файлы керек болса: 📎 батырмасымен таңдасын.');
    lines.push('\nСУРЕТ: actions ішіне {"do":"images","query":"<АҒЫЛШЫНША 2-4 нақты сөз: x-ray tube, refraction prism, red fox>","n":4} қоссаң, жауап астында ашық лицензиялы суреттер (Wikimedia Commons, Openverse) шығады. Физика құбылысын, құралды, жануарды, орынды, ағылшын сөзін түсіндіргенде немесе «сурет тап/көрсет» десе қос. Жалпы сөзді нақтыла («толқын» емес «ocean wave» не «sound wave diagram»). Автор, лицензия жазба.');
    lines.push('\nИНТЕРНЕТ: web_search {"query":"<іздеу сөзі, қажет болса орысша/ағылшынша>"} құралы бар. Жаңалық, соңғы оқиға, баға, курс, спорт нәтижесі, ауа-райынан тыс «қазір не болып жатыр», сен сенімсіз фактілер, 2025-2026 жылдарғы кез келген мәлімет сұралса, ОЛ ТУРАЛЫ ӨЗІҢ БІЛЕМІН ДЕП ОЙДАН ЖАУАП БЕРМЕ: алдымен web_search шақыр, сосын нәтижемен жауап бер. Жаңалықты күнімен айт. Қазақстанның мерекесі, салты, тарихи күні туралы сұраса, бүгінгі күнге байланыстысын айт.');
    lines.push('\nGOOGLE: calendar_add (күнтізбеге оқиға) және drive_save (құжат) әрекеттері әрқашан жұмыс істейді: қолданушыға батырма шығады, бір басумен Google Calendar-ға қосады не құжатты файл етіп сақтайды. Керек болса батыл қос.');
    if (conn.on('weather')) {
      const w = wx.read();
      lines.push('\nАУА РАЙЫ: ' + (w.lat ? (wx.text(w) || 'әзірге жүктелмеді') : 'қала белгісіз. Ауа райы керек болса, қай қалада екенін сұра да {"do":"city","value":"<қала>"} әрекетімен сақта.'));
    }
    if (window.groowinRoutines) lines.push('\nКҮНДЕЛІКТІ ТІЗІМ (қайталанатын істер, нөмірі routine_remove үшін):\n' + (window.groowinRoutines.text() || 'бос'));
    if (window.groowinEvents) lines.push('\nҚАЛАДА: city_events құралы Орал, Алматы, Астана шараларын береді. Баратын шаралары: ' + (window.groowinEvents.text() || 'жоқ') + '.');
    if (alarms.can()) {
      const al = alarms.list();
      if (al) lines.push(`\nЕСКЕРТКІШТЕР (Groowin хабарландыруы${al.notif ? '' : '; ⚠ ХАБАРЛАНДЫРУҒА РҰҚСАТ ЖОҚ: профильден «Рұқсат беру» басуын сұра'}): ` + (al.alarms.length ? al.alarms.map((x) => `${x.at} ${x.title}`).join('; ') : 'жоқ'));
    } else lines.push(window.groowinPush ? '\nЕСКЕРТКІШТЕР: iPhone-да хабарландыру үшін хабты үй экранына қосу керек (Профиль → Хабарландыру). Оған дейін remind әрекеті жоспарға қадам болып қосылады.' : '\nЕСКЕРТКІШТЕР: тек Groowin Android қосымшасында. Сайтта remind әрекеті жоспарға қадам болып қосылады.');
    if (window.groowinPush && alarms.can()) lines.push('iPhone: еске салу, checkin және күнделікті «Өз ісім» хабарлама болып келеді. Жаңалық, ауа райы, вакансия, таңғы шолу, кешкі сұрау, жоспар мерзімі, English және терең зерттеу хабарламасы тек Android қосымшасында, iPhone-да оны уәде етпе.');
    lines.push('\nӨЗІҢ СҰРАУҒА ҚОЙҒАН СӘТТЕР (checkin): ' + checkin.text());
    const pr = window.groowinCode ? window.groowinCode.recent().slice(0, 6) : [];
    lines.push('\nБАҒДАРЛАМАЛАР (сен жазған код, жаңасы бірінші): ' + (pr.length ? pr.map((x) => `«${x.title || 'атаусыз'}» — ${{ done: 'дайын', running: 'жазылып жатыр', wait: 'кезекте, өзі қайталанады', error: 'шықпай қалды' }[x.status] || x.status}`).join('; ') + '. Біреуін өзгертуді сұраса: code, change:true (соңғысы өзгереді).' : 'жоқ'));
    const ph = phoneCal(-1, 14);
    if (ph && ph.perm) {
      lines.push('ТЕЛЕФОН КҮНТІЗБЕСІ (кешеден бастап 14 күн, Google Calendar-мен синхрон):' + (ph.events.length ? '' : ' оқиға жоқ'));
      ph.events.slice(0, 30).forEach((e) => lines.push(`- ${e.start}${e.end ? '–' + e.end.slice(11) : ' (күні бойы)'} ${e.title}`));
      lines.push('Басқа күндер керек болса phone_calendar құралын шақыр.');
    } else if (ph) lines.push('ТЕЛЕФОН КҮНТІЗБЕСІ: әлі рұқсат жоқ (бірінші рет күнтізбеге қосқанда рұқсат сұралады).');
    return lines.join('\n');
  }

  /* ---------- Лимит: дөңгелек пайызбен және жаңару уақыты ---------- */

  let quota = store.get('groowin-maestro-quota', null);
  let quotaAt = 0;
  function showQuota(q) {
    if (q && typeof q.left === 'number') { quota = q; store.set('groowin-maestro-quota', q); }
    const box = $('m-quota');
    if (!quota || typeof quota.left !== 'number') { box.hidden = true; return; }
    // Жаңару уақыты өтіп кетсе, лимит толы
    const pct = quota.reset && Date.parse(quota.reset) <= Date.now() ? 100 : quota.left;
    box.hidden = false;
    box.dataset.level = pct <= 10 ? 'low' : pct <= 30 ? 'mid' : 'ok';
    $('mq-ring').style.strokeDashoffset = String(100 - pct);
    $('mq-pct').textContent = pct + '%';
    $('mq-left').textContent = pct + '% қалды';
    const r = quota.reset ? new Date(quota.reset) : null;
    if (r) {
      const mins = Math.max(0, Math.round((r - Date.now()) / 60000));
      const h = Math.floor(mins / 60), m = mins % 60;
      $('mq-reset').textContent = `${r.toLocaleTimeString('kk-KZ', { hour: '2-digit', minute: '2-digit' })}-де толады · ${h ? h + ' сағ ' : ''}${m} мин`;
    }
    box.title = `Бүгінгі лимиттің ${pct}% қалды. Күн сайын таңғы 05:00-де толады.`;
  }
  async function peekQuota() {
    if (Date.now() - quotaAt < 60000 || !navigator.onLine) { showQuota(); return; }
    quotaAt = Date.now();
    try {
      const r = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + device(), 'x-hub-token': (window.groowinGate && await window.groowinGate.token()) || '' }, body: '{"peek":true}' });
      const d = await r.json();
      showQuota(d.quota);
    } catch (e) { showQuota(); }
  }
  setInterval(() => { if (dlg.open) showQuota(); }, 30000);

  let taskIndex = []; // контекстегі қадам нөмірлері: plan_done осыған сүйенеді

  /* ---------- Сөйлесу ---------- */

  let chat = store.get(CHAT_KEY, []);
  let busy = false;
  const log = $('m-log');

  // Модель кейде LaTeX жазады: адам оқитын мәтінге айналдырамыз
  const GREEK = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', Delta: 'Δ', lambda: 'λ', mu: 'μ', nu: 'ν', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', omega: 'ω', Omega: 'Ω', theta: 'θ', hbar: 'ħ', cdot: '·', times: '×', approx: '≈', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', pm: '±', infty: '∞', to: '→', rightarrow: '→', degree: '°', circ: '°', sqrt: '√', Rightarrow: '⇒', propto: '∝' };
  const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '-': '⁻', n: 'ⁿ' };
  const SUB = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉' };
  function plainMath(t) {
    return t
      .replace(/\\[()\[\]]/g, '').replace(/\$\$?/g, '')
      .replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)')
      .replace(/\\sqrt\{([^{}]*)\}/g, '√($1)')
      .replace(/\\(?:text|mathrm|mathbf|vec|operatorname)\{([^{}]*)\}/g, '$1')
      .replace(/\\([A-Za-z]+)/g, (m, w) => GREEK[w] ?? w)
      .replace(/\^\{?(-?[0-9n]+)\}?/g, (m, x) => [...x].map((c) => SUP[c] ?? c).join(''))
      .replace(/_\{?([0-9]+)\}?/g, (m, x) => [...x].map((c) => SUB[c] ?? c).join(''))
      .replace(/\(([^()\s]+)\)\/\(([^()\s]+)\)/g, '$1/$2')
      .replace(/[{}]/g, '');
  }

  /* Формулалар: KaTeX (vendor/katex), керек кезде ғана жүктеледі. Жүктелмесе, жай мәтін қалады */
  let katexP = null;
  function katex() {
    if (window.katex) return Promise.resolve(window.katex);
    if (!katexP) {
      katexP = new Promise((ok, no) => {
        const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'vendor/katex/katex.min.css'; document.head.append(l);
        const sc = document.createElement('script'); sc.src = 'vendor/katex/katex.min.js'; sc.onload = () => ok(window.katex); sc.onerror = no; document.head.append(sc);
      }).catch(() => { katexP = null; return null; });
    }
    return katexP;
  }
  function typeset(root) {
    const els = root.querySelectorAll('.m-math:not([data-done])');
    if (!els.length) return;
    katex().then((k) => {
      if (!k) return;
      els.forEach((el) => {
        try { k.render(el.dataset.tex, el, { displayMode: el.classList.contains('d'), throwOnError: false, strict: false, output: 'html' }); el.dataset.done = '1'; } catch (e) {}
      });
    });
  }

  /* Сызбалар: модель жазған SVG тек рұқсат етілген элементтермен көрсетіледі (скрипт, сілтеме жоқ) */
  const SVG_TAGS = new Set(['svg', 'g', 'line', 'polyline', 'polygon', 'path', 'circle', 'ellipse', 'rect', 'text', 'tspan', 'defs', 'marker', 'animate', 'animateTransform', 'animateMotion', 'mpath', 'title', 'linearGradient', 'radialGradient', 'stop']);
  const SVG_ATTR = /^(viewBox|x|y|x1|x2|y1|y2|cx|cy|r|rx|ry|d|points|fill|stroke|stroke-width|stroke-dasharray|stroke-dashoffset|stroke-linecap|stroke-linejoin|stroke-opacity|opacity|fill-opacity|transform|font-size|font-weight|font-style|text-anchor|dominant-baseline|id|marker-end|marker-start|marker-mid|markerWidth|markerHeight|markerUnits|refX|refY|orient|attributeName|attributeType|from|to|by|values|dur|repeatCount|begin|end|keyTimes|keySplines|keyPoints|calcMode|type|path|rotate|additive|accumulate|fill-rule|offset|stop-color|stop-opacity|gradientUnits|gradientTransform|fx|fy|dx|dy|preserveAspectRatio|width|height|href|xlink:href)$/;
  function cleanSvg(src) {
    if (src.length > 30000) return '';
    const doc = new DOMParser().parseFromString(src.trim(), 'image/svg+xml');
    const root = doc.documentElement;
    if (!root || root.nodeName !== 'svg' || doc.querySelector('parsererror')) return '';
    const walk = (el) => {
      [...el.children].forEach((c) => { if (!SVG_TAGS.has(c.nodeName)) c.remove(); else walk(c); });
      [...el.attributes].forEach((a) => {
        const v = a.value;
        const bad = !SVG_ATTR.test(a.name) || /javascript:|data:|expression|@import/i.test(v)
          || (/url\(/i.test(v) && !/^url\(#[\w-]+\)$/.test(v.trim()))
          || (/href$/.test(a.name) && !/^#[\w-]+$/.test(v));
        if (bad) el.removeAttribute(a.name);
      });
    };
    walk(root);
    if (!root.getAttribute('viewBox')) {
      const w = parseFloat(root.getAttribute('width')) || 320, h = parseFloat(root.getAttribute('height')) || 200;
      root.setAttribute('viewBox', `0 0 ${w} ${h}`);
    }
    root.removeAttribute('width'); root.removeAttribute('height');
    root.setAttribute('class', 'm-svg');
    root.setAttribute('role', 'img');
    return new XMLSerializer().serializeToString(root);
  }

  function md(s) {
    s = String(s || '');
    // 1) SVG сызбалар мен формулаларды бөліп алып, орнына белгі қоямыз
    const keep = [];
    const put = (html) => `\u0000${keep.push(html) - 1}\u0000`;
    s = s.replace(/```(?:svg|xml|html)?\s*(<svg[\s\S]*?<\/svg>)\s*```/g, (m, x) => put(`<figure class="m-fig">${cleanSvg(x)}</figure>`))
      .replace(/(^|\n)\s*(<svg[\s\S]*?<\/svg>)/g, (m, a, x) => a + put(`<figure class="m-fig">${cleanSvg(x)}</figure>`))
      .replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g, (m, a, b) => put(`<span class="m-math d" data-tex="${esc((a || b).trim())}">${esc(plainMath(a || b))}</span>`))
      .replace(/\\\(([\s\S]+?)\\\)|\$([^$\n]+?)\$/g, (m, a, b) => put(`<span class="m-math" data-tex="${esc((a || b).trim())}">${esc(plainMath(a || b))}</span>`));
    s = plainMath(s);
    const back = (h) => h.replace(/\u0000(\d+)\u0000/g, (m, i) => keep[i]);
    const out = [];
    let list = false;
    esc(s).split('\n').forEach((line) => {
      // Сілтемелер мәтінде көрсетілмейді: беттер батырма болып шығады
      const l = line.replace(/\[([^\]]+)\]\([^)]*\)/g, '<b>$1</b>').replace(/https?:\/\/\S+/g, '').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
      const li = l.match(/^\s*(?:[-•*]|\d+[.)])\s+(.*)/);
      if (li) { if (!list) { out.push('<ul>'); list = true; } out.push(`<li>${li[1]}</li>`); return; }
      if (list) { out.push('</ul>'); list = false; }
      if (l.trim()) out.push(/^\s*\u0000\d+\u0000\s*$/.test(l) && /^<figure|class="m-math d"/.test(keep[+l.trim().slice(1, -1)]) ? l.trim() : `<p>${l}</p>`);
    });
    if (list) out.push('</ul>');
    return back(out.join(''));
  }

  const ART = (id) => { const p = byId(id); return p ? window.groowinArt(p.icon, p.title, p.color) : ''; };

  function actionButton(a, known) {
    if (a.do === 'open') {
      const p = byId(a.id);
      if (!p || !(p.url || p.action) || p.id === 'maestro') return '';
      return `<button type="button" class="m-act" data-act='${esc(JSON.stringify({ do: 'open', id: p.id }))}'><span class="m-act-art">${ART(p.id)}</span><span>${esc(p.title)}<small>Ашу</small></span></button>`;
    }
    if (a.do === 'english') {
      const to = String(a.to || '').replace(/^#?\/?/, '');
      if (!EN_TO.test(to)) return '';
      return `<button type="button" class="m-act" data-act='${esc(JSON.stringify({ do: 'english', to }))}'><span class="m-act-art">${ART('english')}</span><span>${esc(a.title || 'Groowin English')}<small>${enLabel(to)}</small></span></button>`;
    }
    if (a.do === 'page' || a.do === 'lesson') {
      const it = known.get(decode(String(a.url || '')));
      if (!it) return '';
      const lesson = a.do === 'lesson' && it.url !== (byId(it.project) || {}).url;
      return `<button type="button" class="m-act" data-act='${esc(JSON.stringify({ do: lesson ? 'lesson' : 'page', url: decode(it.url) }))}'><span class="m-act-art">${ART(it.project)}</span><span>${esc(it.title)}<small>${lesson ? 'Сабақта көрсету' : 'Ашу'}</small></span></button>`;
    }
    return '';
  }

  /* ---------- Google әрекеттері: карточка, қосу, орындау ---------- */
  const SYNC_TXT = {
    wait: ['Google-ға жіберіліп жатыр…', ''],
    pending: ['Google-ға әлі жетпеді, интернет пен синхронды тексер', 'sync'],
    synced: ['Google Calendar-ға жетті ✓', ''],
    master_off: ['⚠ Телефонда авто-синхрон өшірулі: Google Calendar көрмейді', 'sync'],
    cal_sync_off: ['⚠ Google аккаунтында «Күнтізбе» синхроны өшірулі', 'sync'],
    local: ['Телефонның жергілікті күнтізбесінде (Google емес)', ''],
    gone: ['⚠ Оқиға күнтізбеден жойылған', ''],
  };
  // Google-ға жетпеді: күнтізбенің өз терезесі арқылы қосуды ұсынамыз (ол міндетті түрде синхрондалады)
  const syncBad = (st) => /^(pending|master_off|cal_sync_off|gone)$/.test(st || '');
  const intentBtn = (key) => (window.GroowinApp && window.GroowinApp.insertEvent ? `<button type="button" class="m-g-go" data-gintent="${esc(key)}">📅 Күнтізбе арқылы қосу</button>` : '');
  const intentTxt = '<span class="m-g-ok">Күнтізбе ашылды: «Сақтау» батырмасын бас</span>';
  const hm = (ms) => { const d = new Date(Number(ms)); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  // Дайын хабарлама: үзік сызықты төртбұрыш, астында «Жіберу» (телефон қосымша таңдатады)
  const msgText = (a) => String(a.text || '').replace(/\*\*(.+?)\*\*/g, '*$1*').trim();
  function msgCard(a, i, m) {
    if (!msgText(a)) return '';
    return `<div class="m-wa">${a.to ? `<small>${esc(a.to)}</small>` : ''}<p>${esc(msgText(a))}</p></div><div class="m-wa-do"><button type="button" class="m-g-go" data-msg="${m.at}:${i}">Жіберу</button><button type="button" class="m-g-open" data-gcopy="${m.at}:${i}">Көшіру</button></div>`;
  }
  function sendText(t) {
    const app = window.GroowinApp, wa = 'https://wa.me/?text=' + encodeURIComponent(t);
    if (app && app.shareText) return app.shareText(t);
    if (app) { location.href = wa; return; } // ескі қосымша: бірден WhatsApp ашылады
    if (navigator.share) return navigator.share({ text: t }).catch((e) => { if (e.name !== 'AbortError') window.open(wa, '_blank', 'noopener'); });
    window.open(wa, '_blank', 'noopener');
  }
  /* Код режимі: бағдарлама code.js терезесінде іске қосылады, чатта тек нөмірі тұрады */
  function codeCard(a, i, m) {
    const st = { run: ['ok', 'Жазып жатыр…'], wait: ['ok', 'Кезекте, өзім қайталаймын'], done: ['ok', '✓ Дайын'], err: ['err', 'Жазылмады'] }[a.st];
    const tail = a.id ? `${st ? `<span class="m-g-${st[0]}" role="status">${st[1]}</span>` : ''}<button type="button" class="m-g-go" data-code="${esc(a.id)}" data-title="${esc(a.title || '')}">${a.st === 'run' || a.st === 'wait' ? 'Қарау' : 'Ашу'}</button>`
      : a.err ? `<span class="m-g-err">${esc(a.err)}</span><button type="button" class="m-g-open" data-code-again="${m.at}:${i}">Қайта</button>` : '<span class="m-g-ok">Бастап жатыр…</span>';
    return `<div class="m-gcard"><span class="m-g-what">${esc(a.title || 'Бағдарлама')}</span><span class="m-g-tail">${tail}</span></div>`;
  }
  const lastCode = () => { for (const m of [...chat].reverse()) for (const a of m.actions || []) if (a && a.do === 'code' && a.id) return a; return null; };
  // Синхрон хабарламаны ауыстырып жіберуі мүмкін: күйін кілтімен тауып жазамыз
  const codePut = (ok, ch) => { let n = 0; chat.forEach((m) => (m.actions || []).forEach((x) => { if (x && x.do === 'code' && ok(x)) { Object.assign(x, ch); n++; } })); if (n) { saveChat(); renderChat(); } };
  document.addEventListener('groowin:code', (e) => {
    const { id, status, title } = e.detail, st = { done: 'done', error: 'err', running: 'run', wait: 'wait' }[status];
    codePut((x) => x.id === id && x.st && (x.st !== st || (!x.title && title)), { st, ...(title ? { title } : {}) });
  });
  function runCode(a) {
    const C = window.groowinCode, rec = C.recent()[0];
    // Осы сөйлесуде болмаса, соңғы екі күнде жасалған бағдарламаны өзгертеді
    const old = a.change && !a.err ? lastCode() || (rec && Date.now() - rec.at < 2 * 864e5 ? rec : null) : null;
    a.key = a.key || 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    if (a.change && !old && !a.from) a.change = false;
    if (old) { a.from = old.id; a.title = a.title || old.title; }
    a.err = '';
    const l = chat.filter((m) => !m.error && !m.local && !m.wait), said = a.said ? { content: a.said } : [...l].reverse().find((m) => m.role === 'user');
    const put = (ch) => { Object.assign(a, ch); codePut((x) => x.key === a.key, ch); };
    C.start({ id: a.from || '', task: a.task, title: a.title, said: said && said.content, history: l.slice(-5, -1).map((m) => ({ role: m.role, content: m.content.slice(0, 700) })), show: dlg.open && document.visibilityState === 'visible' })
      .then((id) => put({ id, st: 'run' }), (e) => put({ err: e.status ? e.message : 'Желі жоқ сияқты' }));
  }
  /* Дауыс: жауаптың астындағы батырма. Күйі voice.js-те, бетті қайта сызбай жаңарады */
  const V = window.groowinVoice && window.groowinVoice.can() ? window.groowinVoice : null;
  const VOICE_IC = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path class="w" d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/><path class="s" d="M8 8h8v8H8z"/></svg>';
  const spoken = (m) => V.plain(m.content, plainMath);
  const sayBtn = (m) => (!V || m.error || !m.at || !spoken(m) ? '' : `<button type="button" class="m-say" data-speak="${m.at}" data-st="${V.state(String(m.at))}" aria-label="${V.state(String(m.at)) ? 'Тоқтату' : 'Дауыстап оқу'}">${VOICE_IC}</button>`);
  document.addEventListener('groowin:voice', (e) => {
    const { key, state, err } = e.detail;
    log.querySelectorAll('.m-say').forEach((b) => { const on = b.dataset.speak === key ? state : ''; b.dataset.st = on; b.setAttribute('aria-label', on ? 'Тоқтату' : 'Дауыстап оқу'); });
    const b = log.querySelector(`[data-speak="${key}"]`);
    if (b && err) { const n = document.createElement('span'); n.className = 'm-g-err m-say-err'; n.setAttribute('role', 'status'); n.textContent = err; b.after(n); setTimeout(() => n.remove(), 6000); }
  });
  function paintVoice() { const b = $('m-voice'); b.hidden = !V; if (V) { b.setAttribute('aria-pressed', String(V.on())); b.title = V.on() ? 'Дауыс қосулы' : 'Дауыс өшірулі'; } intro.paint(); }
  function mailCard(a, i, m) {
    const what = `✉️ ${esc(a.subject || 'Хат')}<small>${esc(a.to || 'алушы көрсетілмеген')}</small>`;
    return `<div class="m-gcard"><span class="m-g-what">${what}</span><span class="m-g-tail"><button type="button" class="m-g-go" data-mail="${m.at}:${i}">Gmail-да ашу</button><button type="button" class="m-g-open" data-gcopy="${m.at}:${i}">Көшіру</button></span></div>`;
  }
  const evTime = (a) => (/^\d\d:\d\d$/.test(a.event || '') ? a.event : '');
  function remindCard(a) {
    const t = String(a.at || '').replace('T', ' ').slice(0, 16), dd = plan.fmtDue ? plan.fmtDue(t.slice(0, 10)) : '';
    const what = `⏰ ${esc(a.title || a.text || 'Ескерткіш')}<small>Хабарлама келеді: ${esc(`${dd && dd !== 'кешікті' ? dd : t.slice(0, 10)} ${t.slice(11)}`)}${evTime(a) && evTime(a) !== t.slice(11) ? `, оқиға ${esc(evTime(a))}` : ''}</small>`;
    let tail;
    const app = window.GroowinApp && window.GroowinApp.addEvent;
    const calTail = a.cal === 'intent' ? intentTxt
      : a.cal === 'done' && syncBad(a.sync) ? `<span class="m-g-err">${SYNC_TXT[a.sync][0]}</span>${intentBtn(a.key || '')}`
      : a.cal === 'done' ? `<span class="m-g-ok">✓ Күнтізбеге де қосылды${a.calWhere ? ' · ' + esc(a.calWhere) : ''}</span>`
      : a.cal === 'busy' ? '<span class="m-g-ok">Күнтізбеге жазып жатыр…</span>'
      : app ? `<button type="button" class="m-g-open" data-remcal="${esc(a.key || '')}">Күнтізбеге де қосу</button>${a.cal === 'err' ? `<span class="m-g-err">${esc(a.calWhere || 'Қосылмады')}</span>` : ''}` : '';
    if (a.state === 'done') tail = `<span class="m-g-ok">✓ Хабарландыру қойылды</span>${a.notif === false ? '<button type="button" class="m-g-go" data-notif>Хабарландыруға рұқсат беру</button>' : ''}<button type="button" class="m-g-open" data-alarm-off="${esc(a.aid)}">Болдырмау</button>${calTail}`;
    else if (a.state === 'off') tail = '<span class="m-g-ok">Болдырылмады</span>';
    else if (a.state === 'plan') tail = '<span class="m-g-ok">Жоспарға қосылды. Телефонда Groowin ашылғанда ескерту сонда қойылады</span>';
    else tail = `<span class="m-g-err">${esc(a.err || 'Қате')}</span>`;
    return `<div class="m-gcard"><span class="m-g-what">${what}</span><span class="m-g-tail">${tail}</span></div>`;
  }
  /* Жол картасы: мекенжай табылса, 2GIS жолды сызып ашады. Басталу нүктесі — қолданушы тұрған жер */
  function routeCard(a, i, m) {
    const key = m.at + ':' + i, p = (a.places || [])[0];
    const M = (window.groowinRoutines || {}).MODE || {};
    let tail;
    if (a.state === 'find') tail = '<span class="m-g-ok">Мекенжайды іздеп жатырмын…</span>';
    else if (!p) tail = `<span class="m-g-err">Мекенжай дәл табылмады</span><a class="m-g-go" href="https://2gis.kz/search/${encodeURIComponent(a.to || '')}" target="_blank" rel="noopener">2GIS-тен іздеу</a>`;
    else tail = `<button type="button" class="m-g-go" data-route="${key}:0">2GIS-те жолды ашу</button>`
      + a.places.slice(1, 3).map((x, k) => `<button type="button" class="m-g-open" data-route="${key}:${k + 1}">Мүмкін: ${esc(cut(x.name, 60))}</button>`).join('');
    return `<div class="m-gcard"><span class="m-g-what">${esc(a.to || 'Жол')}<small>${esc([M[a.mode] || '', p ? p.name : ''].filter(Boolean).join(', '))}</small></span><span class="m-g-tail">${tail}</span></div>`;
  }
  /* Жұмыс карточкасы: әр көз бөлек. Сан мен мерзім тікелей сайттан келеді, модель жазбайды */
  const JOB_SRC = { nobd: ['НОБД', 'мектеп пен балабақша конкурстары'], enbek: ['Enbek.kz', 'мемлекеттік еңбек биржасы'], hh: ['HeadHunter', 'жекеменшік компаниялар'] };
  function jobsCard(a) {
    const d = a.data || {}, url = (u) => (/^https:\/\/([a-z0-9-]+\.)*(nobd\.edu\.kz|enbek\.kz|hh\.kz)\//.test(u || '') ? esc(u) : '');
    const li = (x) => {
      const meta = [x.hours ? `${x.hours} сағат жүктеме` : x.src === 'nobd' ? 'сағаты жазылмаған' : '', x.part ? 'толық емес күн' : '', x.temp ? 'уақытша' : '', x.lang].filter(Boolean).join(', ');
      return `<li><a href="${url(x.url)}" target="_blank" rel="noopener"><b>${esc(x.title)}</b><strong>${esc(pay(x))}</strong><span>${esc([x.org, x.place].filter(Boolean).join(', '))}</span>${meta ? `<span>${esc(meta)}</span>` : ''}${x.until ? `<em>Мерзімі: ${esc(plan.fmtDue ? plan.fmtDue(x.until) : x.until)}</em>` : ''}</a></li>`;
    };
    return `<div class="m-jobs">${Object.entries(JOB_SRC).map(([k, [name, about]]) => {
      const s = d[k] || {}, l = (s.items || []).filter((x) => x && url(x.url)), link = url((d.links || {})[k]);
      const all = link ? `<a class="m-g-open" href="${link}" target="_blank" rel="noopener">Сайттан қарау</a>` : '';
      if (!l.length) return `<section class="none"><h4>${name}<small>${s.down ? 'қазір жауап бермеді' : 'маған дәл сәйкесі табылмады'}</small></h4>${all}</section>`;
      return `<section><h4>${name}<small>${about}, ${s.total} орын</small></h4><ul>${l.slice(0, 3).map(li).join('')}</ul>${l.length > 3 ? `<details><summary>Тағы ${l.length - 3} орын</summary><ul>${l.slice(3).map(li).join('')}</ul></details>` : ''}${all}</section>`;
    }).join('')}</div>`;
  }

  /* Кешкі сұрау: бүгінгі істер бітті ме. Телефонда уақыты келгенде хабарлама шығады (Evening.kt), чатта осы карточка */
  const evening = {
    asks: () => store.get('groowin-asks', []).filter((x) => x && x.id && x.title && x.at),
    save(l) {
      store.set('groowin-asks', l.slice(-40));
      this.sync();
    },
    sync() {
      const t = iso(new Date());
      // Таңғы шолуға (Today.kt): чаттан білген істер мен мерзімсіз қадамдар саны.
      // Таңғы 10-ға дейінгі сұрақ көбіне кешегі кеш туралы (checkin.time), оны бүгінгі іс демейміз
      try { if (window.GroowinApp && window.GroowinApp.setWidget) window.GroowinApp.setWidget('day', JSON.stringify({ tm: store.get('groowin-ev-times', {}), ck: checkin.waiting().filter((x) => new Date(x.at).getHours() >= 10).slice(0, 12).map((x) => ({ at: x.at, about: cut(x.about, 90) })), open: plan.read().filter((x) => !x.done && !x.due).length })); } catch (e) {}
      try { if (window.GroowinApp && window.GroowinApp.setEvening) window.GroowinApp.setWidget('asks', JSON.stringify({ l: this.asks().filter((x) => !x.st && x.at.slice(0, 10) >= t).slice(-15).map((x) => ({ id: x.id, title: cut(x.title, 90), at: x.at })) })); } catch (e) {}
    },
    track(id, title, at) { this.save([...this.asks().filter((x) => x.id !== id), { id, title, at }]); },
    drop(id) { this.save(this.asks().filter((x) => x.id !== id)); },
    time() { try { const A = window.GroowinApp; if (A && A.eveningTime) return A.eveningOn() ? A.eveningTime() : ''; } catch (e) {} return '21:00'; },
    now: () => { const d = new Date(); return iso(d) + ' ' + d.toTimeString().slice(0, 5); },
    items() {
      const n = this.now(), t = n.slice(0, 10), from = iso(new Date(Date.now() - 3 * 864e5));
      return [
        ...plan.read().filter((x) => !x.done && x.due === t).map((x) => ({ id: x.id, kind: 't', title: x.task })),
        ...this.asks().filter((x) => !x.st && x.at.slice(0, 10) === t && x.at <= n).map((x) => ({ id: x.id, kind: 'r', title: x.title })),
        ...plan.read().filter((x) => !x.done && x.due && x.due < t && x.due >= from).map((x) => ({ id: x.id, kind: 't', title: x.task, late: true })),
      ].slice(0, 8);
    },
    open: () => { const m = [...chat].reverse().find((x) => (x.actions || []).some((a) => a && a.do === 'evening')); return m && iso(new Date(m.at)) === iso(new Date()) && m.actions[0].items.some((x) => !x.st) ? m : null; },
    ask() {
      if (busy || this.open()) return;
      const items = this.items();
      if (!items.length) return;
      store.set('groowin-evening', iso(new Date()));
      const n = firstName(), hi = n ? `${n}, күнің` : 'Күнің';
      chat.push({ role: 'assistant', local: true, at: Date.now(), content: items.length === 1 ? `${hi} қалай өтті? Мына ісің бітті ме?` : `${hi} қалай өтті? Бүгінгі істеріңді сұрайын, қайсысы бітті?`, actions: [{ do: 'evening', items }] });
      saveChat(); renderChat();
    },
    // Маэстро ашылғанда: уақыты келсе, күніне бір рет өзі сұрайды
    maybe() { const t = this.time(); if (t && this.now().slice(11) >= t && store.get('groowin-evening', '') !== iso(new Date()) && !interrupted()) this.ask(); },
    set(m, x, st) {
      if (x.st) return;
      const tom = iso(new Date(Date.now() + 864e5));
      if (x.kind === 't') { if (st === 'done') plan.toggle(x.id, true); else plan.updateTask(x.id, { due: tom }); } else {
        const old = this.asks().find((y) => y.id === x.id);
        this.save(this.asks().map((y) => (y.id === x.id ? { ...y, st } : y)));
        if (st === 'later') {
          const at = tom + ' ' + (old ? old.at.slice(11) : '18:00'), r = alarms.can() ? alarms.set({ id: 'm' + Date.now(), title: x.title, text: '', at }) : {};
          if (r.ok) this.track(r.id, x.title, at); else plan.addTask(x.title, tom, '');
        }
      }
      x.st = st;
      saveChat(); renderChat();
      const l = m.actions[0].items;
      if (l.some((y) => !y.st)) return;
      const names = (s) => l.filter((y) => y.st === s).map((y) => y.title).join('; ');
      if (deep.on) deep.set(false);
      if (!busy) say(['Бүгінгі істерім.', names('done') && `Бітті: ${names('done')}.`, names('later') && `Үлгермедім, ертеңге қалдырдым: ${names('later')}.`].filter(Boolean).join(' '));
    },
    // Хабарламадағы батырма: #evening=done:id,id немесе #evening=later:id
    answer(h) {
      this.ask();
      const m = this.open(), [st, ids] = h.split(':');
      if (!m || !/^(done|later)$/.test(st)) return;
      const want = (ids || '').split(',');
      m.actions[0].items.filter((x) => !x.st && want.includes(x.id)).forEach((x) => this.set(m, x, st));
    },
  };
  function eveningCard(a, i, m) {
    return `<ul class="m-eve">${(a.items || []).map((x, k) => `<li class="${x.st || ''}"><span>${esc(x.title)}${x.late ? '<small>кешіккен</small>' : ''}</span>${x.st ? `<em>${x.st === 'done' ? 'Бітті' : 'Ертеңге'}</em>` : `<span class="m-g-tail"><button type="button" class="m-g-go" data-eve="${m.at}:${k}:done">Бітті</button><button type="button" class="m-g-open" data-eve="${m.at}:${k}:later">Ертеңге</button></span>`}</li>`).join('')}</ul>`;
  }
  /* Маэстро өзі сұрайды: адам алдағы ісін айтса, модель сол сәтке сұрақ жазып қояды (checkin).
     Уақыты келгенде телефонға хабарландыру болып келеді, ал Маэстро ашылғанда чатқа сұрақ болып түседі.
     Тізім бөлек сақталады: чат тазаланса да, басқа құрылғыда да жоғалмайды (sync.js) */
  const checkin = {
    KEY: 'groowin-checkins', ARM: 'groowin-checkins-armed',
    read: () => store.get('groowin-checkins', []).filter((x) => x && x.id && x.at && x.ask),
    waiting() { return this.read().filter((x) => x.st === 'wait').sort((a, b) => a.at - b.at); },
    save(l) {
      const old = l.filter((x) => x.st !== 'wait').sort((a, b) => b.at - a.at).slice(0, 12);
      store.set(this.KEY, [...l.filter((x) => x.st === 'wait'), ...old]);
      this.arm(); habit.badge();
    },
    set(id, ch) { this.save(this.read().map((x) => (x.id === id ? { ...x, ...ch } : x))); document.dispatchEvent(new CustomEvent('groowin:local')); },
    // Түнде мазаламаймыз: 08:00-ге дейінгісі 09:00-ге, 22:00-ден кейінгісі ертеңгі 09:00-ге жылжиды
    time(v) {
      const d = new Date(String(v || '').trim().replace(' ', 'T').slice(0, 16));
      if (!Number.isFinite(d.getTime())) return 0;
      if (d.getHours() >= 22) d.setDate(d.getDate() + 1);
      if (d.getHours() >= 22 || d.getHours() < 8) d.setHours(9, 0, 0, 0);
      return d.getTime() > Date.now() + 60e3 && d.getTime() < Date.now() + 45 * 864e5 ? d.getTime() : 0;
    },
    add(a) {
      const at = this.time(a.at), ask = cut(a.ask, 300), about = cut(a.about, 90);
      if (!at || ask.length < 5) return null;
      const l = this.read(), w = this.waiting(), day = iso(new Date(at));
      const same = w.find((x) => iso(new Date(x.at)) === day && about && x.about.toLowerCase() === about.toLowerCase());
      if (!same && (w.length >= 12 || w.filter((x) => iso(new Date(x.at)) === day).length >= 3)) return null;
      const r = { id: 'ck' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), at, about, ask, next: (Array.isArray(a.answers) ? a.answers : []).filter((x) => typeof x === 'string' && x.trim()).map((x) => cut(x, 40)).slice(0, 3), st: 'wait' };
      this.save([...l.filter((x) => x !== same && !(same && x.id === same.id)), r]);
      return r;
    },
    // Телефон: күтіп тұрғандарына дабыл қойылады, болдырылмаса не сұралып қойса алынады
    arm() {
      evening.sync();
      if (!alarms.can()) return;
      const was = store.get(this.ARM, {}), now = {};
      const p = (n) => String(n).padStart(2, '0');
      this.waiting().forEach((x) => {
        if (was[x.id] === x.at || x.at <= Date.now()) { now[x.id] = x.at; return; }
        const d = new Date(x.at);
        if (alarms.set({ id: x.id, title: 'Маэстро', text: x.ask, at: `${iso(d)} ${p(d.getHours())}:${p(d.getMinutes())}` }).ok) now[x.id] = x.at;
      });
      Object.keys(was).forEach((id) => { if (!now[id]) alarms.cancel(id); });
      store.set(this.ARM, now);
    },
    ready() { return this.waiting().filter((x) => x.at <= Date.now()); },
    /** Уақыты келгенін чатқа түсіреді. true — сұрақ қойылды */
    maybe() {
      const all = this.ready();
      if (!all.length || busy || interrupted()) return false;
      const fresh = all.filter((x) => Date.now() - x.at < 3 * 864e5).slice(-2); // үш күннен ескісін сұраудың мәні жоқ
      const l = this.read();
      l.forEach((x) => { if (all.some((y) => y.id === x.id)) x.st = fresh.some((y) => y.id === x.id) ? 'asked' : 'off'; });
      if (fresh.length) {
        // Уақыты екі құрылғыда бірдей шығуы керек: сонда синхрон сұрақты қайталамайды
        const last = Math.max(0, ...chat.map((m) => m.at || 0)), x = fresh[fresh.length - 1];
        chat.push({ role: 'assistant', ck: x.id, at: Math.max(x.at, last + 1), content: fresh.map((y) => y.ask).join('\n\n'), next: x.next || [] });
        saveChat();
      }
      this.save(l);
      renderChat();
      return fresh.length > 0;
    },
    /** Хабарландыру осы тізімдікі ме: Inbox.kt жазбасының id-і «n<уақыт>-<hash>» */
    mine(note) {
      const h = (t) => { let n = 0; for (const c of t) n = (Math.imul(n, 31) + c.charCodeAt(0)) | 0; return (n >>> 0).toString(16); };
      const end = String(note).split('-').pop();
      return this.read().some((x) => h('a:' + x.id) === end);
    },
    tap(note) { if (!this.mine(note)) return false; openMaestro('chat'); return true; },
    text() {
      const w = this.waiting(), p = this.read().filter((x) => x.st === 'asked').sort((a, b) => b.at - a.at).slice(0, 5);
      const t = (x) => { const d = new Date(x.at); return `${iso(d)} ${d.toTimeString().slice(0, 5)}`; };
      return (w.length ? w.map((x) => `- ${t(x)} | ${x.about} | «${x.ask}»`).join('\n') : 'жоқ') + (p.length ? '\nБҰРЫН ҚОЙҒАН СҰРАҚТАРЫҢ (жаңа сұрақ бұларға ұқсамасын, басталуы да басқа болсын): ' + p.map((x) => `«${x.ask}»`).join(' ') : '');
    },
    card(a) {
      const x = a.id && this.read().find((y) => y.id === a.id);
      if (!x || x.st !== 'wait') return '';
      const d = new Date(x.at), day = iso(d), tom = iso(new Date(Date.now() + 864e5));
      const when = day === iso(new Date()) ? 'Бүгін' : day === tom ? 'Ертең' : plan.fmtDue(day);
      return `<div class="m-gcard"><span class="m-g-what">${esc(x.about || 'Қалай өткенін сұраймын')}<small>${esc(when)}, ${d.toTimeString().slice(0, 5)}, өзім сұраймын</small></span><span class="m-g-tail"><button type="button" class="m-g-open" data-ck-off="${esc(x.id)}">Сұрама</button></span></div>`;
    },
  };
  window.groowinCheckins = { get: () => checkin.read(), adopt(l) { store.set(checkin.KEY, l); checkin.arm(); habit.badge(); if (dlg.open) { checkin.maybe(); renderChat(); } }, tap: (id) => checkin.tap(id) };
  /* Әдет: ұсыныс (санағы habits.js-те). Күніне бір ұсыныстан артық емес */
  const habit = {
    H: window.groowinHabits,
    // «әдет байқауды өшір/қос»: ЖИ-ге жібермей, осы жерде орындаймыз
    command(text) {
      const x = /^\s*(?:маэстро[,!]?\s+)?әдет\S*\s+байқау\S*\s+(қос|өшір|тоқтат)\S*[.!]?\s*$/i.exec(text);
      if (!x || !this.H || !this.H.can()) return false;
      const on = /^қос/i.test(x[1]);
      if (on !== this.H.read().on) this.H.turn(on);
      chat.push({ role: 'user', content: text, at: Date.now() }, { role: 'assistant', local: true, at: Date.now(), content: on ? 'Әдетіңді байқап жүремін. Дерек тек осы телефонда қалады.' : 'Тоқтаттым, жиналған деректі өшірдім.' });
      saveChat(); renderChat();
      return true;
    },
    waiting: () => chat.some((m) => Date.now() - m.at < 3 * 864e5 && (m.actions || []).some((a) => a && a.do === 'habit' && !a.st)),
    push(content, a) { chat.push({ role: 'assistant', local: true, at: Date.now(), content, actions: [{ do: 'habit', ...a }] }); saveChat(); renderChat(); },
    due() {
      if (!this.H || !this.H.can() || busy || interrupted() || this.waiting() || evening.open() || checkin.ready().length) return null;
      return store.get('groowin-habit-day', '') === iso(new Date()) ? null : this.H.next();
    },
    badge() { fab.classList.toggle('has-tip', !!checkin.ready().length || !!this.due()); },
    maybe() {
      fab.classList.remove('has-tip');
      const d = this.due();
      if (!d) return;
      store.set('groowin-habit-day', iso(new Date()));
      this.H.mark(d.k);
      this.push(this.H.text(d), { kind: 'tip', h: d });
    },
    answer(m, i, yes) {
      const a = m && m.actions && m.actions[i];
      if (!a || a.st) return;
      const r = this.H.answer(a.h, yes);
      a.st = !yes ? 'Жарайды, мұны қайта ұсынбаймын' : r ? `Қосылды: ${r.title}, ${window.groowinRoutines.when(r)}` : 'Қосылмады: «Күнделікті» тізімі толық сияқты';
      saveChat(); renderChat(); renderConn();
    },
    card: (a, i, m) => (a.st ? `<p class="m-habit">${esc(a.st)}</p>` : `<div class="m-habit"><button type="button" class="m-g-go" data-habit="${m.at}:${i}:1">Иә</button><button type="button" class="m-g-open" data-habit="${m.at}:${i}:0">Жоқ</button></div>`),
    // Хабарландыру басылды: дайындауды бастаймыз не жобаны ашамыз
    run(go) {
      const p = go.t === 'open' && byId(go.v);
      if (p && p.url) { window.groowinGo.open(window.groowinGo.projectItem(p)); return; }
      openMaestro('chat');
      if (go.t !== 'say') return;
      if (deep.on) deep.set(false);
      setTimeout(() => say(go.v), 350);
    },
  };
  /* Алғаш кірген адамға Маэстро өзін таныстырады. ЖИ шақырылмайды, сондықтан қызметтер бос болмаса да шығады */
  const intro = {
    KEY: 'groowin-intro',
    blank: () => !chat.length && !archive().length && !memory.read().length && !plan.read().length && !(window.groowinCode && window.groowinCode.recent().length),
    push() {
      const n = firstName();
      store.set(this.KEY, 1);
      chat.push({ role: 'assistant', local: true, at: Date.now(), actions: [{ do: 'intro' }], content: `Сәлем${n ? ', ' + n : ''}! Мен Маэстромын, Groowin ішіндегі көмекшіңмін. Досыңа жазғандай жаза бер.\n\n- Кез келген тақырыпты түсіндіремін, есеп шығарамын\n- Жоспар, ҚМЖ, хат жазып беремін\n- Ойын мен анимация жасаймын, бірден іске қосасың${alarms.can() ? '\n- Уақыты келгенде телефоныңа еске саламын' : ''}\n\nБіреуін басып көр:` });
      saveChat(); renderChat();
    },
    // Бұлттағы деректер келген соң ғана шақырылады: басқа құрылғыда жүрген адам жаңа болып көрінбеуі керек
    auto(n = 0) {
      if (store.get(this.KEY, 0)) return;
      if (!this.blank()) { store.set(this.KEY, 1); return; }
      const sp = $('splash');
      if (location.hash || busy) return;
      if (document.visibilityState !== 'visible' || document.querySelector('dialog[open]') || (sp && getComputedStyle(sp).display !== 'none' && getComputedStyle(sp).visibility !== 'hidden')) { if (n < 20) setTimeout(() => this.auto(n + 1), 1500); return; }
      openMaestro('chat');
      this.push();
    },
    command(text) {
      if (!/^\s*(?:маэстро[,!]?\s+)?(?:өзіңді таныстыр\S*|(?:сен )?не істей аласың|не істей алатыныңды айт\S*)[.!?]*\s*$/i.test(text)) return false;
      chat.push({ role: 'user', local: true, content: text, at: Date.now() - 1 });
      this.push();
      return true;
    },
    card() {
      const T = window.groowinTheme, sw = (k, name, sub, on) => `<li class="conn-row"><span class="conn-txt"><b>${name}</b><small>${sub}</small></span><button type="button" class="conn-sw" role="switch" data-intro="${k}" aria-checked="${!!on}" aria-label="${name}"><i></i></button></li>`;
      const says = ['Неге аспан көк? Қарапайым түсіндір', 'Доптың секіруін анимация етіп жаса', 'Маған апталық жоспар құрып бер'];
      return `<div class="m-intro"><div class="m-starters">${says.map((x) => `<button type="button" class="chip" data-say="${esc(x)}">${esc(x)}</button>`).join('')}</div><ul class="conn-list">${T ? sw('winter', 'Қысқы режим', 'Экранда қар жауады', T.winter()) : ''}${V ? sw('voice', 'Дауыспен жауап беру', 'Жауабымды дауыстап оқимын', V.on()) : ''}</ul></div>`;
    },
    paint() { log.querySelectorAll('[data-intro]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.intro === 'voice' ? V.on() : window.groowinTheme.winter()))); },
  };
  document.addEventListener('groowin:pulled', () => setTimeout(() => intro.auto(), 1500));
  function gCard(a, i, m) {
    if (a && a.do === 'intro') return intro.card();
    if (a && a.do === 'habit') return habit.card(a, i, m);
    if (a && a.do === 'checkin') return checkin.card(a);
    if (a && a.do === 'code') return codeCard(a, i, m);
    if (a && a.do === 'jobs') return jobsCard(a);
    if (a && a.do === 'events') return window.groowinEvents ? window.groowinEvents.card(a) : '';
    if (a && a.do === 'files') return (a.items || []).map((x, k) => `<div class="m-gcard m-file"><span class="m-g-what">${esc(x.title)}<small>${esc(x.sub || '')}</small></span><button type="button" class="m-g-go" data-file="${m.at}:${i}:${k}">Ашу</button></div>`).join('');
    if (a && a.do === 'evening') return eveningCard(a, i, m);
    if (a && a.do === 'route') return routeCard(a, i, m);
    if (a && a.do === 'remind') { a.key = m.at + ':' + i; return remindCard(a); }
    if (a && a.do === 'email_draft') return mailCard(a, i, m);
    if (a && a.do === 'message') return msgCard(a, i, m);
    if (!a || (a.do !== 'calendar_add' && a.do !== 'drive_save')) return '';
    const cal = a.do === 'calendar_add';
    const what = cal ? `📅 ${esc(a.title || 'Оқиға')}<small>${esc([a.date && plan.fmtDue ? a.date : '', a.time || ''].filter(Boolean).join(' · '))}</small>` : `📄 ${esc(a.title || 'Құжат')}<small>Құжат (Word, Google Docs ашады)</small>`;
    let tail;
    if (a.state === 'intent') tail = intentTxt;
    else if (a.state === 'done' && cal && syncBad(a.sync)) tail = `<span class="m-g-err">${SYNC_TXT[a.sync][0]}</span>${intentBtn(m.at + ':' + i)}${SYNC_TXT[a.sync][1] && window.GroowinApp && window.GroowinApp.openSyncSettings ? '<button type="button" class="m-g-open" data-syncset>Синхрон</button>' : ''}`;
    else if (a.state === 'done') tail = `<span class="m-g-ok">✓ ${cal ? (a.sync === 'synced' ? 'Google Calendar-ға қосылды' : 'Күнтізбеге жазылды') + (a.where ? ' · ' + esc(a.where) : '') : 'Drive-қа сақталды'}</span>${a.alarm ? `<span class="m-g-ok">⏰ ${hm(a.alarm)}-де Groowin хабарландыру жібереді</span>` : ''}${a.sync && SYNC_TXT[a.sync] ? `<span class="${/^(master|cal_sync|gone)/.test(a.sync) ? 'm-g-err' : 'm-g-ok'}">${SYNC_TXT[a.sync][0]}</span>${SYNC_TXT[a.sync][1] && window.GroowinApp && window.GroowinApp.openSyncSettings ? '<button type="button" class="m-g-go" data-syncset>Синхронды қосу</button>' : ''}` : ''}${a.link ? `<button type="button" class="m-g-open" data-glink="${esc(a.link)}">Ашу</button>` : a.eid && window.GroowinApp && window.GroowinApp.openEvent ? `<button type="button" class="m-g-open" data-gev="${a.eid}:${a.start || 0}">Ашу</button>` : ''}`;
    else if (a.state === 'busy') tail = '<span class="m-g-ok">Жіберіп жатыр…</span>';
    else if (a.state === 'err') tail = `<span class="m-g-err">${esc(a.err || 'Қате')}</span>${cal ? intentBtn(m.at + ':' + i) : ''}<button type="button" class="m-g-go" ${cal && window.GroowinApp && window.GroowinApp.addEvent ? 'data-gnative' : cal ? 'data-gtpl' : 'data-gdoc'}="${m.at}:${i}">Қайталау</button>`;
    // Рұқсат сұралмайды: толтырылған оқиға не .doc файл
    else tail = cal
      ? (window.GroowinApp && window.GroowinApp.addEvent
        ? `<button type="button" class="m-g-go" data-gnative="${m.at}:${i}">📅 Күнтізбеге қосу</button>${window.GroowinApp.insertEvent ? `<button type="button" class="m-g-open" data-gintent="${m.at}:${i}">Күнтізбеде өзім сақтаймын</button>` : ''}`
        : `<button type="button" class="m-g-go" data-gtpl="${m.at}:${i}">${G_ICON} Күнтізбеге қосу</button>`)
      : `<button type="button" class="m-g-go" data-gdoc="${m.at}:${i}">${window.GroowinApp && window.GroowinApp.shareDoc ? 'Файл етіп жіберу' : 'Файл етіп жүктеу'}</button><button type="button" class="m-g-open" data-gcopy="${m.at}:${i}">Көшіру</button>`;
    return `<div class="m-gcard"><span class="m-g-what">${what}</span><span class="m-g-tail">${tail}</span></div>`;
  }

  // Android күнтізбесінен жауап: window.__cal(id, ok, мәтін)
  // Android рұқсат терезесінің нәтижесі
  const permDenied = {};
  window.__perm = (kind, ok) => { permDenied[kind] = !ok; renderConn(); };
  window.__calSync = (id, st) => {
    const [at, i] = String(id).split(':');
    const m = chat.find((x) => String(x.at) === at);
    const a = m && m.actions && m.actions[Number(i)];
    if (!a) return;
    a.sync = st; saveChat(); renderChat();
  };
  window.__cal = (id, ok, text, eid, start, alarm) => {
    const [at, i] = String(id).split(':');
    const m = chat.find((x) => String(x.at) === at);
    const a = m && m.actions && m.actions[Number(i)];
    if (!a) return;
    if (a.do === 'remind') { a.cal = ok ? 'done' : 'err'; a.calWhere = text; if (eid > 0) { a.eid = eid; a.start = start; } saveChat(); renderChat(); return; }
    if (ok) { a.state = 'done'; a.where = text; if (eid > 0) { a.eid = eid; a.start = start; } if (alarm > 0) a.alarm = alarm; a.sync = 'wait'; } else { a.state = 'err'; a.err = text; }
    saveChat(); renderChat();
  };
  function toastNote(text) { chat.push({ role: 'assistant', local: true, at: Date.now(), content: text }); saveChat(); renderChat(); }

  // Терең зерттеудің дереккөздері: нақты сілтемелер (сыртта ашылады)
  const deep = {
    on: false,
    set(v) {
      this.on = !!v;
      const b = $('m-deep'); if (!b) return;
      b.setAttribute('aria-pressed', String(this.on));
      $('m-input').placeholder = this.on ? 'Интернеттен не іздейін?' : 'Маэстроға жаз…';
    },
  };
  // Дереккөздер: сайт иконкасы + қысқа атауы (ұзын сілтеме көрсетілмейді)
  const SITE = { 'instagram.com': 'Instagram', 'threads.net': 'Threads', 'threads.com': 'Threads', '2gis.kz': '2ГИС', '2gis.ru': '2ГИС', 'youtube.com': 'YouTube', 'tiktok.com': 'TikTok', 'reddit.com': 'Reddit', 'facebook.com': 'Facebook', 'kaspi.kz': 'Kaspi', 'olx.kz': 'OLX', 'krisha.kz': 'Krisha', 'wikipedia.org': 'Уикипедия', 'tengrinews.kz': 'Tengrinews', 'zakon.kz': 'Zakon.kz', 'google.com': 'Google', 'vk.com': 'VK', 't.me': 'Telegram' };
  function srcList(list) {
    if (!Array.isArray(list) || !list.length) return '';
    const safe = list.filter((x) => x && /^https:\/\//.test(x.url));
    if (!safe.length) return '';
    const host = (x) => {
      const t = String(x.title || '').trim().toLowerCase();
      if (/^[a-z0-9.-]+\.[a-z]{2,}$/.test(t)) return t.replace(/^www\./, '');
      try { return new URL(x.url).hostname.replace(/^www\./, ''); } catch (e) { return ''; }
    };
    const name = (h, x) => { const k = Object.keys(SITE).find((d) => h === d || h.endsWith('.' + d)); return k ? SITE[k] : h || String(x.title || 'сайт').slice(0, 40); };
    return `<details class="m-src" open><summary>Дереккөздер (${safe.length})</summary><ol>${safe.map((x) => { const h = host(x); return `<li><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer" title="${esc(h)}">${h ? `<img src="https://www.google.com/s2/favicons?domain=${encodeURIComponent(h)}&sz=32" alt="" width="16" height="16" loading="lazy" onerror="this.remove()">` : ''}<span>${esc(name(h, x))}</span></a></li>`; }).join('')}</ol></details>`;
  }
  // Сурет: {"do":"images","query":"<ағылшынша>"} — pics.js Commons/Openverse-тен толтырады
  const pics = (m) => (m.actions || []).filter((a) => a && a.do === 'images' && a.query).slice(0, 2)
    .map((a) => `<div class="pics" data-pics="${esc(String(a.query).slice(0, 80))}" data-pics-n="${Math.max(2, Math.min(8, parseInt(a.n, 10) || 4))}"></div>`).join('');
  function bubble(m) {
    if (m.role === 'user') return `<li class="m-msg me"><div class="m-body">${m.doc ? `<span class="m-doc">📄 <b>${esc(m.doc.name)}</b><small>${docSize(m.doc.text)}</small></span>` : ''}<p>${esc(m.content)}</p></div></li>`;
    if (m.wait) return waitBubble(m);
    const known = knownUrls();
    const acts = (m.actions || []).map((a) => actionButton(a, known)).filter(Boolean).join('');
    const viz = (m.actions || []).filter((a) => a && (a.do === 'show' || a.do === 'draw')).slice(0, 2)
      .map((a) => (a.do === 'show' ? (window.groowinViz ? window.groowinViz(a.kind, a.caption) : '') : (window.groowinDraw ? window.groowinDraw(a) : ''))).join('');
    const gacts = (m.actions || []).map((a, i) => gCard(a, i, m)).filter(Boolean).join('');
    const notes = (m.notes || []).map((n) => (typeof n === 'string' ? { text: n } : n))
      .map((n) => (n.project ? `<li><button type="button" class="m-note-link" data-goplan="${esc(n.project)}">${esc(n.text)}</button></li>` : `<li>${esc(n.text)}</li>`)).join('');
    return `<li class="m-msg ai${m.error ? ' err' : ''}" data-at="${m.at || ''}">
      <div class="m-body">${(m.steps || []).length ? `<details class="m-steps"><summary>${m.steps.length} қадам жасады</summary><ul>${m.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>` : ''}${md(String(m.content || '').replace(/ ?[([`]*\blab:[a-z0-9-]+[)\]`]*/g, ''))}${pics(m)}${srcList(m.sources)}${m.error ? '<button type="button" class="m-retry" data-retry>Қайта жіберу ↻</button>' : ''}${viz}${gacts}${notes ? `<ul class="m-notes">${notes}</ul>` : ''}${acts ? `<div class="m-acts">${acts}</div>` : ''}${sayBtn(m)}</div>
    </li>`;
  }
  // Келесі сұраққа ұсыныс: тек соңғы жауаптың астында
  function nextChips(m) {
    const list = (Array.isArray(m.next) ? m.next : []).filter((x) => typeof x === 'string' && x.trim()).slice(0, 3);
    return list.length ? `<li class="m-next">${list.map((x, i) => `<button type="button" class="chip" style="--i:${i}" data-say="${esc(x.slice(0, 120))}"><span>${esc(x.slice(0, 120))}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>`).join('')}</li>` : '';
  }

  /* Жауапты түзету: бірден қайта жазады; бір өтініш екінші рет қайталанса, ол әдет деп есте сақталады */
  const FIX = {
    short: { name: 'Қысқарақ', ask: 'Соны қысқарақ айтшы', fact: 'Қысқа жауапты ұнатады', not: 'full' },
    simple: { name: 'Қарапайымырақ', ask: 'Соны қарапайымырақ түсіндірші, өмірден мысалмен', fact: 'Қарапайым тілмен, мысалмен түсіндіргенді ұнатады' },
    full: { name: 'Толығырақ', ask: 'Соны толығырақ айтшы', fact: 'Толық, егжей-тегжейлі жауапты ұнатады', not: 'short' },
    wrong: { name: 'Қате бар', ask: 'Бұл жауапта қате бар сияқты. Қайта тексеріп, түзетіп берші' },
  };
  function fixRow(m, open) {
    if (m.error || m.local || m.ck || m.wait) return '';
    return `<li class="m-fix">${open ? Object.entries(FIX).map(([k, v]) => `<button type="button" class="chip" data-fix="${k}">${v.name}</button>`).join('') : '<button type="button" data-fix-open>Жауапты түзету</button>'}</li>`;
  }
  async function fix(k) {
    const f = FIX[k];
    if (!f || busy) return;
    if (deep.on) deep.set(false);
    let saved = null;
    if (f.fact) {
      const n = store.get('groowin-style', {});
      n[k] = (n[k] || 0) + 1;
      if (f.not) n[f.not] = 0;
      store.set('groowin-style', n);
      if (n[k] >= 2) {
        const opp = f.not && memory.read().find((m) => m.fact === FIX[f.not].fact);
        if (opp) memory.remove(opp.id);
        saved = memory.add(f.fact);
      }
    }
    await say(f.ask);
    const last = chat[chat.length - 1];
    if (saved && last && last.role === 'assistant') { last.notes = [...(last.notes || []), { text: 'Есімде сақтадым: ' + saved.fact }]; saveChat(); renderChat(); }
  }

  const STARTERS = [
    'Бүгін сабақта не көрсетейін?',
    'Ом заңы бойынша зертхана тап',
    'Маған апталық жоба құрып бер',
    'Не жаңалық бар?',
  ];

  /* Өзі бастайтын сәт: бүгінгі жағдайға қарап сәлемдесу мен ұсыныстар (ЖИ-ге сұрау жібермейді) */
  function today() {
    const t = iso(new Date());
    const tom = iso(new Date(Date.now() + 864e5));
    const open = plan.read().filter((x) => !x.done && x.due);
    return {
      late: open.filter((x) => x.due < t),
      now: open.filter((x) => x.due === t),
      tomorrow: open.filter((x) => x.due === tom),
    };
  }
  // Осы апта: дүйсенбіден бері орындалғаны, қалғаны, алдағы 7 күн
  function week() {
    const d = new Date(); d.setHours(0, 0, 0, 0);
    const mon = d.getTime() - ((d.getDay() + 6) % 7) * 864e5;
    const t = iso(new Date()), end = iso(new Date(Date.now() + 7 * 864e5));
    const all = plan.read();
    return {
      done: all.filter((x) => x.done && (x.doneAt || x.at || 0) >= mon),
      open: all.filter((x) => !x.done),
      late: all.filter((x) => !x.done && x.due && x.due < t),
      next: all.filter((x) => !x.done && x.due && x.due >= t && x.due <= end),
    };
  }
  const weekTime = () => { const d = new Date(); return (d.getDay() === 0 && d.getHours() >= 14) || (d.getDay() === 1 && d.getHours() < 12); };

  const firstName = () => ((window.groowinUser && window.groowinUser()) || '').trim().split(/\s+/)[0];
  const q = (t) => `«${t.length > 40 ? t.slice(0, 39) + '…' : t}»`;

  function summary() {
    const d = today();
    const part = daypart();
    if (weekTime() && plan.read().length) { const w = week(); return `Апта қорытындысы: ${w.done.length} қадам орындалды, ${w.open.length} қалды${w.late.length ? `, ${w.late.length} кешікті` : ''}. Келесі аптаны бірге жоспарлайық па?`; }
    if (d.late.length) return `${d.late.length} қадамның мерзімі өтіп кетті: ${q(d.late[0].task)}. Қайта жоспарлап берейін бе?`;
    if (d.now.length) return `Бүгін ${d.now.length} қадам бар: ${q(d.now[0].task)}${d.now.length > 1 ? ' және тағы басқа' : ''}.`;
    if ((part === 'кеш' || part === 'түн') && d.tomorrow.length) return `Ертең ${d.tomorrow.length} қадам күтіп тұр: ${q(d.tomorrow[0].task)}. Бүгін дайындалып қояйық па?`;
    return '';
  }

  function starters() {
    const d = today();
    const part = daypart();
    const wd = new Date().getDay();
    const list = [];
    if (weekTime() && plan.read().length) list.push('Апталық есеп пен келесі аптаның жоспарын жаса');
    if (d.late.length) list.push('Кешіккен қадамдарымды қайта жоспарла');
    if (d.now.length) list.push('Бүгінгі қадамдарыма көмектес');
    if (part === 'таң' && wd > 0 && wd < 6) list.push('Бүгінгі сабаққа тез дайындалайық');
    if (part === 'кеш' || part === 'түн') list.push('Ертеңге не дайындаймын?');
    if (wd === 0 || wd === 6) list.push('Келесі аптаға жоспар құр');
    if ((unemData() || { tx: [] }).tx.length) list.push('Осы айда ақшам қайда кетті?');
    list.push('Маған апталық жоба құрып бер', 'Қызық бір физика дерегін айтшы', 'Ом заңы бойынша зертхана тап');
    return [...new Set(list)].slice(0, 4);
  }

  const G_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" width="22" height="22"><path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3z"/><path fill="#34A853" d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22z"/><path fill="#FBBC05" d="M6.4 14c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2V7.4H3.1A10 10 0 0 0 2 12c0 1.6.4 3.1 1.1 4.6L6.4 14z"/><path fill="#EA4335" d="M12 6c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.4L6.4 10C7.2 7.7 9.4 6 12 6z"/></svg>';
  const PLUG = '<svg viewBox="0 0 24 24" aria-hidden="true" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0V8zM12 17v4"/></svg>';
  function gChip() {
    const c = conn.read();
    const n = (IOS ? 1 : 2) + ['unem', 'wiki'].filter((k) => c[k]).length;
    return `<button type="button" class="m-conn-btn" data-openconn title="Маэстро қандай деректерді көреді">${PLUG}<span>Қосылымдар</span><b>${n}</b></button>`;
  }

  /* ---------- Профильдегі «Қосылымдар» тізімі ---------- */
  const CONN_ICON = {
    unem: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="3" fill="#D3E7CB" stroke="#3A8A4C" stroke-width="1.8"/><path d="M3 10h18" stroke="#3A8A4C" stroke-width="1.8"/><circle cx="16.5" cy="14.5" r="1.6" fill="#3A8A4C"/></svg>',
    wiki: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="#CFE0F5" stroke="#2F6BD8" stroke-width="1.8"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" fill="none" stroke="#2F6BD8" stroke-width="1.5"/></svg>',
    cal: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3" fill="#fff" stroke="#4285F4" stroke-width="1.8"/><path d="M3 10h18" stroke="#4285F4" stroke-width="1.8"/><path d="M8 3v4M16 3v4" stroke="#4285F4" stroke-width="1.8" stroke-linecap="round"/><text x="12" y="18.5" text-anchor="middle" font-size="7" font-weight="700" fill="#EA4335" font-family="Arial">31</text></svg>',
    widget: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="8" height="8" rx="2.5" fill="#1C1B19"/><rect x="13" y="3" width="8" height="8" rx="2.5" fill="#F2DDAE" stroke="#C98A1B" stroke-width="1.6"/><rect x="3" y="13" width="8" height="8" rx="2.5" fill="#D3E7CB" stroke="#3A8A4C" stroke-width="1.6"/><rect x="13" y="13" width="8" height="8" rx="2.5" fill="#CFE0F5" stroke="#2F6BD8" stroke-width="1.6"/></svg>',
    drive: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 3h7l6.5 11-3.5 6h-13L2 14z" fill="none"/><path d="M8.5 3h7L22 14h-7z" fill="#FBBC05"/><path d="M8.5 3L2 14l3.5 6 6.5-11z" fill="#34A853"/><path d="M5.5 20h13l3.5-6H9z" fill="#4285F4"/></svg>',
    board: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="13" rx="2" fill="#F2DDAE" stroke="#C98A1B" stroke-width="1.8"/><path d="M8 21l4-4 4 4M7 9h6M7 12h9" stroke="#C98A1B" stroke-width="1.8" stroke-linecap="round" fill="none"/></svg>',
    gmail: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5" fill="#fff" stroke="#D0583A" stroke-width="1.8"/><path d="M3.8 6.5 12 13l8.2-6.5" fill="none" stroke="#EA4335" stroke-width="1.8" stroke-linejoin="round"/></svg>',
    bell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z" fill="#F7D9CF" stroke="#D0583A" stroke-width="1.8" stroke-linejoin="round"/><path d="M10 20a2 2 0 0 0 4 0" fill="none" stroke="#D0583A" stroke-width="1.8" stroke-linecap="round"/></svg>',
    weather: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="9" r="4" fill="#F2DDAE" stroke="#C98A1B" stroke-width="1.8"/><path d="M8 20h9a3.5 3.5 0 0 0 0-7 5 5 0 0 0-9.6 1.5A2.8 2.8 0 0 0 8 20z" fill="#CFE0F5" stroke="#2F6BD8" stroke-width="1.8" stroke-linejoin="round"/></svg>',
    soon: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="#E2D6F3" stroke="#7A5BC7" stroke-width="1.8"/><path d="M12 7v5l3 2" fill="none" stroke="#7A5BC7" stroke-width="1.8" stroke-linecap="round"/></svg>',
  };
  const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function renderConn() {
    const box = document.getElementById('conn-list');
    if (!box) return;
    const c = conn.read();
    const n = (unemData() || { tx: [] }).tx.length;
    const sw = (k) => `<button type="button" class="conn-sw" role="switch" aria-checked="${!!c[k]}" data-conn-toggle="${k}" aria-label="Қосу/өшіру"><i></i></button>`;
    const on = '<span class="conn-on">қосулы</span>';
    const app = !!(window.GroowinApp && window.GroowinApp.addEvent);
    const acc = window.groowinAccount && window.groowinAccount.user && window.groowinAccount.user();
    const al = alarms.can() ? alarms.list() : null;
    const calOk = app && window.GroowinApp.calPerm ? window.GroowinApp.calPerm() : app;
    const wxs = wx.read();
    const row = (ic, title, sub, tail) => `<li class="conn-row"><span class="conn-ic">${CONN_ICON[ic]}</span><span class="conn-txt"><b>${title}</b><small>${sub}</small></span>${tail}</li>`;
    // Уақыты бар жол: сағаты мәтін астында, қосқышы басқа жолдардағыдай оң жақта
    const timed = (title, k, on, time, yes, no) => row('bell', title, on ? yes : no, `<button type="button" class="conn-sw" role="switch" aria-checked="${!!on}" data-${k} aria-label="${title}: қосу не өшіру"><i></i></button>`)
      .replace('</small></span>', '</small>' + (on && time ? `<input type="time" class="conn-time" data-${k}-time value="${time}" aria-label="${title} уақыты">` : '') + '</span>');
    box.innerHTML = [
      row('unem', 'Үнем', n ? `Шығындар қорытындысы · ${n} жазба` : 'Бұл құрылғыда әзірге жазба жоқ', sw('unem')),
      row('wiki', 'Уикипедия', 'Маэстро фактіні Уикипедиядан тексереді', sw('wiki')),
      row('board', 'Groowin платформасы', acc ? 'Кітапхана (оқулықтар, беттерімен), ҚМЖ, жоспарлағыш, материалдар' : 'Жоғарыда аккаунтқа кірсең, Маэстро кітапхана мен ҚМЖ-ларыңды көреді', acc ? on : '<span class="conn-off">кіру керек</span>'),
      IOS ? '' : row('cal', 'Күнтізбе', !app ? 'Оқиға Google Calendar-да дайын тұрып ашылады'
        : calOk ? 'Маэстро телефон күнтізбесін көреді және оған жазады (Google-мен синхрон)'
        : permDenied.calendar ? 'Рұқсат берілмеді. Баптаудан «Күнтізбе» рұқсатын қос' : 'Қоссаң, телефон бір рет рұқсат сұрайды',
        !app ? on : calOk ? on : permDenied.calendar ? '<button type="button" class="conn-btn" data-appset>Баптау</button>' : '<button type="button" class="conn-btn" data-calperm>Қосу</button>'),
      (window.groowinInbox && window.groowinInbox.row(CONN_ICON.bell)) || (window.groowinPush && window.groowinPush.row(CONN_ICON.bell)) || row('bell', 'Хабарландыру', alarms.can() ? (al && al.notif ? `Маэстро нақты уақытта хабарландыру жібереді${al.alarms.length ? ' · алдағы: ' + al.alarms.length : ''}` : 'Хабарландыруға рұқсат керек') : 'Хабарландыру тек Groowin қосымшасында (сайтта жоспарға қосылады)', alarms.can() ? (al && al.notif ? on : '<button type="button" class="conn-btn" data-notif>Рұқсат беру</button>') : '<span class="conn-off">қосымшада</span>'),
      row('weather', 'Ауа райы', wxs.lat ? `${esc(wxs.city)} · <button type="button" class="conn-link" data-wx-city>қаланы ауыстыру</button>` : '<button type="button" class="conn-link" data-wx-city>Қаланы көрсет</button>', sw('weather')),
      app && window.GroowinApp.setMorning ? timed('Таңғы шолу', 'morning', window.GroowinApp.morningOn(), window.GroowinApp.setMorningTime && window.GroowinApp.morningTime(),
        'Күнде осы уақытта: ауа райы, бүгінгі жоспар, мереке не тарихи күн', 'Өшірулі. Қоссаң, күнде таңертең ауа райы, жоспар, мереке хабарланады') : '',
      app && window.GroowinApp.setEvening ? timed('Кешкі сұрау', 'evening', window.GroowinApp.eveningOn(), window.GroowinApp.eveningTime(),
        'Бүгінгі ісің бітті ме деп Маэстро өзі сұрайды. Іс болмаса, хабарлама келмейді', 'Өшірулі. Қоссаң, кешке Маэстро бүгінгі істеріңді сұрайды') : '',
      app ? row('widget', 'Үй экраны виджеті', window.GroowinApp.hasWidget && window.GroowinApp.hasWidget() ? 'Орнатылған. Жоғары-төмен сырғытсаң, келесі шығады: жоспар, English сөзі, мереке, физика' : window.GroowinApp.canPinWidget && window.GroowinApp.canPinWidget() ? 'Бір ұзын плитка, сырғытсаң ауысады: жоспар, English сөзі, мереке, физика'
        : window.GroowinApp.pinWidget ? 'Үй экранын ұзақ бас → Виджеттер → Groowin' : 'Қосымшаны жаңарт: Профиль → жаңарту. Сосын үй экранын ұзақ бас → Виджеттер → Groowin',
        window.GroowinApp.hasWidget && window.GroowinApp.hasWidget() ? '<span class="conn-on conn-ok">✓ қосылды</span>' : window.GroowinApp.canPinWidget && window.GroowinApp.canPinWidget() ? '<button type="button" class="conn-btn" data-pinw>Қосу</button>' : '<span class="conn-off">қолмен</span>') : '',
    ].join('');
  }
  window.groowinRenderConn = renderConn;
  window.groowinCity = () => wx.read();
  document.addEventListener('change', (e) => {
    const ti = e.target.closest && e.target.closest('[data-morning-time], [data-evening-time]');
    if (!ti || !ti.value) return;
    const [h, m] = ti.value.split(':').map(Number);
    try { if ('eveningTime' in ti.dataset) window.GroowinApp.setEvening(true, h, m); else window.GroowinApp.setMorningTime(h, m); } catch (er) {}
    renderConn();
  });
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-conn-toggle]');
    if (t) { conn.toggle(t.dataset.connToggle); renderConn(); return; }
    if (e.target.closest('#conn-list [data-notif]')) { alarms.ask(); setTimeout(renderConn, 2500); return; }
    const wc = e.target.closest('[data-wx-city]');
    if (wc) {
      const v = prompt('Қай қала? (мысалы: Алматы, Шымкент)', wx.read().city || '');
      if (v && v.trim()) wx.setCity(v.trim()).catch((er) => alert(er.message));
      return;
    }
    if (e.target.closest('[data-morning-time], [data-evening-time]')) return;
    if (e.target.closest('[data-evening]')) { const [h, m] = window.GroowinApp.eveningTime().split(':').map(Number); window.GroowinApp.setEvening(!window.GroowinApp.eveningOn(), h, m); renderConn(); return; }
    if (e.target.closest('[data-morning]')) { window.GroowinApp.setMorning(!window.GroowinApp.morningOn()); renderConn(); return; }
    if (e.target.closest('[data-calperm]')) { window.GroowinApp.askCalendar(); return; }
    if (e.target.closest('[data-pinw]')) { window.GroowinApp.pinWidget(); let n = 0; const t = setInterval(() => { renderConn(); if (++n > 30 || window.GroowinApp.hasWidget()) clearInterval(t); }, 1500); return; }
    if (e.target.closest('[data-appset]')) { window.GroowinApp.appSettings(); return; }
    if (e.target.closest('#account-open')) setTimeout(renderConn, 0);
  });
  function renderMemory() {
    const box = $('m-mem');
    if (!box) return;
    const list = memory.read();
    box.innerHTML = list.length
      ? `<p class="m-mem-title">Мен сен туралы білетінім</p><ul>${list.map((m) => `<li><span>${esc(m.fact)}</span><button type="button" data-forget="${esc(m.id)}" aria-label="Ұмыту">×</button></li>`).join('')}</ul>`
      : '';
    const chip = $('m-mem-chip');
    if (chip) { chip.hidden = !list.length; chip.innerHTML = `${window.groowinArt('bulb', 'Есімде', 'ochre')}<span>Есімде</span><b>${list.length}</b>`; }
  }

  function renderChat() {
    if (!chat.length) {
      const name = firstName();
      const sum = summary(), R = window.groowinRobot, hi = R.hello(name);
      log.innerHTML = `<li class="m-hello">
        ${R.html('big')}
        <p class="m-hello-title">${esc(hi.title)}</p>
        <p class="m-hello-say">${esc(hi.line)}</p>
        ${sum ? `<p class="m-hello-sum">${esc(sum)}</p>` : ''}
        ${sum ? '<button type="button" class="m-note-link" data-goplan="">Жобаларымды ашу</button>' : ''}
        <div class="m-starters">${starters().map((x) => `<button type="button" class="chip" data-say="${esc(x)}">${esc(x)}</button>`).join('')}</div>
        <div class="m-conn">${gChip()}<button type="button" class="m-conn-btn" id="m-mem-chip" hidden></button></div>
        <div class="m-mem" id="m-mem" hidden></div>
        ${progHtml()}
        ${histHtml()}
      </li>`;
      renderMemory();
    } else {
      const last = chat[chat.length - 1];
      log.innerHTML = chat.map(bubble).join('') + (!busy && last && last.role === 'assistant' ? nextChips(last) + fixRow(last) : '') + (busy ? '<li class="m-msg ai typing"><div class="m-body"><span class="think">' + window.groowinRobot.html('mini').replace('rb mini', 'rb mini think') + '<span class="dots"><i></i><i></i><i></i></span><span id="m-think"></span></span><button type="button" class="m-stop" data-stop aria-label="Тоқтату">Тоқтату</button></div></li>' : '')
        + (interrupted() ? '<li class="m-next"><button type="button" class="chip m-resume" data-retry><span>Жауап толмай қалды. Жалғастыру</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></li>' : '');
    }
    window.groowinRobot.mood(busy ? 'think' : '');
    $('m-clear').hidden = !chat.length;
    typeset(log);
    scrollEnd();
  }

  /* Соңғы хабарламаға түсу және «төмен» батырмасы */
  function scrollEnd(smooth) {
    // Таныстыру ұзын: басынан оқылсын
    const l = chat[chat.length - 1], top = !smooth && l && (l.actions || []).some((a) => a && a.do === 'intro') && log.querySelector('.m-msg:last-of-type');
    if (top) { log.scrollTop += top.getBoundingClientRect().top - log.getBoundingClientRect().top - 12; return; }
    [log, $('m-chat')].forEach((el) => { if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' }); });
  }
  const down = document.createElement('button');
  down.type = 'button';
  down.className = 'm-down';
  down.hidden = true;
  down.setAttribute('aria-label', 'Соңғы хабарламаға түсу');
  down.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6"/></svg>';
  down.addEventListener('click', () => scrollEnd(true));
  $('m-chat').insertBefore(down, $('m-form'));
  const farFromEnd = () => [log, $('m-chat')].some((el) => el.scrollHeight - el.scrollTop - el.clientHeight > 240);
  [log, $('m-chat')].forEach((el) => el.addEventListener('scroll', () => { down.hidden = !farFromEnd(); }, { passive: true }));

  // Ұзақ үзілістен кейін ашса, Маэстро өзі бүгінгі жағдайды айтады (күніне бір рет)
  function nudge() {
    if (!chat.length || busy) return;
    const key = 'groowin-maestro-nudge';
    const t = iso(new Date());
    const last = chat[chat.length - 1];
    if (store.get(key, '') === t || (last && last.at && Date.now() - last.at < 3 * 3600e3)) return;
    const sum = summary();
    if (!sum) return;
    store.set(key, t);
    const name = firstName();
    chat.push({ role: 'assistant', local: true, at: Date.now(), content: `${greeting()}${name ? ', ' + name : ''}! ${sum}`, notes: [{ text: 'Жобаларымды ашу', project: '' }] });
    saveChat();
  }

  /* Сөйлесудің нөмірі: екі құрылғы бір әңгімені жалғастырып тұр ма, соны білу үшін (sync.js) */
  const SID_KEY = 'groowin-maestro-id';
  let sess = store.get(SID_KEY, null);
  const shared = () => chat.filter((m) => !m.local && !m.error && m.at && m.role);
  function newSession(id) { sess = { id: id || Date.now().toString(36) + Math.random().toString(36).slice(2, 5), start: Date.now() }; store.set(SID_KEY, sess); }
  function saveChat() {
    if (!sess && shared().length) { newSession(); sess.start = shared()[0].at; store.set(SID_KEY, sess); }
    store.set(CHAT_KEY, chat.slice(-CHAT_MAX));
    document.dispatchEvent(new CustomEvent('groowin:local'));
  }
  // Қосылған құжаттың толық мәтіні осы құрылғыда қалады, бұлтқа басы ғана кетеді
  const slim = (m) => (m.doc && m.doc.text && m.doc.text.length > 4000 ? { ...m, doc: { ...m.doc, text: m.doc.text.slice(0, 4000) } } : m);
  const plainObj = (x) => JSON.parse(JSON.stringify(x));
  window.groowinChat = {
    busy: () => busy,
    get() {
      const l = shared().slice(-CHAT_MAX);
      if (!sess && l.length) { newSession(); sess.start = l[0].at; store.set(SID_KEY, sess); }
      return sess ? { id: sess.id, t: Math.max(sess.start || 0, l.length ? l[l.length - 1].at : 0), chat: plainObj(l.map(slim)) } : { id: '', t: 0, chat: [] };
    },
    set(raw) {
      const d = plainObj(raw); // төменде күйі өзгереді, бұлттан келгені өзгермеуі керек
      const same = sess && sess.id === d.id, k = (m) => m.at + m.role[0];
      if (!same) stash(shared().length ? shared()[shared().length - 1].at : 0);
      const mine = new Map(shared().map((m) => [k(m), m]));
      const got = d.chat.map((m) => { const o = mine.get(k(m)); return o && JSON.stringify(plainObj(slim(o))) === JSON.stringify(m) ? o : o && o.doc && m.doc ? { ...m, doc: o.doc } : m; });
      if (alarms.can() && !(window.groowinPush && !window.groowinPush.on())) got.forEach((m) => (m.actions || []).forEach((a, i) => {
        if (!a || a.do !== 'remind') return;
        // Компьютерде қойылған ескерту: осы телефонда қойылады, ал болдырылмағаны алынады
        if (a.state === 'plan' && new Date(String(a.at).replace(' ', 'T')) > new Date()) {
          const r = alarms.set({ id: `s${m.at}-${i}`, title: cut(a.title || a.text || 'Ескерткіш', 120), text: cut(a.text || '', 300), at: String(a.at).replace('T', ' ').slice(0, 16) });
          if (r.ok) { a.state = 'done'; a.aid = r.id; a.notif = r.notif; }
        } else if (a.state === 'off' && a.aid) alarms.cancel(a.aid);
      }));
      if (!same) { sess = { id: d.id, start: d.t }; store.set(SID_KEY, sess); }
      chat = [...got, ...(same ? chat.filter((m) => m.local || m.error || !m.at) : [])].sort((x, y) => (x.at || 0) - (y.at || 0));
      store.set(CHAT_KEY, chat.slice(-CHAT_MAX));
      renderChat();
    },
  };

  /* ---------- Бұрынғы сөйлесулер ---------- */
  const ARCH_KEY = 'groowin-maestro-archive';
  const archive = () => store.get(ARCH_KEY, []).filter((x) => x && Array.isArray(x.chat));
  function stash(at) {
    const first = chat.find((m) => m.role === 'user');
    if (!first) return;
    const id = (sess && sess.id) || Date.now().toString(36), all = store.get(ARCH_KEY, []);
    const list = [{ id, title: first.content.slice(0, 70), at: at || Date.now(), chat: chat.slice(-CHAT_MAX) }, ...archive().filter((x) => x.id !== id)];
    store.set(ARCH_KEY, [...list.slice(0, 20), ...all.filter((x) => x && x.gone && x.id !== id)]);
  }
  function restore(id) {
    const it = archive().find((x) => x.id === id);
    if (!it) return;
    stash();
    store.set(ARCH_KEY, store.get(ARCH_KEY, []).filter((x) => x && x.id !== id));
    newSession(id);
    chat = it.chat;
    saveChat();
    renderChat();
  }
  /* Соңғы бағдарламалар: басқа құрылғыда не бұрынғы сөйлесуде жасалғаны да осында */
  function progHtml() {
    const l = window.groowinCode ? window.groowinCode.recent() : [];
    if (!l.length) return '';
    const st = { running: 'жазылып жатыр', wait: 'кезекте', error: 'шықпады' };
    return `<div class="m-hist"><p class="m-mem-title">Бағдарламаларым</p><ul>${l.slice(0, 5).map((x) => `<li><button type="button" data-code="${esc(x.id)}" data-title="${esc(x.title || '')}"><span>${esc(x.title || 'Бағдарлама')}</span><time>${esc(st[x.status] || '')}</time></button><button type="button" class="x" data-progdel="${esc(x.id)}" data-title="${esc(x.title || 'Бағдарлама')}" aria-label="${esc(x.title || 'Бағдарлама')}: өшіру">×</button></li>`).join('')}</ul></div>`;
  }
  function histHtml() {
    const list = archive().filter((x) => !(sess && x.id === sess.id));
    if (!list.length) return '';
    const when = (t) => { const d = new Date(t); return iso(d) === iso(new Date()) ? d.toTimeString().slice(0, 5) : `${d.getDate()} ${['қаң', 'ақп', 'нау', 'сәу', 'мам', 'мау', 'шіл', 'там', 'қыр', 'қаз', 'қар', 'жел'][d.getMonth()]}`; };
    return `<div class="m-hist"><p class="m-mem-title">Бұрынғы сөйлесулер</p><ul>${list.slice(0, 8).map((x) => `<li><button type="button" data-hist="${esc(x.id)}"><span>${esc(x.title)}</span><time>${esc(when(x.at))}</time></button><button type="button" class="x" data-histdel="${esc(x.id)}" aria-label="Өшіру">×</button></li>`).join('')}</ul></div>`;
  }

  // Қауіпсіз әрекеттер бірден орындалады, ашу әрекеттері батырма болып қалады
  function applyActions(actions) {
    const notes = [];
    const known = memory.read(); // нөмірлер жауап жазылған сәттегі тізімге сай
    const made = {}; // осы жауапта құрылған жобалар: атауы бойынша
    (actions || []).forEach((a) => {
      if (!a || typeof a !== 'object') return;
      if (a.do === 'project_add') {
        const p = plan.find(a.title) || plan.addProject({ title: a.title, color: a.color, icon: a.icon });
        if (!p) return;
        made[String(a.title).toLowerCase()] = p.id;
        let k = 0;
        (Array.isArray(a.tasks || a.steps || a.items) ? (a.tasks || a.steps || a.items).slice(0, 15) : []).forEach((t) => {
          if (typeof t === 'string') t = { task: t };
          if (t && plan.addTask(t.task || t.title || t.text, t.due || t.date, p.id)) k++;
        });
        notes.push({ text: `Жоба құрылды: ${p.title}${k ? ` (${k} қадам)` : ''}`, project: p.id });
      } else if (a.do === 'plan_add') {
        const ref = a.project ? (made[String(a.project).toLowerCase()] || (plan.find(a.project) || {}).id) : '';
        const t = plan.addTask(a.task, a.due, ref);
        if (t) notes.push({ text: 'Қосылды: ' + t.task + (t.due ? ' (' + plan.fmtDue(t.due) + ')' : ''), project: ref || 'inbox' });
      } else if (a.do === 'plan_done') {
        const id = taskIndex[Number(a.n) - 1];
        const t = id && plan.read().find((x) => x.id === id);
        if (t && !t.done) { plan.toggle(t.id, true); notes.push({ text: 'Орындалды: ' + t.task }); }
      } else if (a.do === 'project_edit') {
        const p = plan.find(a.project);
        const r = p && !p.virtual && plan.updateProject(p.id, { title: a.title, color: a.color, icon: a.icon });
        notes.push(r ? { text: 'Жоба өзгертілді: ' + r.title, project: r.id } : { text: 'Жоба табылмады: ' + (a.project || '') });
      } else if (a.do === 'project_remove') {
        const p = plan.find(a.project);
        if (p && !p.virtual) { plan.removeProject(p.id); notes.push({ text: 'Жоба өшірілді: ' + p.title }); }
      } else if (a.do === 'task_edit' || a.do === 'task_remove') {
        const id = taskIndex[Number(a.n) - 1];
        const t = id && plan.read().find((x) => x.id === id);
        if (!t) { notes.push({ text: 'Қадам табылмады: №' + (a.n || '?') }); return; }
        if (a.do === 'task_remove') { plan.removeTask(t.id); notes.push({ text: 'Өшірілді: ' + t.task }); return; }
        const ch = { task: a.task, due: a.due, done: typeof a.done === 'boolean' ? a.done : undefined };
        if (a.project) { const p = made[String(a.project).toLowerCase()] ? { id: made[String(a.project).toLowerCase()] } : plan.find(a.project); if (p) ch.proj = p.id; }
        const r = plan.updateTask(t.id, ch);
        if (r) notes.push({ text: 'Өзгертілді: ' + r.task + (r.due ? ' (' + plan.fmtDue(r.due) + ')' : ''), project: r.proj || 'inbox' });
      } else if (a.do === 'remember') {
        const old = known[Number(a.replace) - 1];
        const m = memory.add(a.fact);
        if (m && old) memory.remove(old.id);
        if (m) notes.push({ text: (old ? 'Есімде жаңарттым: ' : 'Есімде сақтадым: ') + m.fact });
      } else if (a.do === 'forget') {
        const m = known[Number(a.n) - 1];
        if (m) { memory.remove(m.id); notes.push({ text: 'Ұмыттым: ' + m.fact }); }
      } else if (a.do === 'remind' && a.at) {
        let at = String(a.at).replace('T', ' ').slice(0, 16);
        // Баратын іс: оқиғаның өз сағатында ескерту кеш, жарты сағат бұрын хабарлаймыз
        if (evTime(a) && at.slice(11) >= evTime(a)) {
          const d = new Date(`${at.slice(0, 10)}T${evTime(a)}`); d.setMinutes(d.getMinutes() - 30);
          if (d > new Date() && iso(d) === at.slice(0, 10)) at = `${iso(d)} ${d.toTimeString().slice(0, 5)}`;
        }
        a.at = at;
        if (alarms.can()) {
          const r = alarms.set({ id: 'm' + Date.now() + Math.random().toString(36).slice(2, 5), title: cut(a.title || a.text || 'Ескерткіш', 120), text: cut(a.text || '', 300), at });
          if (r.ok) { a.state = 'done'; a.aid = r.id; a.notif = r.notif; a.exact = r.exact; if (evTime(a)) store.set('groowin-ev-times', Object.fromEntries([...Object.entries(store.get('groowin-ev-times', {})), [r.id, evTime(a)]].slice(-30))); if (a.ask !== false) evening.track(r.id, cut(a.title || a.text || 'Ескерткіш', 120), at); else evening.sync(); } else { a.state = 'err'; a.err = r.error || 'Қойылмады'; }
        } else {
          const t = plan.addTask(`⏰ ${a.title || a.text} (${at.slice(11)})`, at.slice(0, 10), '');
          a.state = t ? 'plan' : 'err'; a.err = t ? '' : 'Қойылмады';
        }
      } else if (a.do === 'code') {
        if (window.groowinCode && !a.id) runCode(a); // id бар болса, сервер өзі бастап қойған
      } else if (a.do === 'checkin') {
        const r = checkin.add(a);
        if (r) a.id = r.id;
      } else if (a.do === 'route' && a.to && window.groowinRoutines) {
        a.mode = window.groowinRoutines.MODE[a.mode] ? a.mode : 'bus';
        a.state = 'find';
        window.groowinRoutines.geocode(a.to).then((l) => { a.places = l; }, () => {}).then(() => { a.state = 'done'; saveChat(); renderChat(); });
      } else if (a.do === 'routine_add' && window.groowinRoutines) {
        const r = window.groowinRoutines.save({ kind: a.kind, title: a.title, time: a.time, days: a.days, topic: a.topic, text: a.text, city: a.city });
        const jb = r && r.kind === 'jobs' ? `Вакансия күзетшісі қосылды: ${r.title}, ${window.groowinRoutines.regName(r.kato)}, ${r.time}` + (window.groowinRoutines.canJobs ? '' : window.GroowinApp ? '. Істеуі үшін қосымшаны жаңарт (Профиль)' : '. Хабарлама телефондағы қосымшада ғана келеді, сонда қос') : '';
        notes.push({ text: jb || r ? jb || `Күнделікті тізімге қосылды: ${r.time} ${r.title}` : 'Қосылмады: уақыты не түрі түсініксіз' });
      } else if (a.do === 'routine_remove' && window.groowinRoutines) {
        const x = window.groowinRoutines.read()[Number(a.n) - 1];
        if (x) { window.groowinRoutines.remove(x.id); notes.push({ text: `Күнделікті тізімнен өшірілді: ${x.time} ${x.title}` }); }
      } else if (a.do === 'city' && a.value) {
        wx.setCity(a.value).then((g) => { const c = conn.read(); if (!c.weather) conn.toggle('weather'); toastNote(`🌤 Қала сақталды: ${g.city}`); }).catch((e) => toastNote('Қала табылмады: ' + e.message));
      } else if (a.do === 'calendar_add' || a.do === 'drive_save') {
        a.state = 'wait'; // карточкадағы батырма орындайды
      } else if (a.do === 'theme' && /^(white|milk|black)$/.test(a.value) && window.groowinTheme) {
        window.groowinTheme.set(a.value);
        notes.push({ text: 'Тақырып ауысты' });
      } else if (a.do === 'theme' && /^winter(_off)?$/.test(a.value) && window.groowinTheme) {
        window.groowinTheme.setWinter(a.value === 'winter');
        notes.push({ text: a.value === 'winter' ? 'Қысқы режим қосылды' : 'Қысқы режим өшірілді' });
      }
    });
    return notes;
  }

  // Жіберілетін тарих: соңғы 16 хабарлама, ұзын жауаптар қысқартылады (модельге контекст көп қалады)
  function actNote(m) {
    const acts = (m.actions || []).filter((a) => a && (a.do === 'calendar_add' || a.do === 'drive_save' || a.do === 'remind' || a.do === 'email_draft' || a.do === 'message' || a.do === 'code' || a.do === 'route' || a.do === 'jobs' || a.do === 'events'));
    if (!acts.length) return '';
    return '\n[ЖҮЙЕ ЖАЗБАСЫ, қолданушы көрмейді: ' + acts.map((a) => {
      if (a.do === 'events') return `шара карточкасы көрсетілді (${a.city}): ` + (a.items || []).map((e) => `${e.day} ${e.time} ${e.title}`).join('; ');
      if (a.do === 'jobs') { const d = a.data || {}; return 'вакансия карточкасы көрсетілді: ' + Object.keys(JOB_SRC).map((k) => { const s = d[k] || {}; return `${JOB_SRC[k][0]} ${s.total || 0}` + (s.items || []).slice(0, 4).map((x, n) => ` (${n + 1}) ${x.title}, ${x.org}, ${pay(x)}${x.hours ? ', ' + x.hours + ' сағат' : ''}${x.until ? ', мерзімі ' + x.until : ''}`).join(';'); }).join(' | '); }
      if (a.do === 'route') return `жол «${a.to}» — ` + ((a.places || []).length ? `2GIS-те ашатын батырма көрсетілді (${a.places[0].name})` : 'мекенжай табылмады, 2GIS іздеу батырмасы көрсетілді');
      if (a.do === 'code') return `бағдарлама «${a.title || ''}» ` + (a.id ? 'код терезесінде ашылды; өзгерту керек болса code әрекеті change:true' : 'әлі жазылмады');
      if (a.do === 'message') return `хабарлама дайындалды, «Жіберу» батырмасы көрсетілді${a.to ? ', кімге: ' + a.to : ''}. Мәтіні: «${cut(msgText(a), 1500)}»`;
      if (a.do === 'email_draft') return `хат жобасы «${a.subject || ''}» — Gmail-да ашатын батырма көрсетілді`;
      if (a.do === 'remind' && a.cal === 'intent') return `ескерткіш «${a.title || a.text}» ${a.at} — хабарландыру қойылды; күнтізбеге қосу үшін телефон күнтізбесінің терезесі ашылды, қолданушы «Сақтау» басуы керек (расталмаған)`;
      if (a.do === 'remind' && a.cal === 'done' && syncBad(a.sync)) return `ескерткіш «${a.title || a.text}» ${a.at} — хабарландыру қойылды; телефонға жазылды, бірақ GOOGLE CALENDAR-ҒА ЖЕТПЕДІ (${SYNC_TXT[a.sync][0]}). Карточкада «Күнтізбе арқылы қосу» батырмасы бар`;
      if (a.do === 'remind' && a.cal === 'done') return `ескерткіш «${a.title || a.text}» ${a.at} — ХАБАРЛАНДЫРУ ҚОЙЫЛДЫ және КҮНТІЗБЕГЕ ДЕ ҚОСЫЛДЫ`;
      if (a.do === 'remind') return `ескерткіш «${a.title || a.text}» ${a.at} — ` + (a.state === 'done' ? 'ХАБАРЛАНДЫРУ ҚОЙЫЛДЫ' + (a.notif === false ? ' (бірақ хабарландыруға рұқсат жоқ)' : '') : a.state === 'off' ? 'болдырылмады' : a.state === 'plan' ? 'жоспарға қосылды' : 'ҚАТЕ: ' + (a.err || ''));
      const what = a.do === 'calendar_add' ? `оқиға «${a.title}» ${a.date || ''} ${a.time || ''}` : `құжат «${a.title}»`;
      if (a.state === 'intent') return what.trim() + ' — телефон күнтізбесінің «Жаңа оқиға» терезесі ашылды, қолданушы «Сақтау» басуы керек (расталмаған, «қосылды» деп сенімді айтпа)';
      if (a.state === 'done' && a.do === 'calendar_add' && syncBad(a.sync)) return what.trim() + ` — телефонға жазылды, бірақ GOOGLE CALENDAR-ҒА ЖЕТПЕДІ (${SYNC_TXT[a.sync][0]}); «қосылды» деп АЙТПА, карточкадағы «Күнтізбе арқылы қосу» батырмасын бас деп айт`;
      if (a.state === 'done' && a.do === 'calendar_add' && (!a.sync || a.sync === 'wait')) return what.trim() + ' — телефонға жазылды, Google-ға жеткені әлі тексеріліп жатыр (25-90 секунд)';
      const st = a.state === 'done' ? (a.do === 'calendar_add' ? 'КҮНТІЗБЕГЕ ҚОСЫЛДЫ' + (a.where ? ' (' + a.where + ')' : '') + (a.alarm ? `, Groowin ${hm(a.alarm)}-де ескертеді` : '') + (a.sync && SYNC_TXT[a.sync] ? '; синхрон: ' + SYNC_TXT[a.sync][0] : '') : 'САҚТАЛДЫ')
        : a.state === 'err' ? 'ҚАТЕ: ' + (a.err || '') : 'әлі орындалмады (қолданушы батырманы баспаған)';
      return what.trim() + ' — ' + st;
    }).join('; ') + ']';
  }
  const history4api = () => chat.filter((m) => !m.local && !m.error && !m.wait).slice(-16).map((m, i, arr) => ({
    role: m.role,
    content: (i < arr.length - 4 && m.content.length > 1500 ? m.content.slice(0, 1500) + ' …' : m.content) + (m.role === 'assistant' ? actNote(m) : '')
      + (m.doc ? `\n\n[ҚОЛДАНУШЫ ҚОСҚАН ҚҰЖАТ «${m.doc.name}»${m.doc.text.length > (i < arr.length - 4 ? 1500 : 14000) ? ', қысқартылған' : ''}]:\n` + m.doc.text.slice(0, i < arr.length - 4 ? 1500 : 14000) : ''),
  }));
  let ctl = null;
  let thinkNote = '';

  /* ---------- Фондағы жауап ----------
     Әр сұраудың нөмірі (rid) бар: сервер жауапты сол нөмірмен сақтайды. Қосымша жабылса, желі үзілсе, ЖИ бос болмаса
     не лимит бітсе, жауап серверде қалады, телефонға хабарлама келеді, ал чат оны take арқылы алады (бір-ақ рет). */
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)));
  const post = async (body, signal) => fetch(ENDPOINT, { method: 'POST', signal, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + device(), 'x-hub-token': (window.groowinGate && await window.groowinGate.token()) || '' }, body: JSON.stringify(body) });
  async function take(id, drop) {
    const r = await post({ take: id, ...(drop ? { drop: true } : {}) }), d = await r.json().catch(() => ({}));
    if (!r.ok || !d.status) throw new Error(d.error || 'take');
    return d;
  }
  // Экран өшіп тұрса, жауапты «алдым» демейміз: сонда сервер телефонға хабарлама жібереді
  const unacked = [];
  const ack = (id, now) => { if (now || document.visibilityState === 'visible') take(id).catch(() => {}); else unacked.push(id); };
  const parked = (rid, o) => Object.assign(new Error('wait'), { wait: rid, ...o });

  async function askServer(messages, rid, signal) {
    const t0 = Date.now();
    let r, d = null;
    try { r = await post({ rid, messages, context: context() }, signal); d = await r.json().catch(() => null); }
    catch (e) {
      if (signal.aborted && signal.reason !== 'timeout') { take(rid, true).catch(() => {}); throw e; }
      // Беттен шығып барады: бұл қате емес, rid чатта қалады. Бет жабылмай қалса, жауапты төменде серверден сұраймыз
      const left = leaving;
      while (leaving) await new Promise((ok) => setTimeout(ok, 300));
      if (!left && Date.now() - t0 < 3000) throw e; // желі мүлде жоқ: сұрау кетпеген
    }
    if (d && d.wait) { if (d.quota) showQuota(d.quota); throw parked(rid, { why: d.limit ? 'limit' : 'busy' }); }
    if (d && r.ok && d.reply) return d;
    if (d && d.quota) showQuota(d.quota);
    if (d && d.error) throw new Error(d.error);
    // Байланыс жолда үзілді: жауап серверде жазылып жатыр не дайын тұр
    const t = await take(rid).catch(() => null);
    if (t && t.status === 'done') return t.result;
    if (t && /^(gone|error)$/.test(t.status)) throw new Error('Маэстро қазір жауап бере алмады. Сәлден соң қайта көр.');
    throw parked(rid, {});
  }

  /** Агент циклі: Маэстро құрал шақырса, нәтижесін беріп қайта сұраймыз (ең көбі 3 айналым).
      s: { rid, d — бұрын алынған жауап, steps, found, rekey(rid), step(мәтін) } */
  async function agent(base, s, signal) {
    for (let n = base.filter((m) => m.role === 'user' && m.content.startsWith('ҚҰРАЛ НӘТИЖЕСІ')).length; ; n++) {
      const d = s.d || await askServer(base, s.rid, signal);
      s.d = null;
      if (d.quota) showQuota(d.quota);
      const calls = (d.actions || []).filter((a) => a && a.do === 'tool' && TOOLS[a.name]).slice(0, 3);
      const last = !calls.length || n >= 3;
      ack(s.rid, !last);
      if (last) return d;
      calls.forEach((c) => s.steps.push((TOOL_LABEL[c.name] || (() => c.name))(c.args || {})));
      if (s.step) s.step(s.steps[s.steps.length - 1]);
      const res = await Promise.all(calls.map(runTool));
      if (signal.aborted) throw Object.assign(new Error('abort'), { name: 'AbortError' });
      res.forEach((x) => { if (x.result && x.result._card) { s.found.push(x.result._card); delete x.result._card; } });
      base = [...base, { role: 'assistant', content: JSON.stringify({ reply: d.reply, actions: calls }) },
        { role: 'user', content: 'ҚҰРАЛ НӘТИЖЕСІ (қолданушы көрмейді, сен оқы):\n' + JSON.stringify(res).slice(0, 6000) + '\nЕнді осыған сүйеніп қолданушыға толық жауап бер (дереккөзін көрсет). Тағы дерек керек болса ғана тағы құрал шақыр.' }];
      s.rid = uuid();
      s.rekey(s.rid);
    }
  }
  function compose(d, s, asked) {
    const next = Array.isArray(d.next) ? d.next : [];
    if (d.cut) next.unshift('Жалғастыр');
    let acts = (d.actions || []).filter((a) => !(a && /^(tool|jobs|events|files|evening|habit)$/.test(a.do)));
    acts.push(...s.found.slice(-3));
    // «Еске сал» = тек хабарландыру: қолданушы күнтізбені өзі атамаса, remind-пен бірге келген calendar_add алынады (карточкада «Күнтізбеге де қосу» бар)
    if (acts.some((a) => a && a.do === 'remind') && !/күнтізбе|календар|calendar/i.test(asked || '')) acts = acts.filter((a) => !(a && a.do === 'calendar_add'));
    // «15:00-де ескерт» — дәл сол уақытта. Оқиғадан бұрын ескерту тек баратын іс айтылғанда
    if (/ескерт|еске\s*сал|есіме|оят|кейін|напомн/i.test(asked || '')) acts.forEach((a) => { if (a && a.do === 'remind' && a.event && a.event === String(a.at || '').slice(11, 16)) a.event = ''; });
    return { role: 'assistant', content: d.reply, actions: acts, next, steps: s.steps };
  }

  /* Күтіп тұрған сұрақ: чатта жауаптың орнында тұрады, дайын болғанда сол жерге жауабы түседі */
  const WAIT_TXT = {
    limit: 'Бүгінгі лимит бітті. Сұрағың жадымда: лимит жаңарғанда өзім жауап беріп, хабарлаймын.',
    busy: 'ЖИ қызметтері қазір бос емес. Сұрағың жадымда: өзім қайталап жатырмын, дайын болғанда хабарлаймын.',
    '': 'Жауабыңды дайындап жатырмын. Қосымшаны жапсаң да болады, дайын болғанда хабарлаймын.',
  };
  const waitMsg = (rid, why, at, s) => ({ role: 'assistant', wait: rid, why: why || '', at, content: WAIT_TXT[why || ''], ...(s && s.steps.length ? { steps: s.steps } : {}), ...(s && s.found.length ? { found: s.found } : {}) });
  const goneAt = {}, nextAt = {};
  const isGone = (m) => goneAt[m.wait] && Date.now() - goneAt[m.wait] > 20000;
  function waitBubble(m) {
    const gone = isGone(m);
    return `<li class="m-msg ai" data-at="${m.at}"><div class="m-body m-wait" role="status"><p>${esc(gone ? 'Бұл сұрақтың жауабы табылмады.' : m.content)}</p><div class="m-acts">${gone ? `<button type="button" class="m-g-go" data-rewait="${m.at}">Қайта жіберу</button>` : `<button type="button" class="m-g-open" data-unwait="${m.at}">Болдырмау</button>`}</div></div></li>`;
  }
  const waitAt = (at) => chat.findIndex((x) => x.wait && x.at === at);
  const swap = (at, msg) => { const i = waitAt(at); if (i < 0) return false; if (msg) chat[i] = msg; else chat.splice(i, 1); saveChat(); renderChat(); return true; };
  async function settle(m, t) {
    const base = t.messages || [], at = m.at;
    const asked = ([...base].reverse().find((x) => x.role === 'user' && !x.content.startsWith('ҚҰРАЛ НӘТИЖЕСІ')) || {}).content || '';
    const s = { rid: m.wait, d: t.result, steps: m.steps || [], found: m.found || [], rekey: (rid) => { const i = waitAt(at); if (i >= 0) { chat[i] = waitMsg(rid, '', at, s); if (m.pre) chat[i].pre = m.pre; saveChat(); } } };
    try {
      const d = await agent(base, s, new AbortController().signal);
      if (waitAt(at) < 0) return false; // адам күтпеймін деді
      const msg = { ...compose(d, s, asked), at };
      if (m.pre) msg.content = `«${m.pre}» деген сұрағыңа:\n\n${msg.content}`;
      (msg.actions || []).forEach((a) => { if (a && a.do === 'code') a.said = asked.slice(0, 2000); });
      swap(at, msg);
      msg.notes = applyActions(msg.actions);
      saveChat(); renderChat();
      return true;
    } catch (e) {
      const w = e.wait ? { ...waitMsg(e.wait, e.why, at, s), ...(m.pre ? { pre: m.pre } : {}) } : { role: 'assistant', error: true, at, content: e.message };
      swap(at, w);
      return false;
    }
  }

  let leaving = false, leaveT = 0;
  addEventListener('beforeunload', () => { leaving = true; clearTimeout(leaveT); leaveT = setTimeout(() => { leaving = false; }, 6000); });
  addEventListener('pagehide', () => { clearTimeout(leaveT); leaving = true; });
  addEventListener('pageshow', () => { leaving = false; });
  let shownAt = Date.now(), watching = false;
  // Хабарламаны басып кірді: жауап пен бағдарлама бірден алдынан шығады. Басқа терезе ашық тұрса, кедергі жасамаймыз
  const justCame = () => Date.now() - shownAt < 12000 && !document.querySelector('dialog[open]:not(#maestro)');
  async function watch() {
    if (watching || document.visibilityState !== 'visible' || !navigator.onLine) return;
    if (window.groowinGate && !(await window.groowinGate.token().catch(() => ''))) return;
    if (watching) return;
    watching = true;
    try {
      const due = (id, at) => { if (Date.now() < (nextAt[id] || 0)) return false; nextAt[id] = Date.now() + (Date.now() - at < 180e3 ? 4000 : 20000); return true; };
      unacked.splice(0).forEach((id) => take(id).catch(() => {}));
      if (store.get('groowin-maestro-fresh', 0)) { localStorage.removeItem('groowin-maestro-fresh'); if (!dlg.open && justCame()) openMaestro('chat'); }
      const last = chat[chat.length - 1];
      // Жауап күтіп тұрғанда қосымша жабылған: сұрау серверде қалған
      if (!busy && last && last.role === 'user' && last.rid) { chat.push(waitMsg(last.rid, '', last.at + 1)); saveChat(); renderChat(); }
      const C = window.groowinCode;
      const run = chat.flatMap((m) => (m.actions || []).filter((a) => a && a.do === 'code' && a.id && /^(run|wait)$/.test(a.st)).map((a) => [a, m.at]));
      for (const [a, at] of C && !C.isOpen() ? run : []) {
        if (!due(a.id, at)) continue;
        const d = await C.status(a.id).catch((e) => (e.status === 404 ? { status: 'error' } : null));
        if (!d) continue;
        document.dispatchEvent(new CustomEvent('groowin:code', { detail: { id: a.id, status: d.status, title: d.title } }));
        if (d.status === 'done' && justCame() && !C.isOpen()) { openMaestro('chat'); C.open(a.id, d.title || a.title); }
      }
      // Бұрынғы сөйлесуде қалған сұрақ: жауабы қазіргі сөйлесуге түседі
      const all = store.get(ARCH_KEY, []);
      for (const x of archive()) for (const m of x.chat.filter((y) => y.wait)) {
        if (busy || !due(m.wait, m.at)) continue;
        const t = await take(m.wait).catch(() => null);
        if (!t || /^(running|wait)$/.test(t.status)) continue;
        const it = all.find((y) => y && y.id === x.id), k = it ? it.chat.findIndex((y) => y.wait === m.wait) : -1;
        if (k >= 0) { it.chat.splice(k, 1); store.set(ARCH_KEY, all); }
        if (t.status !== 'done') continue;
        const q = [...(t.messages || [])].reverse().find((y) => y.role === 'user' && !y.content.startsWith('ҚҰРАЛ НӘТИЖЕСІ'));
        const w = { ...waitMsg(m.wait, '', Date.now(), { steps: m.steps || [], found: m.found || [] }), pre: cut(q && q.content, 80) };
        chat.push(w);
        if (await settle(w, t) && !dlg.open && justCame()) openMaestro('chat');
      }
      for (const m of chat.filter((x) => x.wait)) {
        if (busy) break;
        if (!due(m.wait, m.at)) { if (isGone(m) && !log.querySelector(`[data-rewait="${m.at}"]`)) renderChat(); continue; }
        const t = await take(m.wait).catch(() => null);
        if (!t || waitAt(m.at) < 0) continue;
        // Басқа құрылғы алып қойса, жауабы синхронмен келеді, соны сәл күтеміз
        if (t.status === 'gone') { goneAt[m.wait] = goneAt[m.wait] || Date.now(); continue; }
        if (t.status === 'wait' && !m.why) swap(m.at, { ...m, why: 'busy', content: WAIT_TXT.busy });
        if (t.status === 'error') swap(m.at, { role: 'assistant', error: true, at: m.at, content: 'ЖИ қызметтері ұзақ уақыт бос болмады. Қайта жіберіп көр.' });
        if (t.status === 'done' && await settle(m, t) && !dlg.open && justCame()) openMaestro('chat');
      }
    } finally { watching = false; }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { shownAt = Date.now(); Object.keys(nextAt).forEach((k) => delete nextAt[k]); watch(); } });
  setInterval(watch, 4000);
  setTimeout(watch, 700);

  const deepMsg = (d, id) => ({ role: 'assistant', content: d.reply, sources: (d.sources || []).slice(0, 20), steps: (d.steps || (d.queries || []).map((x) => 'Іздеді: ' + x)), actions: d.image ? [{ do: 'images', query: d.image }] : [], deep: true, jobId: id, next: ['Қысқаша жазып бер', 'Толығырақ айтшы', 'Тағы ізде'], at: Date.now() });

  async function say(text, opts = {}) {
    text = String(text || '').trim();
    if (busy || (!text && !opts.again && !att)) return;
    if (!opts.again && !att && (habit.command(text) || intro.command(text))) return;
    if (!opts.again) {
      const u = { role: 'user', content: (text || 'Осы құжатты қарап шық: негізгі ойын қысқаша айт.').slice(0, 2000), at: Date.now() };
      if (att) { u.doc = att; att = null; renderAtt(); }
      chat.push(u);
      if (habit.H) habit.H.said(text);
    }
    if (V) { V.stop(); if (V.on()) V.unlock(); }
    busy = true;
    store.set('groowin-maestro-pending', Date.now()); // қосымша жабылса, қайта ашқанда жалғастыруға
    renderChat();
    saveChat();
    // Ұзақ ойланғанда не болып жатқанын көрсету
    const t0 = Date.now();
    const STEPS = ['Сұрағыңды түсініп жатыр…', 'Жобалар мен зертханаларды қарап жатыр…', 'Ойланып жатыр…', 'Тексеріп жатыр…', 'Жауапты жинақтап жатыр…'];
    const tick = setInterval(() => {
      const el = $('m-think');
      if (!el) return;
      const s = Math.round((Date.now() - t0) / 1000);
      el.textContent = s < 2 ? '' : thinkNote ? `${thinkNote}… ${s} с` : `${STEPS[Math.min(STEPS.length - 1, Math.floor(s / 8))]} ${s} с`;
    }, 1000);
    const s = { rid: '', steps: [], found: [], rekey: (rid) => { const u = [...chat].reverse().find((x) => x.role === 'user'); if (u) { u.rid = rid; saveChat(); } }, step: (t) => { thinkNote = t; const el = $('m-think'); if (el) el.textContent = t + '…'; } };
    let msg, glad = false;
    ctl = new AbortController();
    const guard = setTimeout(() => ctl.abort('timeout'), 150000);
    try {
      if (!navigator.onLine) throw new Error('offline');
      if (deep.on) {
        // Терең зерттеу: сервер өзі іздейді (Google) және қорытады (Nemotron Ultra)
        const q = [...chat].reverse().find((x) => x.role === 'user');
        thinkNote = 'Интернеттен іздеп, салыстырып жатыр';
        // Фондық тапсырма: сервер өзі зерттейді. Қосымша жабылса да, дайын болғанда хабарлама келеді
        const hdr = async () => ({ 'Content-Type': 'application/json', Authorization: 'Bearer ' + device(), 'x-hub-token': (window.groowinGate && await window.groowinGate.token()) || '' });
        const question = (q && q.content) || '';
        const r0 = await fetch(RESEARCH, { method: 'POST', signal: ctl.signal, headers: await hdr(), body: JSON.stringify({ question, history: history4api().slice(-5, -1), bg: true }) });
        const j0 = await r0.json().catch(() => ({}));
        if (!r0.ok || !j0.job) throw new Error(j0.error || 'Зерттеу басталмады. Сәлден соң қайта көр.');
        liveJob = j0.job;
        const A = window.GroowinApp;
        try { if (A && A.watchJob) A.watchJob(j0.job, device(), question); } catch (e) {}
        clearTimeout(guard);
        let d = null;
        const until = Date.now() + 6 * 60000;
        while (Date.now() < until) {
          await new Promise((res) => setTimeout(res, 4000));
          if (ctl.signal.aborted) throw Object.assign(new Error('abort'), { name: 'AbortError' });
          const rp = await fetch(RESEARCH, { method: 'POST', signal: ctl.signal, headers: await hdr(), body: JSON.stringify({ poll: j0.job }) }).catch(() => null);
          const jp = rp ? await rp.json().catch(() => ({})) : {};
          if (jp.status === 'done' || jp.status === 'error') { d = jp.result || {}; break; }
        }
        try { if (A && d) { if (document.visibilityState === 'hidden' && A.jobDone) A.jobDone(j0.job, question); else if (A.unwatchJob) A.unwatchJob(j0.job); } else if (A && A.unwatchJob) A.unwatchJob(j0.job); } catch (e) {}
        thinkNote = '';
        if (!d || !d.reply) throw new Error((d && d.error) || (A && A.watchJob ? 'Әлі аяқталмады. Дайын болғанда хабарлама келеді.' : 'Зерттеу болмады. Сәлден соң қайта көр.'));
        msg = deepMsg(d, j0.job);
      } else {
      const lastQ = [...chat].reverse().find((x) => x.role === 'user');
      const [, w] = await Promise.all([
        null,
        wikiFor(lastQ && lastQ.content),
        conn.on('weather') ? Promise.race([wx.load().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]) : null,
        Promise.race([loadEnglish(), new Promise((r) => setTimeout(r, 2500))]),
      ]);
      wikiCtx = w || '';
      s.rid = uuid();
      s.rekey(s.rid); // қосымша осы сәттен кейін жабылса, жауабын осы нөмірмен табамыз
      const d = await agent(history4api(), s, ctl.signal);
      thinkNote = '';
      msg = { ...compose(d, s, lastQ && lastQ.content), at: Date.now() };
      msg.notes = applyActions(msg.actions);
      }
      glad = !!(msg.notes && msg.notes.length) || (msg.actions || []).some((a) => a && a.state === 'done');
    } catch (e) {
      const aborted = e && e.name === 'AbortError';
      msg = e.wait ? waitMsg(e.wait, e.why, Date.now(), s) : { role: 'assistant', error: true, at: Date.now(), content: aborted ? (ctl.signal.reason === 'timeout' ? 'Жауап тым ұзаққа созылды. Қайта жіберіп көр.' : 'Тоқтатылды.') : e.message === 'offline' || e instanceof TypeError ? 'Желі жоқ сияқты. Интернет қосылғанда қайта жібер.' : e.message };
    }
    clearTimeout(guard);
    clearInterval(tick);
    ctl = null;
    busy = false;
    liveJob = '';
    thinkNote = '';
    localStorage.removeItem('groowin-maestro-pending');
    { const u = [...chat].reverse().find((x) => x.role === 'user'); if (u) delete u.rid; }
    if (document.visibilityState !== 'visible' && !msg.wait) store.set('groowin-maestro-fresh', Date.now());
    if (!(msg.jobId && chat.some((m) => m.jobId === msg.jobId))) chat.push(msg);
    saveChat();
    renderChat();
    if (glad) window.groowinRobot.mood('happy');
    if (V && V.on() && !msg.error && !msg.wait && dlg.open && document.visibilityState === 'visible') V.speak(String(msg.at), spoken(msg));
  }

  // Қате болса не жауап келмей қалса: соңғы сұрақты қайта жіберу
  function retry() {
    while (chat.length && chat[chat.length - 1].role === 'assistant' && chat[chat.length - 1].error) chat.pop();
    if (!chat.length || chat[chat.length - 1].role !== 'user') return;
    say('', { again: true });
  }

  // Қосымша жауап күтіп тұрғанда жабылып қалса: қайта ашқанда жалғастыру ұсынылады
  function interrupted() {
    const last = chat[chat.length - 1];
    return !busy && last && last.role === 'user' && !last.rid;
  }

  // Файл жабық қоймада: басқан сәтте бір сағаттық сілтеме алынады. Терезені бірден ашамыз, әйтпесе браузер бұғаттайды
  async function openFile(b) {
    const [at, i, k] = b.dataset.file.split(':');
    const m = chat.find((x) => String(x.at) === at), x = (((m && m.actions && m.actions[Number(i)]) || {}).items || [])[Number(k)];
    if (!x || !/^(materials|library)$/.test(x.bucket)) return;
    const app = !!window.GroowinApp, w = app ? null : window.open('', '_blank');
    b.disabled = true; b.textContent = 'Ашып жатыр…';
    try {
      const r = await (await platformDb()).storage.from(x.bucket).createSignedUrl(x.path, 3600);
      if (r.error || !r.data) throw new Error('Файл ашылмады');
      if (w) { w.opener = null; w.location.replace(r.data.signedUrl); } else location.href = r.data.signedUrl;
      b.textContent = 'Ашу';
    } catch (er) { if (w) w.close(); b.textContent = 'Ашылмады, қайта көр'; }
    b.disabled = false;
  }

  log.addEventListener('click', (e) => {
    const sw = e.target.closest('[data-intro]');
    if (sw) { if (sw.dataset.intro === 'voice') V.turn(!V.on()); else window.groowinTheme.setWinter(!window.groowinTheme.winter()); paintVoice(); return; }
    const s = e.target.closest('[data-say]');
    if (s) { const t = s.dataset.say; if (/^Қысқаша/.test(t) && deep.on) deep.set(false); say(t); return; }
    const gp = e.target.closest('[data-goplan]');
    if (gp) { tab('plan'); if (gp.dataset.goplan) { const c = document.querySelector(`#m-plan [data-p="${CSS.escape(gp.dataset.goplan)}"]`); if (c) c.click(); } return; }
    const fg = e.target.closest('[data-forget]');
    if (fg) { memory.remove(fg.dataset.forget); return; }
    const rt = e.target.closest('[data-route]');
    if (rt && window.groowinRoutines) {
      const [at, i, k] = rt.dataset.route.split(':');
      const m = chat.find((x) => String(x.at) === at), p = ((m && m.actions && m.actions[Number(i)]) || {}).places;
      if (p && p[Number(k)]) window.groowinRoutines.route(p[Number(k)], m.actions[Number(i)].mode);
      return;
    }
    const fl = e.target.closest('[data-file]');
    if (fl) { openFile(fl); return; }
    const ev = e.target.closest('[data-eve]');
    if (ev) {
      const [at, k, st] = ev.dataset.eve.split(':');
      const m = chat.find((x) => String(x.at) === at);
      if (m) evening.set(m, m.actions[0].items[Number(k)], st);
      return;
    }
    const hb = e.target.closest('[data-habit]');
    if (hb) { const [at, i, y] = hb.dataset.habit.split(':'); habit.answer(chat.find((x) => String(x.at) === at), Number(i), y === '1'); return; }
    const fo = e.target.closest('[data-fix-open]');
    if (fo) { fo.closest('li').outerHTML = fixRow({}, true); scrollEnd(true); return; }
    const fx = e.target.closest('[data-fix]');
    if (fx) { fix(fx.dataset.fix); return; }
    const gn = e.target.closest('[data-gnative]');
    if (gn) {
      const [at, i] = gn.dataset.gnative.split(':');
      const m = chat.find((x) => String(x.at) === at);
      const a = m && m.actions && m.actions[Number(i)];
      if (!a) return;
      a.state = 'busy'; renderChat();
      window.GroowinApp.addEvent(JSON.stringify({ id: at + ':' + i, title: a.title, date: a.date, time: a.time || '', minutes: a.minutes || 45, remind: a.remind == null ? 15 : a.remind, note: a.note || '' }));
      return;
    }
    const ms = e.target.closest('[data-msg]');
    if (ms) {
      const [at, i] = ms.dataset.msg.split(':'), m = chat.find((x) => String(x.at) === at), a = m && m.actions && m.actions[Number(i)];
      if (a) sendText(msgText(a));
      return;
    }
    const gx = e.target.closest('[data-gtpl],[data-gdoc],[data-gcopy]');
    if (gx) {
      const [at, i] = (gx.dataset.gtpl || gx.dataset.gdoc || gx.dataset.gcopy).split(':');
      const m = chat.find((x) => String(x.at) === at);
      const a = m && m.actions && m.actions[Number(i)];
      const G = window.groowinGoogle;
      if (!a || !G) return;
      if (gx.dataset.gtpl) {
        const u = G.calLink(a);
        if (window.GroowinApp && window.GroowinApp.openExternal) window.GroowinApp.openExternal(u); else window.open(u, '_blank', 'noopener');
      } else if (gx.dataset.gdoc) G.docFile({ title: a.title, text: a.text || m.content });
      else {
        const t = a.do === 'message' ? msgText(a) : a.do === 'email_draft' ? (a.subject ? a.subject + '\n\n' : '') + (a.body || '') : (a.title ? a.title + '\n\n' : '') + (a.text || m.content);
        (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => { gx.textContent = 'Көшірілді ✓'; }).catch(() => { gx.textContent = 'Көшіру мүмкін болмады'; });
      }
      return;
    }
    if (e.target.closest('[data-syncset]')) { window.GroowinApp.openSyncSettings(); return; }
    const rc = e.target.closest('[data-remcal]');
    if (rc) {
      const [at, i] = rc.dataset.remcal.split(':');
      const m = chat.find((x) => String(x.at) === at);
      const a = m && m.actions && m.actions[Number(i)];
      if (!a) return;
      const t = String(a.at).replace('T', ' ');
      a.cal = 'busy'; renderChat();
      // Хабарландыру бұрыннан бар: күнтізбе екінші рет ескертпейді (remind: -1)
      window.GroowinApp.addEvent(JSON.stringify({ id: at + ':' + i, title: a.title || a.text, date: t.slice(0, 10), time: evTime(a) || t.slice(11, 16), minutes: 30, remind: -1, note: a.text || '' }));
      return;
    }
    const ml = e.target.closest('[data-mail]');
    if (ml) {
      const [at, i] = ml.dataset.mail.split(':');
      const m = chat.find((x) => String(x.at) === at);
      const a = m && m.actions && m.actions[Number(i)];
      if (!a) return;
      if (window.GroowinApp && window.GroowinApp.email) window.GroowinApp.email(JSON.stringify({ to: a.to || '', subject: a.subject || '', body: a.body || '' }));
      else location.href = 'mailto:' + encodeURIComponent(a.to || '') + '?' + new URLSearchParams({ subject: a.subject || '', body: a.body || '' }).toString().replace(/\+/g, '%20');
      return;
    }
    const cko = e.target.closest('[data-ck-off]');
    const cd = e.target.closest('[data-code]');
    if (cd) { window.groowinCode.open(cd.dataset.code, cd.dataset.title); return; }
    const ca = e.target.closest('[data-code-again]');
    if (ca) { const [at, i] = ca.dataset.codeAgain.split(':'), m = chat.find((x) => String(x.at) === at), a = m && m.actions && m.actions[Number(i)]; if (a) { runCode(a); renderChat(); } return; }
    const sp = e.target.closest('[data-speak]');
    if (sp) { const m = chat.find((x) => String(x.at) === sp.dataset.speak); if (m) V.speak(sp.dataset.speak, spoken(m)); return; }
    if (cko) { checkin.set(cko.dataset.ckOff, { st: 'off' }); renderChat(); return; }
    if (e.target.closest('[data-notif]')) { alarms.ask(); return; }
    const ao = e.target.closest('[data-alarm-off]');
    if (ao) {
      alarms.cancel(ao.dataset.alarmOff);
      evening.drop(ao.dataset.alarmOff);
      chat.forEach((m) => (m.actions || []).forEach((a) => { if (a && a.aid === ao.dataset.alarmOff) a.state = 'off'; }));
      saveChat(); renderChat(); return;
    }
    const gi = e.target.closest('[data-gintent]');
    if (gi) {
      const [at, i] = gi.dataset.gintent.split(':');
      const m = chat.find((x) => String(x.at) === at);
      const a = m && m.actions && m.actions[Number(i)];
      if (!a) return;
      const rem = a.do === 'remind';
      const when = rem ? String(a.at || '').replace('T', ' ') : '';
      window.GroowinApp.insertEvent(JSON.stringify({ eid: a.eid || -1, title: a.title || a.text || 'Оқиға', date: rem ? when.slice(0, 10) : a.date, time: rem ? when.slice(11, 16) : (a.time || ''), minutes: rem ? 30 : (a.minutes || 45), note: a.note || '' }));
      if (rem) a.cal = 'intent'; else a.state = 'intent';
      a.eid = 0; a.sync = '';
      saveChat(); renderChat(); return;
    }
    const ge = e.target.closest('[data-gev]');
    if (ge) { const [eid, st] = ge.dataset.gev.split(':'); window.GroowinApp.openEvent(Number(eid), Number(st)); return; }
    const gl = e.target.closest('[data-glink]');
    if (gl) { const u = gl.dataset.glink; if (/^https:\/\/(docs|drive|calendar|www)\.google\.com\//.test(u)) { if (window.GroowinApp && window.GroowinApp.openExternal) window.GroowinApp.openExternal(u); else window.open(u, '_blank', 'noopener'); } return; }
    if (e.target.closest('[data-openconn]')) {
      const acc = document.getElementById('account');
      renderConn();
      if (acc && !acc.open) acc.showModal();
      setTimeout(() => { const el = document.getElementById('conn-sec'); if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 60);
      return;
    }
    if (e.target.closest('[data-retry]')) { retry(); return; }
    const uw = e.target.closest('[data-unwait]');
    if (uw) { const m = chat[waitAt(Number(uw.dataset.unwait))]; if (m) { take(m.wait, true).catch(() => {}); swap(m.at); } return; }
    const rw = e.target.closest('[data-rewait]');
    if (rw) {
      const i = waitAt(Number(rw.dataset.rewait)), q = i > 0 && chat.slice(0, i).reverse().find((x) => x.role === 'user');
      if (i < 0 || busy) return;
      chat.splice(i, 1);
      if (chat[chat.length - 1] === q) say('', { again: true }); else if (q) say(q.content); else { saveChat(); renderChat(); }
      return;
    }
    if (e.target.closest('[data-stop]')) { if (ctl) ctl.abort(); return; }
    const pd = e.target.closest('[data-progdel]');
    if (pd) {
      const P = window.groowinCode.remove(pd.dataset.progdel);
      renderChat();
      P.catch(() => { renderChat(); const c = log.querySelector('.m-hist .m-mem-title'); if (c) c.textContent = 'Өшпеді, интернетті тексер'; });
      return;
    }
    const hs = e.target.closest('[data-hist]');
    if (hs) { restore(hs.dataset.hist); return; }
    const hd = e.target.closest('[data-histdel]');
    if (hd) { store.set(ARCH_KEY, [...store.get(ARCH_KEY, []).filter((x) => x && x.id !== hd.dataset.histdel), { id: hd.dataset.histdel, gone: true, at: Date.now() }]); renderChat(); return; }
    if (e.target.closest('#m-mem-chip')) { const m = $('m-mem'); m.hidden = !m.hidden; return; }
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const a = JSON.parse(b.dataset.act);
    const go = window.groowinGo;
    if (a.do === 'open') {
      const p = byId(a.id);
      closeMaestro(true);
      if (p.action) location.hash = p.action; else go.open(go.projectItem(p));
      return;
    }
    if (a.do === 'english') { if (EN_TO.test(a.to)) { closeMaestro(true); location.href = 'english/#/' + a.to; } return; }
    const it = knownUrls().get(a.url);
    if (!it) return;
    const item = { url: it.url, title: it.title, project: it.project, hint: it.hint || '' };
    if (a.do === 'lesson') { go.remember(item); location.href = go.lessonUrl(item); } else { closeMaestro(true); go.open(item); }
  });

  /* ---------- Құжат қосу (📎): Drive, PDF, Word, мәтін — мәтіні оқылып, хабарламаға қосылады ---------- */
  let att = null;
  const docSize = (t) => { const n = String(t || '').length; return n > 1000 ? Math.round(n / 1000) + ' мың таңба' : n + ' таңба'; };
  function renderAtt(busyName, err) {
    const el = $('m-att');
    if (!el) return;
    el.hidden = !att && !busyName && !err;
    el.innerHTML = err ? `<span class="m-g-err">${esc(err)}</span><button type="button" data-attx aria-label="Жабу">×</button>`
      : busyName ? `<span class="chip">📄 <b>${esc(busyName)}</b><small>оқып жатыр…</small></span>`
      : att ? `<span class="chip">📄 <b>${esc(att.name)}</b><small>${docSize(att.text)}</small></span><button type="button" data-attx aria-label="Алып тастау">×</button>` : '';
  }
  async function unzipEntry(bytes, want) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let e = bytes.length - 22;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('файл бүлінген');
    let p = v.getUint32(e + 16, true);
    const n = v.getUint16(e + 10, true);
    for (let k = 0; k < n; k++) {
      const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true);
      const nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
      const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nl));
      if (name === want) {
        const start = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true);
        const raw = bytes.subarray(start, start + size);
        if (method === 0) return new TextDecoder().decode(raw);
        const ds = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return await new Response(ds).text();
      }
      p += 46 + nl + xl + cl;
    }
    throw new Error('Word құжатының мәтіні табылмады');
  }
  async function docText(name, mime, bytes) {
    const ext = (String(name).match(/\.(\w+)$/) || [])[1] || '';
    if (/pdf/.test(mime) || ext.toLowerCase() === 'pdf') {
      const pdfjs = await import(new URL('vendor/pdfjs/pdf.min.mjs', document.baseURI).href);
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('vendor/pdfjs/pdf.worker.min.mjs', document.baseURI).href;
      const doc = await pdfjs.getDocument({ data: bytes }).promise;
      const out = [];
      for (let i = 1; i <= Math.min(doc.numPages, 60); i++) {
        const c = await (await doc.getPage(i)).getTextContent();
        out.push(`--- ${i}-бет ---\n` + c.items.map((x) => x.str + (x.hasEOL ? '\n' : ' ')).join(''));
      }
      const t = out.join('\n');
      if (t.replace(/--- \d+-бет ---|\s/g, '').length < 20) throw new Error('PDF-те мәтін жоқ (сканерленген сурет болуы мүмкін)');
      return t;
    }
    if (/wordprocessingml/.test(mime) || ext.toLowerCase() === 'docx') {
      const xml = await unzipEntry(bytes, 'word/document.xml');
      return xml.replace(/<w:tab\/>/g, '\t').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '')
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
    }
    if (/^text\/|json|csv/.test(mime) || /^(txt|md|csv|json)$/i.test(ext)) return new TextDecoder().decode(bytes);
    throw new Error('Бұл файл түрін оқи алмаймын: PDF, Word (.docx), Google Docs не мәтін таңда');
  }
  async function takeFile(name, mime, bytes) {
    renderAtt(name);
    try {
      const t = (await docText(name, mime, bytes)).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
      if (!t) throw new Error('құжат бос');
      att = { name: cut(name, 80), text: t.slice(0, 60000) };
      renderAtt();
      $('m-input').focus();
    } catch (e) { att = null; renderAtt('', 'Оқылмады: ' + (e.message || e)); }
  }
  window.__file = (name, mime, b64) => {
    if (!name) { if (b64) renderAtt('', 'Оқылмады: ' + b64); return; }
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
    takeFile(name, mime, bytes);
  };
  $('m-clip').addEventListener('click', () => {
    if (window.GroowinApp && window.GroowinApp.pickFile) window.GroowinApp.pickFile(); else $('m-file').click();
  });
  $('m-file').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > 6 * 1024 * 1024) { renderAtt('', 'Файл тым үлкен (6 МБ-тан аз болсын)'); return; }
    takeFile(f.name, f.type, new Uint8Array(await f.arrayBuffer()));
  });
  $('m-att').addEventListener('click', (e) => { if (e.target.closest('[data-attx]')) { att = null; renderAtt(); } });

  const input = $('m-input');
  // Терең зерттеу алғаш қосылғанда: күндік лимит туралы ескерту (админге шек жоқ), «қайта көрсетпе» белгісімен
  function deepNote() {
    if (store.get('groowin-deepnote', false) === true || dlg.querySelector('.m-deep-note')) return;
    const adm = !!(window.groowinGate && window.groowinGate.role && window.groowinGate.role() === 'admin');
    const box = document.createElement('div');
    box.className = 'm-deep-note';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Терең зерттеу');
    box.innerHTML = `<div class="m-dn-card"><b>Терең зерттеу</b><p>${adm ? 'Админ ретінде сенде шек жоқ.' : 'Күніне 20 терең сұрау бар. Лимит таңертең қайта толады.'} Әр сұрау 1-2 минутқа созылуы мүмкін, қосымша жабылса да хабарлама келеді.</p><label><input type="checkbox"> Қайта көрсетпе</label><button class="btn" type="button">Түсінікті</button></div>`;
    box.querySelector('button').addEventListener('click', () => { if (box.querySelector('input').checked) store.set('groowin-deepnote', true); box.remove(); });
    dlg.appendChild(box);
  }
  $('m-deep').addEventListener('click', () => { deep.set(!deep.on); if (deep.on) deepNote(); $('m-input').focus(); });
  $('m-voice').addEventListener('click', () => { V.turn(!V.on()); paintVoice(); });
  $('m-form').addEventListener('submit', (e) => { e.preventDefault(); const v = input.value; input.value = ''; grow(); say(v); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('m-form').requestSubmit(); }
  });
  function grow() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 160) + 'px'; }
  input.addEventListener('input', grow);
  $('m-clear').addEventListener('click', () => { stash(); chat = []; newSession(); saveChat(); renderChat(); input.focus(); });

  /* ---------- Терезе: дөңгелек батырмадан толық экранға жайылады ---------- */

  const fab = $('maestro-open');
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  function tab(name) {
    const was = dlg.dataset.tab;
    dlg.dataset.tab = name;
    dlg.querySelectorAll('[role="tab"]').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === name)));
    $('m-chat').hidden = name !== 'chat';
    $('m-plan').hidden = name !== 'plan';
    $('m-day').hidden = name !== 'day';
    const pane = $('m-' + name);
    if (was !== name) { pane.classList.remove('pane-in'); void pane.offsetWidth; pane.classList.add('pane-in'); }
    if (name === 'plan') plan.render();
    if (name === 'day' && window.groowinRoutines) window.groowinRoutines.render();
    if (name === 'chat') { requestAnimationFrame(() => scrollEnd()); setTimeout(() => scrollEnd(), 450); }
    if (name === 'chat' && matchMedia('(pointer: fine)').matches) input.focus({ preventScroll: true });
  }
  dlg.querySelectorAll('[role="tab"]').forEach((t) => t.addEventListener('click', () => tab(t.dataset.tab)));

  // Ашылу/жабылу: батырмадан шеңбер. Web Animations API, біткен соң кесу (clip) қалмайды
  function reveal(open) {
    if (!dlg.animate || still()) return Promise.resolve();
    const r = fab.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const R = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 24;
    const small = `circle(30px at ${x}px ${y}px)`, big = `circle(${R}px at ${x}px ${y}px)`;
    const anim = dlg.animate({ clipPath: open ? [small, big] : [big, small] },
      { duration: open ? 520 : 360, easing: 'cubic-bezier(.7,0,.2,1)', fill: open ? 'none' : 'forwards' });
    return anim.finished.then(() => anim, () => anim);
  }

  function openMaestro(t) {
    $('m-know').textContent = `${projects.filter((p) => p.url).length} жоба · ${pages.length} бет · жаңалықтар · жоспар`;
    nudge();
    paintVoice();
    if (window.groowinCode && window.groowinCode.isOpen()) window.groowinCode.close(true); // хабарлама басылды: чат алдыға шығады
    if (!dlg.open) window.groowinRobot.fresh();
    renderChat();
    peekQuota();
    if (window.groowinCode) { const n = JSON.stringify(window.groowinCode.recent()); window.groowinCode.refresh().then((l) => { if (!chat.length && JSON.stringify(l) !== n) renderChat(); }, () => {}); }
    if (!dlg.open) {
      dlg.classList.remove('closing');
      dlg.showModal();
      dlg.tabIndex = -1; dlg.focus({ preventScroll: true }); // бірінші батырманың айналасында артық жиек шықпасын
      document.documentElement.classList.add('m-open');
      // Телефондағы «Артқа» Маэстроны жабады
      if (!(history.state && history.state.maestro)) history.pushState({ maestro: 1 }, '');
      reveal(true);
    }
    tab(t || dlg.dataset.tab || 'chat');
    // Бір ашқанда бір ғана сұрақ
    if (!checkin.maybe()) { evening.maybe(); habit.maybe(); }
  }

  function finish() {
    if (V) V.stop();
    dlg.classList.remove('closing');
    if (dlg.open) dlg.close();
    dlg.getAnimations && dlg.getAnimations().forEach((a) => a.cancel());
    document.documentElement.classList.remove('m-open');
  }

  function closeMaestro(now, fromPop) {
    if (!dlg.open || dlg.classList.contains('closing')) return;
    if (now === true) { if (history.state && history.state.maestro) history.replaceState(null, ''); finish(); return; }
    if (!fromPop && history.state && history.state.maestro) { history.back(); return; } // popstate қайта шақырады
    dlg.classList.add('closing');
    const t = setTimeout(finish, 700); // анимация істемесе де міндетті түрде жабылады
    reveal(false).then(() => { clearTimeout(t); finish(); });
  }
  // Хабарлама не виджет #job=, #plan т.б. ашса, popstate те келеді: ол «Артқа» емес, терезені жаппаймыз
  addEventListener('popstate', () => {
    if (window.groowinCode && window.groowinCode.isOpen()) { window.groowinCode.close(true); return; }
    if (dlg.open && !/^#(job=|maestro|plan|deep|day|routine=|evening)/.test(location.hash) && !(location.hash.startsWith('#inbox=') && checkin.mine(location.hash))) closeMaestro(false, true);
  });
  window.groowinMaestro = { open: openMaestro, close: closeMaestro, say: (t) => { openMaestro('chat'); say(t); } };

  fab.addEventListener('click', () => openMaestro());
  $('m-close').addEventListener('click', () => closeMaestro());
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); closeMaestro(); });
  dlg.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); closeMaestro(); } });
  dlg.addEventListener('close', () => document.documentElement.classList.remove('m-open'));

  // #maestro, #plan, #maestro=<сұрақ> (мысалы Groowin English-тен «Маэстродан сұрау»)
  // Хабарламадан ашылған зерттеу: дайын болса көрсетеді, жүріп жатса күтеді, сәтсіз болса себебін айтады
  let liveJob = ''; // осы терезеде өзі жүріп жатқан зерттеу
  async function showJob(id) {
    if (!/^[0-9a-f-]{36}$/.test(id) || liveJob === id) return;
    const ask = (q) => { const l = chat[chat.length - 1]; if (q && !(l && l.role === 'user' && l.content === q)) chat.push({ role: 'user', content: q, at: Date.now() }); };
    const wait = (t) => {
      renderChat();
      log.insertAdjacentHTML('beforeend', `<li class="m-msg ai typing" role="status"><div class="m-body"><span class="think"><span class="dots"><i></i><i></i><i></i></span><span>${t}</span></span></div></li>`);
      log.scrollTop = log.scrollHeight;
    };
    for (let n = 0; n < 75 && dlg.open; n++) {
      if (chat.some((m) => m.jobId === id)) { renderChat(); return; }
      let j = null, gone = false;
      try {
        const r = await fetch(RESEARCH, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + device() }, body: JSON.stringify({ poll: id }) });
        gone = r.status === 404;
        j = await r.json().catch(() => null);
      } catch (e) { /* желі жоқ: қайта байқаймыз */ }
      if (chat.some((m) => m.jobId === id)) { renderChat(); return; }
      if (gone || (j && (j.status === 'done' || j.status === 'error'))) {
        const d = (j && j.result) || {};
        ask(j && j.question);
        if (d.reply) chat.push(deepMsg(d, id));
        else { chat.push({ role: 'assistant', error: true, content: d.error || 'Бұл зерттеу табылмады, ескіріп қалған сияқты. Сұрақты қайта қойып көр.', jobId: id, at: Date.now() }); deep.set(true); }
        saveChat(); renderChat();
        try { if (window.GroowinApp && window.GroowinApp.unwatchJob) window.GroowinApp.unwatchJob(id); } catch (e) {}
        return;
      }
      wait(j ? 'Зерттеу әлі жүріп жатыр, дайын болғанда осында шығады' : 'Желі жоқ сияқты, қайта байқап жатырмын');
      await new Promise((r) => setTimeout(r, 4000));
    }
  }

  function hashOpen() {
    const h = location.hash;
    if (h.startsWith('#job=')) { const id = h.slice(5); history.replaceState(null, '', location.pathname + location.search); openMaestro('chat'); showJob(id); return; }
    if (h === '#day' || h.startsWith('#routine=')) {
      history.replaceState(null, '', location.pathname + location.search);
      const rx = h !== '#day' && window.groowinRoutines && window.groowinRoutines.read().find((x) => x.id === h.slice(9));
      if (rx && rx.go) { habit.run(rx.go); return; }
      openMaestro('day');
      if (h !== '#day' && window.groowinRoutines) window.groowinRoutines.show(h.slice(9));
      return;
    }
    if (h === '#evening' || h.startsWith('#evening=')) {
      history.replaceState(null, '', location.pathname + location.search);
      openMaestro('chat');
      evening.answer(decodeURIComponent(h.slice(9)));
      return;
    }
    let q = '';
    if (h.startsWith('#maestro=')) { try { q = decodeURIComponent(h.slice(9)).trim().slice(0, 1200); } catch (e) {} }
    if (h !== '#maestro' && h !== '#plan' && h !== '#deep' && !q) return;
    const t = h === '#plan' ? 'plan' : 'chat';
    history.replaceState(null, '', location.pathname + location.search);
    openMaestro(t);
    if (h === '#deep') deep.set(true);
    if (q) setTimeout(() => say(q), 350);
  }
  window.addEventListener('hashchange', hashOpen);
  evening.sync();
  document.addEventListener('visibilitychange', () => { if (document.hidden) evening.sync(); });
  hashOpen();
  if (habit.H) {
    habit.H.start();
    // Ескі нұсқаның жауапсыз қалған рұқсат сұрағы енді керек емес
    const old = (m) => (m.actions || []).some((a) => a && a.do === 'habit' && a.kind === 'ask' && !a.st);
    if (chat.some(old)) { chat = chat.filter((m) => !old(m)); saveChat(); renderChat(); }
  }
  checkin.arm();
  habit.badge();
  setInterval(() => { if (document.visibilityState !== 'visible' || !checkin.ready().length) return; if (dlg.open && dlg.dataset.tab === 'chat') checkin.maybe(); else habit.badge(); }, 20000);
  pushGeo();

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') { e.preventDefault(); dlg.open ? closeMaestro() : openMaestro(); }
  });
})();
