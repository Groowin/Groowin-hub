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
    read: () => store.get(MEM_KEY, []).filter((m) => m && m.fact),
    write(list) { store.set(MEM_KEY, list.slice(-40)); document.dispatchEvent(new CustomEvent('groowin:change')); renderMemory(); },
    add(fact) {
      fact = String(fact || '').trim().slice(0, 160);
      if (!fact) return null;
      const list = this.read();
      if (list.some((m) => m.fact.toLowerCase() === fact.toLowerCase())) return null;
      const m = { id: Date.now().toString(36), fact, at: Date.now() };
      this.write([...list, m]);
      return m;
    },
    remove(id) { this.write(this.read().filter((m) => m.id !== id)); },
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
  // Модель тек осы тізімдегі мекенжайларды аша алады
  function knownUrls() {
    const m = new Map();
    projects.forEach((p) => { if (p.url) m.set(p.url, { url: p.url, title: p.title, project: p.id, hint: p.desc }); });
    pages.forEach((x) => m.set(decode(x.url), x));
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
    can: () => !!(window.GroowinApp && window.GroowinApp.setAlarm),
    // en-* — Groowin English-тің күнделікті еске салуы: Маэстро тізіміне кірмейді
    list() { try { const d = JSON.parse(window.GroowinApp.alarms()); d.alarms = (d.alarms || []).filter((x) => !/^en-\d$/.test(x.id)); return d; } catch (e) { return null; } },
    set(a) { try { return JSON.parse(window.GroowinApp.setAlarm(JSON.stringify(a))); } catch (e) { return { ok: false, error: e.message }; } },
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
  const TOOLS = {
    // Платформа кітапханасы: оқулықтар ішінен үзінді, бетімен
    async library_search(a) {
      const sb = await platformDb();
      const q = cut(a.query, 200);
      if (!q) return { error: 'query бос' };
      const r = await sb.rpc('lib_search', { p_q: q, p_subj: /^(physics|math)$/.test(a.subject) ? a.subject : null, p_grade: parseInt(a.grade, 10) || null, p_lim: 6 });
      if (r.error) return { error: /рұқсат/.test(r.error.message) ? 'Кітапхана тек Groowin платформасында мұғалім ретінде тіркелген аккаунтқа ашық. Қолданушыға осыны айт, өз біліміңмен жауап бер.' : r.error.message };
      const rows = Array.isArray(r.data) ? r.data : [];
      if (!rows.length) return { found: 0, note: 'Кітапханадан табылмады. Өз біліміңмен жауап бер, бірақ оқулықтан алынбағанын айт.' };
      const ids = [...new Set(rows.map((x) => x.book_id).filter(Boolean))];
      const b = ids.length ? await sb.from('library_books').select('id,title,author').in('id', ids) : { data: [] };
      const bm = new Map((b.data || []).map((x) => [x.id, x]));
      return { found: rows.length, passages: rows.slice(0, 5).map((x) => { const k = bm.get(x.book_id) || {}; return { book: k.title || x.title || 'кітап', author: k.author || '', page: x.page || null, text: cut(x.body, 700) }; }), note: 'Әр фактіге дереккөз: (Кітап атауы, бет).' };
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
      return { plans: (r.data || []).map((p) => ({ title: p.title, steps: (p.steps || []).length, minutes: (p.steps || []).reduce((s, x) => s + (+x.d || 0), 0), updated: String(p.updated_at || '').slice(0, 10) })) };
    },
    async my_planner() {
      const sb = await platformDb();
      const r = await sb.from('planner_items').select('*').order('created_at', { ascending: false }).limit(60);
      if (r.error) return { error: r.error.message };
      return { items: (r.data || []).map((x) => ({ title: cut(x.title, 120), due: x.due_at ? String(x.due_at).slice(0, 16) : null, done: !!(x.done || x.done_at) })) };
    },
    async my_materials(a) {
      const sb = await platformDb();
      let q = sb.from('mat_items').select('title,kind,mime').limit(60);
      if (a && a.query) q = q.ilike('title', '%' + cut(a.query, 60) + '%');
      const r = await q;
      if (r.error) return { error: r.error.message };
      return { materials: (r.data || []).map((x) => ({ title: x.title, kind: x.kind || x.mime })) };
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
  // Google құралы істемесе: нақты себебі. Жауап астында «Қосу/Жаңарту» батырмасы шығады
  const gWhy = (kind) => {
    const G = window.groowinGoogle, name = kind === 'mail' ? 'Gmail' : 'Google Drive';
    const st = G ? G.state(kind) : 'none';
    return { error: st === 'expired' ? name + ' рұқсатының мерзімі бітті. Жауап астындағы «Жаңарту» батырмасын бассын де' : st === 'off' ? name + ' API Google Cloud-та өшірулі: Профиль → Қосылымдар' : st === 'bad' ? 'Google бұл аккаунтқа рұқсат бермеді' : name + ' қосылмаған. Жауап астындағы «Қосу» батырмасын бассын де' };
  };
  TOOLS.gmail_inbox = async (a) => {
    const G = window.groowinGoogle;
    if (!G || !G.has('mail')) return gWhy('mail');
    return G.inbox(Math.max(1, Math.min(30, parseInt(a && a.days, 10) || 7)));
  };
  TOOLS.drive_find = async (a) => {
    const G = window.groowinGoogle;
    if (!G || !G.has('docs')) return gWhy('docs');
    return { files: await G.driveFind(a && a.query) };
  };
  TOOLS.drive_read = async (a) => {
    const G = window.groowinGoogle;
    if (!G || !G.has('docs')) return gWhy('docs');
    return G.driveRead(a && a.id);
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
  const TOOL_LABEL = {
    web_search: (a) => `🔎 Интернеттен іздеді: «${cut(a.query, 50)}»`,
    drive_find: (a) => '📂 Drive-тан іздеді' + (a && a.query ? `: «${cut(a.query, 40)}»` : ''),
    drive_read: () => '📄 Drive файлын оқыды',
    gmail_inbox: () => '✉️ Gmail-ды қарап шықты',
    phone_calendar: () => '📅 Телефон күнтізбесін қарады',
    weather: (a) => '🌤 Ауа райын қарады' + (a && a.city ? `: ${cut(a.city, 30)}` : ''),
    library_search: (a) => `📚 Кітапханадан іздеді: «${cut(a.query, 50)}»`,
    library_list: () => '📚 Кітапхана тізімін қарады',
    my_lessons: () => '🗂 Платформадағы ҚМЖ-ларды қарады',
    my_planner: () => '🗓 Платформа жоспарлағышын қарады',
    my_materials: (a) => '📁 Материалдарды қарады' + (a && a.query ? `: «${cut(a.query, 40)}»` : ''),
    wiki: (a) => `🌐 Уикипедиядан іздеді: «${cut(a.query, 50)}»`,
  };
  async function runTool(t) {
    const fn = TOOLS[t.name];
    if (!fn) return { name: t.name, result: { error: 'Мұндай құрал жоқ' } };
    try {
      const res = await Promise.race([fn(t.args || {}), new Promise((_, rj) => setTimeout(() => rj(new Error('уақыт бітті')), 12000))]);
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
    lines.push(`Құрылғы: ${/GroowinApp/.test(navigator.userAgent) ? 'Groowin Android қосымшасы' : 'браузер'}. Тақырып: ${window.groowinTheme ? window.groowinTheme.current() : 'milk'}.`);
    const user = window.groowinUser && window.groowinUser();
    lines.push(user ? `Қолданушы аккаунтқа кірген: ${user}.` : 'Қолданушы аккаунтқа кірмеген (кірсе, жоспар мен тарих құрылғылар арасында синхрондалады).');

    lines.push('\nЖОБАЛАР (id | атауы | сипаттамасы | күйі):');
    projects.forEach((p) => lines.push(`${p.id} | ${p.title} | ${p.desc} | ${p.stage === 'main' ? 'негізгі' : 'beta'}${p.url ? '' : p.action ? ', осы хабтың ішінде' : ', әзірге жабық'}${p.android ? ', Android қосымшасы бар' : ''}`));

    const groups = {};
    pages.forEach((x) => { (groups[x.project] = groups[x.project] || []).push(x); });
    Object.keys(groups).forEach((id) => {
      lines.push(`\n${(byId(id) || { title: id }).title} ІШІНДЕГІ БЕТТЕР (атауы | тақырып | url):`);
      groups[id].forEach((x) => lines.push(`${x.title} | ${x.hint || ''} | ${decode(x.url)}`));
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
      nl.forEach((p) => lines.push(`${p.title}: ${news[p.id][0].text} (${new Date(news[p.id][0].date).toISOString().slice(0, 10)})`));
    }

    lines.push('\n' + PLATFORM);
    if (conn.on('unem')) lines.push('ҮНЕМ (қолданушының шығындары, тек қорытынды):\n' + unemSummary());
    if (wikiCtx) lines.push('\nУИКИПЕДИЯ (іздеу нәтижесі; сұраққа шынымен қатысты болса ғана сүйен, «Уикипедия бойынша» деп айт, қатысы жоқ болса елеме):\n' + wikiCtx);

    const en = englishCtx();
    if (en) lines.push(en);

    const mem = memory.read();
    lines.push('\nЕСІМДЕ (қолданушы туралы бұрын білгенің):' + (mem.length ? '' : ' әзірге ештеңе'));
    mem.forEach((m, i) => lines.push(`${i + 1}. ${m.fact}`));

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

    const G = window.groowinGoogle;
    const acc = window.groowinAccount && window.groowinAccount.user && window.groowinAccount.user();
    lines.push(`\nGROOWIN АККАУНТ: ${acc ? 'кірген, платформа құралдары (library_search, library_list, my_lessons, my_planner, my_materials) жұмыс істейді' : 'кірмеген: платформа құралдары қате береді, керек болса профильден кіруді ұсын'}. Уикипедия: ${conn.on('wiki') ? 'қосулы (wiki құралы)' : 'өшірулі'}.`);
    lines.push(window.groowinGoogle && window.groowinGoogle.has('mail') ? '\nGMAIL: қосулы (тек оқу). Хаттар туралы сұраса gmail_inbox құралын шақыр.' : '\nGMAIL: қазір рұқсат жоқ не мерзімі бітті. Хаттар туралы сұраса, бәрібір gmail_inbox шақыр: жауап астында «Қосу/Жаңарту» батырмасы шығады.');
    lines.push('\nСУРЕТ: actions ішіне {"do":"images","query":"<АҒЫЛШЫНША 2-4 нақты сөз: x-ray tube, refraction prism, red fox>","n":4} қоссаң, жауап астында ашық лицензиялы суреттер (Wikimedia Commons, Openverse) шығады. Физика құбылысын, құралды, жануарды, орынды, ағылшын сөзін түсіндіргенде немесе «сурет тап/көрсет» десе қос. Жалпы сөзді нақтыла («толқын» емес «ocean wave» не «sound wave diagram»). Автор, лицензия жазба.');
    lines.push('\nИНТЕРНЕТ: web_search {"query":"<іздеу сөзі, қажет болса орысша/ағылшынша>"} құралы бар. Жаңалық, соңғы оқиға, баға, курс, спорт нәтижесі, ауа-райынан тыс «қазір не болып жатыр», сен сенімсіз фактілер, 2025-2026 жылдарғы кез келген мәлімет сұралса, ОЛ ТУРАЛЫ ӨЗІҢ БІЛЕМІН ДЕП ОЙДАН ЖАУАП БЕРМЕ: алдымен web_search шақыр, сосын нәтижемен жауап бер. Жаңалықты күнімен айт. Қазақстанның мерекесі, салты, тарихи күні туралы сұраса, бүгінгі күнге байланыстысын айт.');
    lines.push('\nDRIVE құралдары: drive_find {"query":"<файл атауы не ішіндегі сөз, бос болса соңғылары>"} (Google Drive файлдары: id, атауы, түрі), drive_read {"id":"<drive_find id>"} (Docs, Sheets, Slides мәтіні). Оқығанды қысқа қорытып бер.');
    lines.push(window.groowinGoogle && window.groowinGoogle.has('docs') ? '\nDRIVE: оқуға қосулы. Файлдар туралы сұраса drive_find, сосын drive_read құралын шақыр.' : '\nDRIVE: қазір рұқсат жоқ не мерзімі бітті. Drive-тағы файлды сұраса, бәрібір drive_find шақыр: жауап астында «Қосу/Жаңарту» батырмасы шығады.');
    lines.push('\nGOOGLE: calendar_add (күнтізбеге оқиға) және drive_save (құжат) әрекеттері әрқашан жұмыс істейді: қолданушыға батырма шығады, бір басумен Google Calendar-ға қосады не құжатты файл етіп сақтайды. Керек болса батыл қос.');
    if (conn.on('weather')) {
      const w = wx.read();
      lines.push('\nАУА РАЙЫ: ' + (w.lat ? (wx.text(w) || 'әзірге жүктелмеді') : 'қала белгісіз. Ауа райы керек болса, қай қалада екенін сұра да {"do":"city","value":"<қала>"} әрекетімен сақта.'));
    }
    if (alarms.can()) {
      const al = alarms.list();
      if (al) lines.push(`\nЕСКЕРТКІШТЕР (Groowin хабарландыруы${al.notif ? '' : '; ⚠ ХАБАРЛАНДЫРУҒА РҰҚСАТ ЖОҚ: профильден «Рұқсат беру» басуын сұра'}): ` + (al.alarms.length ? al.alarms.map((x) => `${x.at} ${x.title}`).join('; ') : 'жоқ'));
    } else lines.push('\nЕСКЕРТКІШТЕР: тек Groowin Android қосымшасында. Сайтта remind әрекеті жоспарға қадам болып қосылады.');
    const ph = phoneCal(-1, 14);
    if (ph && ph.perm) {
      lines.push('ТЕЛЕФОН КҮНТІЗБЕСІ (кешеден бастап 14 күн, Google Calendar-мен синхрон):' + (ph.events.length ? '' : ' оқиға жоқ'));
      ph.events.slice(0, 30).forEach((e) => lines.push(`- ${e.start}${e.end ? '–' + e.end.slice(11) : ' (күні бойы)'} ${e.title}`));
      lines.push('Басқа күндер керек болса phone_calendar құралын шақыр.');
    } else if (ph) lines.push('ТЕЛЕФОН КҮНТІЗБЕСІ: әлі рұқсат жоқ (бірінші рет күнтізбеге қосқанда рұқсат сұралады).');
    if (G && G.has('cal')) {
      const ev = G.cached();
      lines.push('АЛДАҒЫ 7 КҮН КҮНТІЗБЕДЕ:' + (ev.length ? '' : ' оқиға жоқ'));
      ev.slice(0, 20).forEach((e) => lines.push(`- ${e.start.replace('T', ' ').slice(0, 16)} ${e.title}`));
    }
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
  function mailCard(a, i, m) {
    const what = `✉️ ${esc(a.subject || 'Хат')}<small>${esc(a.to || 'алушы көрсетілмеген')}</small>`;
    return `<div class="m-gcard"><span class="m-g-what">${what}</span><span class="m-g-tail"><button type="button" class="m-g-go" data-mail="${m.at}:${i}">Gmail-да ашу</button><button type="button" class="m-g-open" data-gcopy="${m.at}:${i}">Көшіру</button></span></div>`;
  }
  function remindCard(a) {
    const what = `⏰ ${esc(a.title || a.text || 'Ескерткіш')}<small>${esc(String(a.at || '').replace('T', ' ').slice(0, 16))}</small>`;
    let tail;
    const app = window.GroowinApp && window.GroowinApp.addEvent;
    const calTail = a.cal === 'intent' ? intentTxt
      : a.cal === 'done' && syncBad(a.sync) ? `<span class="m-g-err">${SYNC_TXT[a.sync][0]}</span>${intentBtn(a.key || '')}`
      : a.cal === 'done' ? `<span class="m-g-ok">✓ Күнтізбеге де қосылды${a.calWhere ? ' · ' + esc(a.calWhere) : ''}</span>`
      : a.cal === 'busy' ? '<span class="m-g-ok">Күнтізбеге жазып жатыр…</span>'
      : app ? `<button type="button" class="m-g-go" data-remcal="${esc(a.key || '')}">📅 Күнтізбеге де қосу</button>${a.cal === 'err' ? `<span class="m-g-err">${esc(a.calWhere || 'Қосылмады')}</span>` : ''}` : '';
    if (a.state === 'done') tail = `<span class="m-g-ok">✓ Хабарландыру қойылды</span>${a.notif === false ? '<button type="button" class="m-g-go" data-notif>Хабарландыруға рұқсат беру</button>' : ''}<button type="button" class="m-g-open" data-alarm-off="${esc(a.aid)}">Болдырмау</button>${calTail}`;
    else if (a.state === 'off') tail = '<span class="m-g-ok">Болдырылмады</span>';
    else if (a.state === 'plan') tail = '<span class="m-g-ok">Жоспарға қосылды (хабарландыру тек Groowin қосымшасында)</span>';
    else tail = `<span class="m-g-err">${esc(a.err || 'Қате')}</span>`;
    return `<div class="m-gcard"><span class="m-g-what">${what}</span><span class="m-g-tail">${tail}</span></div>`;
  }
  function gCard(a, i, m) {
    if (a && a.do === 'remind') { a.key = m.at + ':' + i; return remindCard(a); }
    if (a && a.do === 'email_draft') return mailCard(a, i, m);
    if (!a || (a.do !== 'calendar_add' && a.do !== 'drive_save')) return '';
    const cal = a.do === 'calendar_add';
    const what = cal ? `📅 ${esc(a.title || 'Оқиға')}<small>${esc([a.date && plan.fmtDue ? a.date : '', a.time || ''].filter(Boolean).join(' · '))}</small>` : `📄 ${esc(a.title || 'Құжат')}<small>${window.groowinGoogle && window.groowinGoogle.has('drive') ? 'Google Docs' : 'Құжат (Word, Google Docs ашады)'}</small>`;
    let tail;
    if (a.state === 'intent') tail = intentTxt;
    else if (a.state === 'done' && cal && syncBad(a.sync)) tail = `<span class="m-g-err">${SYNC_TXT[a.sync][0]}</span>${intentBtn(m.at + ':' + i)}${SYNC_TXT[a.sync][1] && window.GroowinApp && window.GroowinApp.openSyncSettings ? '<button type="button" class="m-g-open" data-syncset>Синхрон</button>' : ''}`;
    else if (a.state === 'done') tail = `<span class="m-g-ok">✓ ${cal ? (a.sync === 'synced' ? 'Google Calendar-ға қосылды' : 'Күнтізбеге жазылды') + (a.where ? ' · ' + esc(a.where) : '') : 'Drive-қа сақталды'}</span>${a.alarm ? `<span class="m-g-ok">⏰ ${hm(a.alarm)}-де Groowin хабарландыру жібереді</span>` : ''}${a.sync && SYNC_TXT[a.sync] ? `<span class="${/^(master|cal_sync|gone)/.test(a.sync) ? 'm-g-err' : 'm-g-ok'}">${SYNC_TXT[a.sync][0]}</span>${SYNC_TXT[a.sync][1] && window.GroowinApp && window.GroowinApp.openSyncSettings ? '<button type="button" class="m-g-go" data-syncset>Синхронды қосу</button>' : ''}` : ''}${a.link ? `<button type="button" class="m-g-open" data-glink="${esc(a.link)}">Ашу</button>` : a.eid && window.GroowinApp && window.GroowinApp.openEvent ? `<button type="button" class="m-g-open" data-gev="${a.eid}:${a.start || 0}">Ашу</button>` : ''}`;
    else if (a.state === 'busy') tail = '<span class="m-g-ok">Жіберіп жатыр…</span>';
    else if (a.state === 'err') tail = `<span class="m-g-err">${esc(a.err || 'Қате')}</span>${cal ? intentBtn(m.at + ':' + i) : ''}<button type="button" class="m-g-go" ${cal && window.GroowinApp && window.GroowinApp.addEvent ? 'data-gnative' : cal ? 'data-gtpl' : 'data-gdoc'}="${m.at}:${i}">Қайталау</button>`;
    else if (window.groowinGoogle && window.groowinGoogle.has(cal ? 'cal' : 'drive')) tail = `<button type="button" class="m-g-go" data-grun="${m.at}:${i}">${G_ICON} ${cal ? 'Күнтізбеге қосу' : 'Drive-қа сақтау'}</button>`;
    // Google тікелей қосылмаса да жұмыс істейді: толтырылған оқиға не .doc файл
    else tail = cal
      ? (window.GroowinApp && window.GroowinApp.addEvent
        ? `<button type="button" class="m-g-go" data-gnative="${m.at}:${i}">📅 Күнтізбеге қосу</button>${window.GroowinApp.insertEvent ? `<button type="button" class="m-g-open" data-gintent="${m.at}:${i}">Күнтізбеде өзім сақтаймын</button>` : ''}`
        : `<button type="button" class="m-g-go" data-gtpl="${m.at}:${i}">${G_ICON} Күнтізбеге қосу</button>`)
      : `<button type="button" class="m-g-go" data-gdoc="${m.at}:${i}">${window.GroowinApp && window.GroowinApp.shareDoc ? 'Файл етіп жіберу' : 'Файл етіп жүктеу'}</button><button type="button" class="m-g-open" data-gcopy="${m.at}:${i}">Көшіру</button>`;
    return `<div class="m-gcard"><span class="m-g-what">${what}</span><span class="m-g-tail">${tail}</span></div>`;
  }

  async function runGoogle(at, i) {
    const m = chat.find((x) => String(x.at) === String(at));
    const a = m && m.actions && m.actions[i];
    const G = window.groowinGoogle;
    if (!a || !G) return;
    if (!G.has(a.do === 'calendar_add' ? 'cal' : 'drive')) {
      store.set('groowin-google-pending', { at, i, t: Date.now() });
      try {
        const how = await G.connect(a.do === 'calendar_add' ? 'cal' : 'drive');
        if (how === 'browser') toastNote('Браузерде Google рұқсатын бер. Groowin-ге қайтқанда әрекет өзі орындалады.');
      } catch (e) { a.state = 'err'; a.err = 'Google қосылмады: ' + e.message; saveChat(); renderChat(); }
      return;
    }
    a.state = 'busy'; renderChat();
    try {
      const r = a.do === 'calendar_add' ? await G.addEvent(a) : await G.saveDoc({ title: a.title, text: a.text || m.content });
      a.state = 'done'; a.link = r.link;
    } catch (e) { a.state = 'err'; a.err = e.message; }
    saveChat(); renderChat();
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

  // Google-дан қайтқанда: күтіп тұрған әрекетті орындаймыз
  function resumeGoogle() {
    const G = window.groowinGoogle;
    const p = store.get('groowin-google-pending', null);
    if (!G || !G.ready()) return;
    if (G.has('cal')) G.upcoming().catch(() => {});
    if (!p || Date.now() - p.t > 30 * 60e3) return;
    localStorage.removeItem('groowin-google-pending');
    openMaestro('chat');
    // Керек рұқсатқа белгі қойылмаса, Google терезесін қайта-қайта ашпаймыз
    const pm = chat.find((x) => String(x.at) === String(p.at));
    const pa = pm && pm.actions && pm.actions[p.i];
    if (pa && !G.has(pa.do === 'calendar_add' ? 'cal' : 'drive')) { pa.state = 'err'; pa.err = 'Google терезесінде бұл рұқсатқа белгі қойылмады'; saveChat(); renderChat(); return; }
    runGoogle(p.at, p.i);
  }
  document.addEventListener('groowin:google', () => { if (dlg.open) renderChat(); setTimeout(resumeGoogle, 300); });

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
    const known = knownUrls();
    const acts = (m.actions || []).map((a) => actionButton(a, known)).filter(Boolean).join('');
    const viz = (m.actions || []).filter((a) => a && (a.do === 'show' || a.do === 'draw')).slice(0, 2)
      .map((a) => (a.do === 'show' ? (window.groowinViz ? window.groowinViz(a.kind, a.caption) : '') : (window.groowinDraw ? window.groowinDraw(a) : ''))).join('');
    const gst = m.gneed && window.groowinGoogle ? window.groowinGoogle.state(m.gneed) : '';
    const gacts = (m.actions || []).map((a, i) => gCard(a, i, m)).filter(Boolean).join('')
      + (gst === 'none' || gst === 'expired' ? `<div class="m-gcard"><span class="m-g-what">${m.gneed === 'mail' ? 'Gmail' : 'Google Drive'}<small>${gst === 'expired' ? 'Рұқсат мерзімі бітті' : 'Қосылмаған'}</small></span><span class="m-g-tail"><button type="button" class="m-g-go" data-conn-g="${m.gneed}">${G_ICON} ${gst === 'expired' ? 'Жаңарту' : 'Қосу'}</button></span></div>` : '');
    const notes = (m.notes || []).map((n) => (typeof n === 'string' ? { text: n } : n))
      .map((n) => (n.project ? `<li><button type="button" class="m-note-link" data-goplan="${esc(n.project)}">${esc(n.text)}</button></li>` : `<li>${esc(n.text)}</li>`)).join('');
    return `<li class="m-msg ai${m.error ? ' err' : ''}" data-at="${m.at || ''}">
      <span class="m-ava" aria-hidden="true">${ART('maestro')}</span>
      <div class="m-body">${(m.steps || []).length ? `<details class="m-steps"><summary>${m.steps.length} қадам жасады</summary><ul>${m.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>` : ''}${md(m.content)}${pics(m)}${srcList(m.sources)}${m.error ? '<button type="button" class="m-retry" data-retry>Қайта жіберу ↻</button>' : ''}${viz}${gacts}${notes ? `<ul class="m-notes">${notes}</ul>` : ''}${acts ? `<div class="m-acts">${acts}</div>` : ''}</div>
    </li>`;
  }
  // Келесі сұраққа ұсыныс: тек соңғы жауаптың астында
  function nextChips(m) {
    const list = (Array.isArray(m.next) ? m.next : []).filter((x) => typeof x === 'string' && x.trim()).slice(0, 3);
    return list.length ? `<li class="m-next">${list.map((x, i) => `<button type="button" class="chip" style="--i:${i}" data-say="${esc(x.slice(0, 120))}"><span>${esc(x.slice(0, 120))}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>`).join('')}</li>` : '';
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
    const n = 2 + ['unem', 'wiki'].filter((k) => c[k]).length;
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
  /* Gmail мен Drive жолдары: нақты күйін көрсетеді (қосулы, мерзімі бітті, Google Cloud-та өшірулі) */
  const G_PROJECT = '756940397713';
  const gcLink = (path, text) => `<a class="conn-link" href="https://console.cloud.google.com/${path}${path.includes('?') ? '&' : '?'}project=${G_PROJECT}" target="_blank" rel="noopener">${text}</a>`;
  const isAdmin = () => !!(window.groowinGate && window.groowinGate.role && window.groowinGate.role() === 'admin');
  function gRow(ic, kind, title, onText, offText) {
    const G = window.groowinGoogle;
    const st = G ? G.state(kind) : 'none';
    const api = kind === 'mail' ? ['apis/library/gmail.googleapis.com', 'Gmail API'] : ['apis/library/drive.googleapis.com', 'Google Drive API'];
    const sub = {
      ok: onText,
      expired: 'Рұқсат бар, бірақ мерзімі бітті: Google оны 1 сағатқа ғана береді. «Жаңарту» бас',
      off: `Рұқсат берілді, бірақ ${api[1]} өшірулі. ` + (isAdmin() ? `${gcLink(api[0], api[1] + ' бетін ашып')}, «Enable» бас, сосын «Тексеру»` : 'Мұны хаб әкімшісі қосады'),
      bad: 'Google бұл аккаунтқа рұқсат бермеді. Жұмыс не мектеп поштасы болса, оны ұйым шектеген болуы мүмкін',
      none: offText,
    }[st];
    const tail = st === 'ok' ? '<span class="conn-on">қосулы</span>' : st === 'off' || st === 'bad' ? '<button type="button" class="conn-btn" data-gprobe>Тексеру</button>'
      : `<button type="button" class="conn-btn" data-conn-g="${kind}">${st === 'expired' ? 'Жаңарту' : 'Қосу'}</button>`;
    return `<li class="conn-row"><span class="conn-ic">${CONN_ICON[ic]}</span><span class="conn-txt"><b>${title}</b><small>${sub}</small></span>${tail}</li>`;
  }
  // Google «Access blocked» бетінен кері қайтармайды, сондықтан не істеу керегін осында айтамыз
  function gHelp() {
    const G = window.groowinGoogle;
    if (!G) return '';
    const n = G.note();
    const wait = G.pending();
    if (!n && !wait) return '';
    return `<li class="conn-diag conn-ghelp" role="status">${n ? `<p>${esc(n.text)}</p>` : '<p><b>Google рұқсаты аяқталмады.</b> Google терезесінде не жазылды?</p>'}
      ${wait ? `<p><b>«Access blocked», «Доступ заблокирован» не 403:</b> ${isAdmin() ? `${gcLink('auth/audience', 'Audience бетін аш')}, «Test users» → «Add users» дегенге өз Gmail-ыңды қос, сосын қайта «Қосу» бас.` : 'хаб әкімшісіне айт, ол поштаңды Google-дағы тізімге қосады.'}</p>
      <p><b>«Google hasn’t verified this app»:</b> «Advanced» (Дополнительно) → «Go to…» (Перейти) бас.</p>
      <p><b>Рұқсаттар тізімі шықса:</b> Gmail мен Drive белгілерін қойып, «Continue» бас.</p>` : ''}
      <p><button type="button" class="conn-link" data-gdismiss>Жабу</button></p></li>`;
  }
  function renderConn() {
    const box = document.getElementById('conn-list');
    if (!box) return;
    const c = conn.read();
    const G = window.groowinGoogle;
    const n = (unemData() || { tx: [] }).tx.length;
    const sw = (k) => `<button type="button" class="conn-sw" role="switch" aria-checked="${!!c[k]}" data-conn-toggle="${k}" aria-label="Қосу/өшіру"><i></i></button>`;
    const on = '<span class="conn-on">қосулы</span>';
    const app = !!(window.GroowinApp && window.GroowinApp.addEvent);
    const acc = window.groowinAccount && window.groowinAccount.user && window.groowinAccount.user();
    const al = alarms.can() ? alarms.list() : null;
    const calOk = app && window.GroowinApp.calPerm ? window.GroowinApp.calPerm() : app;
    const wxs = wx.read();
    const row = (ic, title, sub, tail) => `<li class="conn-row"><span class="conn-ic">${CONN_ICON[ic]}</span><span class="conn-txt"><b>${title}</b><small>${sub}</small></span>${tail}</li>`;
    box.innerHTML = [
      row('unem', 'Үнем', n ? `Шығындар қорытындысы · ${n} жазба` : 'Бұл құрылғыда әзірге жазба жоқ', sw('unem')),
      row('wiki', 'Уикипедия', 'Маэстро фактіні Уикипедиядан тексереді', sw('wiki')),
      row('board', 'Groowin платформасы', acc ? 'Кітапхана (оқулықтар, беттерімен), ҚМЖ, жоспарлағыш, материалдар' : 'Жоғарыда аккаунтқа кірсең, Маэстро кітапхана мен ҚМЖ-ларыңды көреді', acc ? on : '<span class="conn-off">кіру керек</span>'),
      row('cal', 'Күнтізбе', !app ? 'Оқиға Google Calendar-да дайын тұрып ашылады'
        : calOk ? 'Маэстро телефон күнтізбесін көреді және оған жазады (Google-мен синхрон)'
        : permDenied.calendar ? 'Рұқсат берілмеді. Баптаудан «Күнтізбе» рұқсатын қос' : 'Қоссаң, телефон бір рет рұқсат сұрайды',
        !app ? on : calOk ? on : permDenied.calendar ? '<button type="button" class="conn-btn" data-appset>Баптау</button>' : '<button type="button" class="conn-btn" data-calperm>Қосу</button>'),
      row('bell', 'Хабарландыру', alarms.can() ? (al && al.notif ? `Маэстро нақты уақытта хабарландыру жібереді${al.alarms.length ? ' · алдағы: ' + al.alarms.length : ''}` : 'Хабарландыруға рұқсат керек') : 'Хабарландыру тек Groowin қосымшасында (сайтта жоспарға қосылады)', alarms.can() ? (al && al.notif ? on : '<button type="button" class="conn-btn" data-notif>Рұқсат беру</button>') : '<span class="conn-off">қосымшада</span>'),
      row('weather', 'Ауа райы', wxs.lat ? `${esc(wxs.city)} · <button type="button" class="conn-link" data-wx-city>қаланы ауыстыру</button>` : '<button type="button" class="conn-link" data-wx-city>Қаланы көрсет</button>', sw('weather')),
      app && window.GroowinApp.setMorning ? row('bell', 'Таңғы шолу' + (window.GroowinApp.morningTime ? ' ' + window.GroowinApp.morningTime() : ''), window.GroowinApp.morningOn() ? 'Күнде осы уақытта хабарлама: ауа райы, бүгінгі жоспар, мереке не тарихи күн' : 'Өшірулі. Қоссаң, күнде таңертең ауа райы, жоспар, мереке хабарланады',
        `${window.GroowinApp.setMorningTime && window.GroowinApp.morningOn() ? `<input type="time" class="conn-time" data-morning-time value="${window.GroowinApp.morningTime()}" aria-label="Хабарлама уақыты">` : ''}<button type="button" class="conn-btn" data-morning>${window.GroowinApp.morningOn() ? 'Өшіру' : 'Қосу'}</button>`) : '',
      app ? row('widget', 'Үй экраны виджеті', window.GroowinApp.hasWidget && window.GroowinApp.hasWidget() ? 'Орнатылған. Жоғары-төмен сырғытсаң, келесі шығады: жоспар, English сөзі, мереке, физика' : window.GroowinApp.canPinWidget && window.GroowinApp.canPinWidget() ? 'Бір ұзын плитка, сырғытсаң ауысады: жоспар, English сөзі, мереке, физика'
        : window.GroowinApp.pinWidget ? 'Үй экранын ұзақ бас → Виджеттер → Groowin' : 'Қосымшаны жаңарт: Профиль → жаңарту. Сосын үй экранын ұзақ бас → Виджеттер → Groowin',
        window.GroowinApp.hasWidget && window.GroowinApp.hasWidget() ? '<span class="conn-on conn-ok">✓ қосылды</span>' : window.GroowinApp.canPinWidget && window.GroowinApp.canPinWidget() ? '<button type="button" class="conn-btn" data-pinw>Қосу</button>' : '<span class="conn-off">қолмен</span>') : '',
      gHelp(),
      gRow('gmail', 'mail', 'Gmail', 'Маэстро хаттарыңды санаттайды (жарнама, маңызды). Тек оқиды. Сұрағанда жіберуші мен тақырып ЖИ-ге барады, хат мәтіні бармайды',
        'Қоссаң, Маэстро кіріс хаттарды қарап, қайсысы жарнама, қайсысы маңызды екенін айтады (тек оқиды)'),
      gRow('drive', 'docs', 'Google Drive', 'Маэстро Drive-тағы файлдарды тауып оқиды (Docs, Sheets, Slides), құжатты сақтайды. Ештеңе өшірмейді',
        'ҚМЖ, тестті файл етіп сақтау қазір де жұмыс істейді. Қоссаң, Маэстро Drive-тағы құжаттарыңды тауып оқиды'),
    ].join('');
  }
  window.groowinRenderConn = renderConn;
  document.addEventListener('change', (e) => {
    const ti = e.target.closest && e.target.closest('[data-morning-time]');
    if (!ti || !ti.value) return;
    const [h, m] = ti.value.split(':').map(Number);
    try { window.GroowinApp.setMorningTime(h, m); } catch (er) {}
    renderConn();
  });
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-conn-toggle]');
    if (t) { conn.toggle(t.dataset.connToggle); renderConn(); return; }
    if (e.target.closest('#conn-list [data-notif]')) { window.GroowinApp.askNotify(); setTimeout(renderConn, 2500); return; }
    const wc = e.target.closest('[data-wx-city]');
    if (wc) {
      const v = prompt('Қай қала? (мысалы: Алматы, Шымкент)', wx.read().city || '');
      if (v && v.trim()) wx.setCity(v.trim()).catch((er) => alert(er.message));
      return;
    }
    if (e.target.closest('[data-morning-time]')) return;
    if (e.target.closest('[data-morning]')) { window.GroowinApp.setMorning(!window.GroowinApp.morningOn()); renderConn(); return; }
    if (e.target.closest('[data-calperm]')) { window.GroowinApp.askCalendar(); return; }
    if (e.target.closest('[data-gprobe]')) { const b = e.target.closest('[data-gprobe]'); b.disabled = true; b.textContent = 'Тексеріп жатыр…'; window.groowinGoogle.probe().then(renderConn, renderConn); return; }
    if (e.target.closest('[data-gdismiss]')) { localStorage.removeItem('groowin-google-want'); window.groowinGoogle.say(''); return; }
    if (e.target.closest('[data-pinw]')) { window.GroowinApp.pinWidget(); let n = 0; const t = setInterval(() => { renderConn(); if (++n > 30 || window.GroowinApp.hasWidget()) clearInterval(t); }, 1500); return; }
    if (e.target.closest('[data-appset]')) { window.GroowinApp.appSettings(); return; }
    const g = e.target.closest('[data-conn-g]');
    if (g) {
      const G = window.groowinGoogle;
      if (!G) return;
      if (g.dataset.connG === 'off') { G.forget(); renderConn(); return; }
      g.disabled = true;
      localStorage.removeItem('groowin-google-pending');
      G.connect(g.dataset.connG).then((how) => { g.textContent = how === 'browser' ? 'Браузерде жалғастыр' : 'Google ашылуда…'; })
        .catch((er) => { localStorage.removeItem('groowin-google-want'); G.say('Google ашылмады: ' + (er.message || 'желі жоқ'), true); });
      return;
    }
    if (e.target.closest('#account-open')) setTimeout(renderConn, 0);
  });
  document.addEventListener('groowin:google', () => renderConn());
  // Google-дан қолмен оралды: рұқсат келмесе, бірнеше секундтан кейін көмек көрсетіледі
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && window.groowinGoogle && localStorage.getItem('groowin-google-want')) setTimeout(renderConn, 4500); });
  window.addEventListener('pageshow', (e) => { if (e.persisted) renderConn(); });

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
      const sum = summary();
      log.innerHTML = `<li class="m-hello">
        <span class="m-hello-art" aria-hidden="true">${ART('maestro')}</span>
        <p class="m-hello-title">${esc(greeting())}${name ? ', ' + esc(name) : ''}!</p>
        <p class="m-hello-sum">${esc(sum || 'Мен Маэстро. Сұрағыңды қарапайым тілмен жаза бер: түсіндіремін, табамын, жоспар құрамын.')}</p>
        ${sum ? '<button type="button" class="m-note-link" data-goplan="">Жобаларымды ашу</button>' : ''}
        <div class="m-starters">${starters().map((x) => `<button type="button" class="chip" data-say="${esc(x)}">${esc(x)}</button>`).join('')}</div>
        <div class="m-conn">${gChip()}<button type="button" class="m-conn-btn" id="m-mem-chip" hidden></button></div>
        <div class="m-mem" id="m-mem" hidden></div>
        ${histHtml()}
      </li>`;
      renderMemory();
    } else {
      const last = chat[chat.length - 1];
      log.innerHTML = chat.map(bubble).join('') + (!busy && last && last.role === 'assistant' ? nextChips(last) : '') + (busy ? '<li class="m-msg ai typing"><span class="m-ava" aria-hidden="true">' + ART('maestro') + '</span><div class="m-body"><span class="think"><span class="dots"><i></i><i></i><i></i></span><span id="m-think"></span></span><button type="button" class="m-stop" data-stop aria-label="Тоқтату">Тоқтату</button></div></li>' : '')
        + (interrupted() ? '<li class="m-next"><button type="button" class="chip m-resume" data-retry><span>Жауап толмай қалды. Жалғастыру</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></li>' : '');
    }
    $('m-clear').hidden = !chat.length;
    typeset(log);
    scrollEnd();
  }

  /* Соңғы хабарламаға түсу және «төмен» батырмасы */
  function scrollEnd(smooth) {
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

  function saveChat() { store.set(CHAT_KEY, chat.slice(-CHAT_MAX)); }

  /* ---------- Бұрынғы сөйлесулер ---------- */
  const ARCH_KEY = 'groowin-maestro-archive';
  const archive = () => store.get(ARCH_KEY, []).filter((x) => x && Array.isArray(x.chat));
  function stash() {
    const first = chat.find((m) => m.role === 'user');
    if (!first) return;
    const list = archive().filter((x) => x.id !== chat.id);
    list.unshift({ id: Date.now().toString(36), title: first.content.slice(0, 70), at: Date.now(), chat: chat.slice(-CHAT_MAX) });
    store.set(ARCH_KEY, list.slice(0, 20));
  }
  function restore(id) {
    const it = archive().find((x) => x.id === id);
    if (!it) return;
    stash();
    store.set(ARCH_KEY, archive().filter((x) => x.id !== id));
    chat = it.chat;
    saveChat();
    renderChat();
  }
  function histHtml() {
    const list = archive();
    if (!list.length) return '';
    const when = (t) => { const d = new Date(t); return iso(d) === iso(new Date()) ? d.toTimeString().slice(0, 5) : `${d.getDate()} ${['қаң', 'ақп', 'нау', 'сәу', 'мам', 'мау', 'шіл', 'там', 'қыр', 'қаз', 'қар', 'жел'][d.getMonth()]}`; };
    return `<div class="m-hist"><p class="m-mem-title">Бұрынғы сөйлесулер</p><ul>${list.slice(0, 8).map((x) => `<li><button type="button" data-hist="${esc(x.id)}"><span>${esc(x.title)}</span><time>${esc(when(x.at))}</time></button><button type="button" class="x" data-histdel="${esc(x.id)}" aria-label="Өшіру">×</button></li>`).join('')}</ul></div>`;
  }

  // Қауіпсіз әрекеттер бірден орындалады, ашу әрекеттері батырма болып қалады
  function applyActions(actions) {
    const notes = [];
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
        const m = memory.add(a.fact);
        if (m) notes.push({ text: 'Есімде сақтадым: ' + m.fact });
      } else if (a.do === 'forget') {
        const m = memory.read()[Number(a.n) - 1];
        if (m) { memory.remove(m.id); notes.push({ text: 'Ұмыттым: ' + m.fact }); }
      } else if (a.do === 'remind' && a.at) {
        const at = String(a.at).replace('T', ' ').slice(0, 16);
        if (alarms.can()) {
          const r = alarms.set({ id: 'm' + Date.now() + Math.random().toString(36).slice(2, 5), title: cut(a.title || a.text || 'Ескерткіш', 120), text: cut(a.text || '', 300), at });
          if (r.ok) { a.state = 'done'; a.aid = r.id; a.notif = r.notif; a.exact = r.exact; } else { a.state = 'err'; a.err = r.error || 'Қойылмады'; }
        } else {
          const t = plan.addTask(`⏰ ${a.title || a.text} (${at.slice(11)})`, at.slice(0, 10), '');
          a.state = t ? 'plan' : 'err'; a.err = t ? '' : 'Қойылмады';
        }
      } else if (a.do === 'city' && a.value) {
        wx.setCity(a.value).then((g) => { const c = conn.read(); if (!c.weather) conn.toggle('weather'); toastNote(`🌤 Қала сақталды: ${g.city}`); }).catch((e) => toastNote('Қала табылмады: ' + e.message));
      } else if (a.do === 'calendar_add' || a.do === 'drive_save') {
        a.state = 'wait'; // Google әрекеті: runGoogle() орындайды
      } else if (a.do === 'theme' && /^(white|milk|black)$/.test(a.value) && window.groowinTheme) {
        window.groowinTheme.set(a.value);
        notes.push({ text: 'Тақырып ауысты' });
      }
    });
    return notes;
  }

  // Жіберілетін тарих: соңғы 16 хабарлама, ұзын жауаптар қысқартылады (модельге контекст көп қалады)
  function actNote(m) {
    const acts = (m.actions || []).filter((a) => a && (a.do === 'calendar_add' || a.do === 'drive_save' || a.do === 'remind' || a.do === 'email_draft'));
    if (!acts.length) return '';
    return '\n[ЖҮЙЕ ЖАЗБАСЫ, қолданушы көрмейді: ' + acts.map((a) => {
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
  const history4api = () => chat.filter((m) => !m.local && !m.error).slice(-16).map((m, i, arr) => ({
    role: m.role,
    content: (i < arr.length - 4 && m.content.length > 1500 ? m.content.slice(0, 1500) + ' …' : m.content) + (m.role === 'assistant' ? actNote(m) : '')
      + (m.doc ? `\n\n[ҚОЛДАНУШЫ ҚОСҚАН ҚҰЖАТ «${m.doc.name}»${m.doc.text.length > (i < arr.length - 4 ? 1500 : 14000) ? ', қысқартылған' : ''}]:\n` + m.doc.text.slice(0, i < arr.length - 4 ? 1500 : 14000) : ''),
  }));
  let ctl = null;
  let thinkNote = '';

  const deepMsg = (d, id) => ({ role: 'assistant', content: d.reply, sources: (d.sources || []).slice(0, 20), steps: (d.steps || (d.queries || []).map((x) => 'Іздеді: ' + x)), actions: d.image ? [{ do: 'images', query: d.image }] : [], deep: true, jobId: id, next: ['Қысқаша жазып бер', 'Толығырақ айтшы', 'Тағы ізде'], at: Date.now() });

  async function say(text, opts = {}) {
    text = String(text || '').trim();
    if (busy || (!text && !opts.again && !att)) return;
    if (!opts.again) {
      const u = { role: 'user', content: (text || 'Осы құжатты қарап шық: негізгі ойын қысқаша айт.').slice(0, 2000), at: Date.now() };
      if (att) { u.doc = att; att = null; renderAtt(); }
      chat.push(u);
    }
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
    let msg;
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
      const G = window.groowinGoogle;
      const lastQ = [...chat].reverse().find((x) => x.role === 'user');
      const [, w] = await Promise.all([
        G && G.has('cal') ? Promise.race([G.upcoming().catch(() => {}), new Promise((r) => setTimeout(r, 2500))]) : null,
        wikiFor(lastQ && lastQ.content),
        conn.on('weather') ? Promise.race([wx.load().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]) : null,
        Promise.race([loadEnglish(), new Promise((r) => setTimeout(r, 2500))]),
      ]);
      wikiCtx = w || '';
      // Агент циклі: Маэстро құрал шақырса, нәтижесін беріп қайта сұраймыз (ең көбі 3 айналым)
      const extra = [];
      const steps = [];
      let gneed = '';
      let d;
      for (let round = 0; round < 4; round++) {
        const r = await fetch(ENDPOINT, {
          method: 'POST',
          signal: ctl.signal,
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + device(), 'x-hub-token': (window.groowinGate && await window.groowinGate.token()) || '' },
          body: JSON.stringify({ messages: [...history4api(), ...extra], context: context() }),
        });
        d = await r.json().catch(() => ({}));
        if (!r.ok && d.quota) showQuota(d.quota);
        if (!r.ok || !d.reply) throw new Error(d.error || 'Маэстро қазір жауап бере алмады. Сәлден соң қайта көр.');
        if (d.quota) showQuota(d.quota);
        const calls = (d.actions || []).filter((a) => a && a.do === 'tool' && TOOLS[a.name]).slice(0, 3);
        if (!calls.length || round === 3) break;
        calls.forEach((c) => steps.push((TOOL_LABEL[c.name] || (() => c.name))(c.args || {})));
        const el = $('m-think');
        if (el) el.textContent = steps[steps.length - 1] + '…';
        thinkNote = steps[steps.length - 1];
        const res = await Promise.all(calls.map(runTool));
        calls.forEach((c) => { const k = c.name === 'gmail_inbox' ? 'mail' : /^drive_/.test(c.name) ? 'docs' : ''; if (k && window.groowinGoogle && /none|expired/.test(window.groowinGoogle.state(k))) gneed = k; });
        extra.push({ role: 'assistant', content: JSON.stringify({ reply: d.reply, actions: calls }) });
        extra.push({ role: 'user', content: 'ҚҰРАЛ НӘТИЖЕСІ (қолданушы көрмейді, сен оқы):\n' + JSON.stringify(res).slice(0, 6000) + '\nЕнді осыған сүйеніп қолданушыға толық жауап бер (дереккөзін көрсет). Тағы дерек керек болса ғана тағы құрал шақыр.' });
      }
      thinkNote = '';
      const next = Array.isArray(d.next) ? d.next : [];
      if (d.cut) next.unshift('Жалғастыр');
      let acts = (d.actions || []).filter((a) => !(a && a.do === 'tool'));
      // «Еске сал» = тек хабарландыру: қолданушы күнтізбені өзі атамаса, remind-пен бірге келген calendar_add алынады (карточкада «Күнтізбеге де қосу» бар)
      if (acts.some((a) => a && a.do === 'remind') && !/күнтізбе|календар|calendar/i.test((lastQ && lastQ.content) || '')) acts = acts.filter((a) => !(a && a.do === 'calendar_add'));
      msg = { role: 'assistant', content: d.reply, actions: acts, next, steps, at: Date.now() };
      // Модель құралды шақырмай «қосылмаған» десе де, батырма шықсын
      const gq = (lastQ && lastQ.content) || '';
      if (!gneed && !acts.some((x) => x && /^(email_draft|drive_save)$/.test(x.do))) gneed = /gmail|гма[ий]л|почта|пошта(м|н)|хаттар/i.test(gq) ? 'mail' : /google drive|гугл диск|\bdrive\b|драйв/i.test(gq) ? 'docs' : '';
      if (gneed && window.groowinGoogle && /none|expired/.test(window.groowinGoogle.state(gneed))) msg.gneed = gneed;
      msg.notes = applyActions(msg.actions);
      }
    } catch (e) {
      const aborted = e && e.name === 'AbortError';
      msg = { role: 'assistant', error: true, at: Date.now(), content: aborted ? (ctl.signal.reason === 'timeout' ? 'Жауап тым ұзаққа созылды. Қайта жіберіп көр.' : 'Тоқтатылды.') : e.message === 'offline' || e instanceof TypeError ? 'Желі жоқ сияқты. Интернет қосылғанда қайта жібер.' : e.message };
    }
    clearTimeout(guard);
    clearInterval(tick);
    ctl = null;
    busy = false;
    liveJob = '';
    localStorage.removeItem('groowin-maestro-pending');
    if (!(msg.jobId && chat.some((m) => m.jobId === msg.jobId))) chat.push(msg);
    saveChat();
    renderChat();
    if (!msg.error && window.groowinGoogle) {
      (msg.actions || []).forEach((a, i) => { if (a.state === 'wait' && window.groowinGoogle.has(a.do === 'calendar_add' ? 'cal' : 'drive')) runGoogle(msg.at, i); });
    }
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
    return !busy && last && last.role === 'user';
  }

  log.addEventListener('click', (e) => {
    const s = e.target.closest('[data-say]');
    if (s) { const t = s.dataset.say; if (/^Қысқаша/.test(t) && deep.on) deep.set(false); say(t); return; }
    const gp = e.target.closest('[data-goplan]');
    if (gp) { tab('plan'); if (gp.dataset.goplan) { const c = document.querySelector(`#m-plan [data-p="${CSS.escape(gp.dataset.goplan)}"]`); if (c) c.click(); } return; }
    const fg = e.target.closest('[data-forget]');
    if (fg) { memory.remove(fg.dataset.forget); return; }
    const gr = e.target.closest('[data-grun]');
    if (gr) { const [at, i] = gr.dataset.grun.split(':'); runGoogle(at, Number(i)); return; }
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
        const t = a.do === 'email_draft' ? (a.subject ? a.subject + '\n\n' : '') + (a.body || '') : (a.title ? a.title + '\n\n' : '') + (a.text || m.content);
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
      window.GroowinApp.addEvent(JSON.stringify({ id: at + ':' + i, title: a.title || a.text, date: t.slice(0, 10), time: t.slice(11, 16), minutes: 30, remind: -1, note: a.text || '' }));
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
    if (e.target.closest('[data-notif]')) { window.GroowinApp.askNotify(); return; }
    const ao = e.target.closest('[data-alarm-off]');
    if (ao) {
      window.GroowinApp.cancelAlarm(ao.dataset.alarmOff);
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
    if (e.target.closest('[data-stop]')) { if (ctl) ctl.abort(); return; }
    const hs = e.target.closest('[data-hist]');
    if (hs) { restore(hs.dataset.hist); return; }
    const hd = e.target.closest('[data-histdel]');
    if (hd) { store.set(ARCH_KEY, archive().filter((x) => x.id !== hd.dataset.histdel)); renderChat(); return; }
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
  $('m-form').addEventListener('submit', (e) => { e.preventDefault(); const v = input.value; input.value = ''; grow(); say(v); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('m-form').requestSubmit(); }
  });
  function grow() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 160) + 'px'; }
  input.addEventListener('input', grow);
  $('m-clear').addEventListener('click', () => { stash(); chat = []; saveChat(); renderChat(); input.focus(); });

  /* ---------- Терезе: дөңгелек батырмадан толық экранға жайылады ---------- */

  const fab = $('maestro-open');
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  function tab(name) {
    const was = dlg.dataset.tab;
    dlg.dataset.tab = name;
    dlg.querySelectorAll('[role="tab"]').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === name)));
    $('m-chat').hidden = name !== 'chat';
    $('m-plan').hidden = name !== 'plan';
    const pane = name === 'chat' ? $('m-chat') : $('m-plan');
    if (was !== name) { pane.classList.remove('pane-in'); void pane.offsetWidth; pane.classList.add('pane-in'); }
    if (name === 'plan') plan.render();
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
    renderChat();
    peekQuota();
    if (!dlg.open) {
      dlg.classList.remove('closing');
      dlg.showModal();
      document.documentElement.classList.add('m-open');
      // Телефондағы «Артқа» Маэстроны жабады
      if (!(history.state && history.state.maestro)) history.pushState({ maestro: 1 }, '');
      reveal(true);
    }
    tab(t || dlg.dataset.tab || 'chat');
  }

  function finish() {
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
  addEventListener('popstate', () => { if (dlg.open && !/^#(job=|maestro|plan|deep)/.test(location.hash)) closeMaestro(false, true); });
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
      log.insertAdjacentHTML('beforeend', `<li class="m-msg ai typing" role="status"><span class="m-ava" aria-hidden="true">${ART('maestro')}</span><div class="m-body"><span class="think"><span class="dots"><i></i><i></i><i></i></span><span>${t}</span></span></div></li>`);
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
  hashOpen();
  pushGeo();

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') { e.preventDefault(); dlg.open ? closeMaestro() : openMaestro(); }
  });
})();
