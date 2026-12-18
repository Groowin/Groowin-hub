/*
  Маэстро: Groowin ішіндегі ЖИ-агент.
  - Бәрін біледі: жобалар, зертханалар (search-index.js), жаңалықтар, соңғы ашқандар, жоспар.
  - Әрекет жасайды: жобаны/бетті ашады, сабақ режимін ұсынады, жоспарға қосады, тақырыпты ауыстырады.
  - Модель серверде (Supabase Edge Function «maestro»), кілттер клиентте жоқ.
    Жаңа модель (мысалы Newmatron) сервердегі MAESTRO_URL / MAESTRO_KEY / MAESTRO_MODEL арқылы қосылады.
*/
(function () {
  const ENDPOINT = 'https://okgphzubuldtdzsfqkap.supabase.co/functions/v1/maestro';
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
    read: () => store.get('groowin-conn', {}),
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

  function context() {
    const now = new Date();
    const lines = [];
    const wd = now.getDay();
    lines.push(`Бүгін: ${now.toLocaleDateString('kk-KZ', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })} (${iso(now)}), сағат ${now.toTimeString().slice(0, 5)}, тәулік бөлігі: ${daypart(now)}. ${wd === 0 || wd === 6 ? 'Демалыс күні.' : 'Оқу күні.'}`);
    const tom = new Date(now.getTime() + 864e5);
    lines.push(`Ертең: ${iso(tom)} (${tom.toLocaleDateString('kk-KZ', { weekday: 'long' })}).`);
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

    lines.push('\nҚОСЫЛЫМДАР: ' + (conn.on('unem') ? 'Үнем қосулы.' : 'Үнем өшірулі (қолданушы ақша туралы сұраса, сәлемдесу экранындағы «Үнем» батырмасымен қосуға болатынын айт).'));
    if (conn.on('unem')) lines.push('ҮНЕМ (қолданушының шығындары, тек қорытынды):\n' + unemSummary());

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
      lines.push(`* ${p.id} | ${p.title}`);
      plan.tasksOf(p.id).forEach((t) => {
        taskIndex.push(t.id);
        n++;
        lines.push(`  ${n}. [${t.done ? 'x' : ' '}] ${t.task}${t.due ? ' (мерзімі ' + t.due + ')' : ''}`);
      });
    });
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
      const r = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + device() }, body: '{"peek":true}' });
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

  function md(s) {
    s = plainMath(String(s || ''));
    const out = [];
    let list = false;
    esc(s).split('\n').forEach((line) => {
      // Сілтемелер мәтінде көрсетілмейді: беттер батырма болып шығады
      const l = line.replace(/\[([^\]]+)\]\([^)]*\)/g, '<b>$1</b>').replace(/https?:\/\/\S+/g, '').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
      const li = l.match(/^\s*(?:[-•*]|\d+[.)])\s+(.*)/);
      if (li) { if (!list) { out.push('<ul>'); list = true; } out.push(`<li>${li[1]}</li>`); return; }
      if (list) { out.push('</ul>'); list = false; }
      if (l.trim()) out.push(`<p>${l}</p>`);
    });
    if (list) out.push('</ul>');
    return out.join('');
  }

  const ART = (id) => { const p = byId(id); return p ? window.groowinArt(p.icon, p.title, p.color) : ''; };

  function actionButton(a, known) {
    if (a.do === 'open') {
      const p = byId(a.id);
      if (!p || !(p.url || p.action) || p.id === 'maestro') return '';
      return `<button type="button" class="m-act" data-act='${esc(JSON.stringify({ do: 'open', id: p.id }))}'><span class="m-act-art">${ART(p.id)}</span><span>${esc(p.title)}<small>Ашу</small></span></button>`;
    }
    if (a.do === 'page' || a.do === 'lesson') {
      const it = known.get(decode(String(a.url || '')));
      if (!it) return '';
      const lesson = a.do === 'lesson' && it.url !== (byId(it.project) || {}).url;
      return `<button type="button" class="m-act" data-act='${esc(JSON.stringify({ do: lesson ? 'lesson' : 'page', url: decode(it.url) }))}'><span class="m-act-art">${ART(it.project)}</span><span>${esc(it.title)}<small>${lesson ? 'Сабақта көрсету' : 'Ашу'}</small></span></button>`;
    }
    return '';
  }

  function bubble(m) {
    if (m.role === 'user') return `<li class="m-msg me"><div class="m-body"><p>${esc(m.content)}</p></div></li>`;
    const known = knownUrls();
    const acts = (m.actions || []).map((a) => actionButton(a, known)).filter(Boolean).join('');
    const notes = (m.notes || []).map((n) => (typeof n === 'string' ? { text: n } : n))
      .map((n) => (n.project ? `<li><button type="button" class="m-note-link" data-goplan="${esc(n.project)}">${esc(n.text)}</button></li>` : `<li>${esc(n.text)}</li>`)).join('');
    return `<li class="m-msg ai${m.error ? ' err' : ''}">
      <span class="m-ava" aria-hidden="true">${ART('maestro')}</span>
      <div class="m-body">${md(m.content)}${notes ? `<ul class="m-notes">${notes}</ul>` : ''}${acts ? `<div class="m-acts">${acts}</div>` : ''}</div>
    </li>`;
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
  const firstName = () => ((window.groowinUser && window.groowinUser()) || '').trim().split(/\s+/)[0];
  const q = (t) => `«${t.length > 40 ? t.slice(0, 39) + '…' : t}»`;

  function summary() {
    const d = today();
    const part = daypart();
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
    if (d.late.length) list.push('Кешіккен қадамдарымды қайта жоспарла');
    if (d.now.length) list.push('Бүгінгі қадамдарыма көмектес');
    if (part === 'таң' && wd > 0 && wd < 6) list.push('Бүгінгі сабаққа тез дайындалайық');
    if (part === 'кеш' || part === 'түн') list.push('Ертеңге не дайындаймын?');
    if (wd === 0 || wd === 6) list.push('Келесі аптаға жоспар құр');
    if (conn.on('unem')) list.push('Осы айда ақшам қайда кетті?');
    list.push('Маған апталық жоба құрып бер', 'Қызық бір физика дерегін айтшы', 'Ом заңы бойынша зертхана тап');
    return [...new Set(list)].slice(0, 4);
  }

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
        <div class="m-conn">
          <button type="button" class="m-conn-btn" data-conn="unem" aria-pressed="${conn.on('unem')}">${window.groowinArt('jar', 'Үнем')}<span>Үнем</span><b>${conn.on('unem') ? 'қосулы' : 'қосу'}</b></button>
          <button type="button" class="m-conn-btn" id="m-mem-chip" hidden></button>
        </div>
        <p class="m-conn-note" id="m-conn-note" hidden>Маэстро Үнем-дегі шығындарыңның тек қорытындысын көреді (сома, санат, бюджет). Жеке жазбалар, карта мен PIN жіберілмейді. Қалаған кезде өшіре аласың.</p>
        <div class="m-mem" id="m-mem" hidden></div>
      </li>`;
      renderMemory();
    } else {
      log.innerHTML = chat.map(bubble).join('') + (busy ? '<li class="m-msg ai typing"><span class="m-ava" aria-hidden="true">' + ART('maestro') + '</span><div class="m-body"><span class="think"><span class="dots"><i></i><i></i><i></i></span><span id="m-think"></span></span></div></li>' : '');
    }
    $('m-clear').hidden = !chat.length;
    log.scrollTop = log.scrollHeight;
  }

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
        (Array.isArray(a.tasks) ? a.tasks.slice(0, 15) : []).forEach((t) => {
          if (typeof t === 'string') t = { task: t };
          if (t && plan.addTask(t.task, t.due, p.id)) k++;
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
      } else if (a.do === 'remember') {
        const m = memory.add(a.fact);
        if (m) notes.push({ text: 'Есімде сақтадым: ' + m.fact });
      } else if (a.do === 'forget') {
        const m = memory.read()[Number(a.n) - 1];
        if (m) { memory.remove(m.id); notes.push({ text: 'Ұмыттым: ' + m.fact }); }
      } else if (a.do === 'theme' && /^(white|milk|black)$/.test(a.value) && window.groowinTheme) {
        window.groowinTheme.set(a.value);
        notes.push({ text: 'Тақырып ауысты' });
      }
    });
    return notes;
  }

  async function say(text) {
    text = String(text || '').trim();
    if (!text || busy) return;
    chat.push({ role: 'user', content: text.slice(0, 2000), at: Date.now() });
    busy = true;
    renderChat();
    saveChat();
    // Ұзақ ойланғанда не болып жатқанын көрсету
    const t0 = Date.now();
    const STEPS = ['Сұрағыңды түсініп жатыр…', 'Жобалар мен зертханаларды қарап жатыр…', 'Ойланып жатыр…', 'Жауапты жинақтап жатыр…'];
    const tick = setInterval(() => {
      const el = $('m-think');
      if (!el) return;
      const s = Math.round((Date.now() - t0) / 1000);
      el.textContent = s < 2 ? '' : `${STEPS[Math.min(STEPS.length - 1, Math.floor(s / 6))]} ${s} с`;
    }, 1000);
    let msg;
    try {
      if (!navigator.onLine) throw new Error('offline');
      const r = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + device() },
        body: JSON.stringify({ messages: chat.filter((m) => !m.local && !m.error).slice(-12).map((m) => ({ role: m.role, content: m.content })), context: context() }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.status === 429 && d.quota) showQuota(d.quota);
      if (!r.ok || !d.reply) throw new Error(d.error || 'Маэстро қазір жауап бере алмады. Сәлден соң қайта көр.');
      if (d.quota) showQuota(d.quota);
      msg = { role: 'assistant', content: d.reply, actions: d.actions || [], at: Date.now() };
      msg.notes = applyActions(msg.actions);
    } catch (e) {
      msg = { role: 'assistant', error: true, content: e.message === 'offline' || e instanceof TypeError ? 'Желі жоқ сияқты. Интернет қосылғанда қайта жаз.' : e.message };
    }
    clearInterval(tick);
    busy = false;
    chat.push(msg);
    saveChat();
    renderChat();
  }

  log.addEventListener('click', (e) => {
    const s = e.target.closest('[data-say]');
    if (s) { say(s.dataset.say); return; }
    const gp = e.target.closest('[data-goplan]');
    if (gp) { tab('plan'); if (gp.dataset.goplan) { const c = document.querySelector(`#m-plan [data-p="${CSS.escape(gp.dataset.goplan)}"]`); if (c) c.click(); } return; }
    const fg = e.target.closest('[data-forget]');
    if (fg) { memory.remove(fg.dataset.forget); return; }
    const cb = e.target.closest('[data-conn]');
    if (cb) {
      conn.toggle(cb.dataset.conn);
      const on = conn.on(cb.dataset.conn);
      cb.setAttribute('aria-pressed', on);
      cb.querySelector('b').textContent = on ? 'қосулы' : 'қосу';
      $('m-conn-note').hidden = !on;
      if (on && !(unemData() || { tx: [] }).tx.length) $('m-conn-note').textContent = 'Қосылды. Бұл құрылғыда Үнем-де әзірге жазба жоқ: Үнем-ді осы браузерде (немесе Groowin қосымшасының ішінде) ашып, шығын қос.';
      return;
    }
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
    const it = knownUrls().get(a.url);
    if (!it) return;
    const item = { url: it.url, title: it.title, project: it.project, hint: it.hint || '' };
    if (a.do === 'lesson') { go.remember(item); location.href = go.lessonUrl(item); } else { closeMaestro(true); go.open(item); }
  });

  const input = $('m-input');
  $('m-form').addEventListener('submit', (e) => { e.preventDefault(); const v = input.value; input.value = ''; grow(); say(v); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('m-form').requestSubmit(); }
  });
  function grow() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 160) + 'px'; }
  input.addEventListener('input', grow);
  $('m-clear').addEventListener('click', () => { chat = []; saveChat(); renderChat(); input.focus(); });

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
  addEventListener('popstate', () => { if (dlg.open) closeMaestro(false, true); });
  window.groowinMaestro = { open: openMaestro, close: closeMaestro, say: (t) => { openMaestro('chat'); say(t); } };

  fab.addEventListener('click', () => openMaestro());
  $('m-close').addEventListener('click', () => closeMaestro());
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); closeMaestro(); });
  dlg.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); closeMaestro(); } });
  dlg.addEventListener('close', () => document.documentElement.classList.remove('m-open'));

  function hashOpen() {
    if (location.hash !== '#maestro' && location.hash !== '#plan') return;
    const t = location.hash === '#plan' ? 'plan' : 'chat';
    history.replaceState(null, '', location.pathname + location.search);
    openMaestro(t);
  }
  window.addEventListener('hashchange', hashOpen);
  hashOpen();

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') { e.preventDefault(); dlg.open ? closeMaestro() : openMaestro(); }
  });
})();
