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

  /* ---------- Контекст: Маэстро не біледі ---------- */

  const decode = (u) => { try { return decodeURI(u); } catch (e) { return u; } };
  // Модель тек осы тізімдегі мекенжайларды аша алады
  function knownUrls() {
    const m = new Map();
    projects.forEach((p) => { if (p.url) m.set(p.url, { url: p.url, title: p.title, project: p.id, hint: p.desc }); });
    pages.forEach((x) => m.set(decode(x.url), x));
    return m;
  }

  function context() {
    const now = new Date();
    const lines = [];
    lines.push(`Бүгін: ${now.toLocaleDateString('kk-KZ', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })} (${now.toISOString().slice(0, 10)}), уақыт ${now.toTimeString().slice(0, 5)}.`);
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
    if (q) { quota = q; store.set('groowin-maestro-quota', q); }
    const box = $('m-quota');
    if (!quota || !quota.limit) { box.hidden = true; return; }
    // Жаңару уақыты өтіп кетсе, лимит толы деп көрсетеміз
    const fresh = quota.reset && Date.parse(quota.reset) <= Date.now();
    const used = fresh ? 0 : Math.min(quota.used, quota.limit);
    const left = quota.limit - used;
    const pct = Math.round((left / quota.limit) * 100);
    box.hidden = false;
    box.dataset.level = pct <= 10 ? 'low' : pct <= 30 ? 'mid' : 'ok';
    $('mq-ring').style.strokeDashoffset = String(100 - pct);
    $('mq-pct').textContent = pct + '%';
    $('mq-left').textContent = `${left} / ${quota.limit} сұрау`;
    const r = quota.reset ? new Date(quota.reset) : null;
    if (r) {
      const mins = Math.max(0, Math.round((r - Date.now()) / 60000));
      const h = Math.floor(mins / 60), m = mins % 60;
      $('mq-reset').textContent = `${r.toLocaleTimeString('kk-KZ', { hour: '2-digit', minute: '2-digit' })}-де жаңарады · ${h ? h + ' сағ ' : ''}${m} мин`;
    }
    box.title = `Бүгін ${used} сұрау жұмсалды, ${left} қалды`;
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

  function md(s) {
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

  function renderChat() {
    if (!chat.length) {
      log.innerHTML = `<li class="m-hello">
        <span class="m-hello-art" aria-hidden="true">${ART('maestro')}</span>
        <p class="m-hello-title">Сәлем! Мен Маэстро.</p>
        <p class="m-hello-text">Groowin-дегі барлық жоба мен зертхананы білемін. Керегін табамын, сабаққа дайындаймын, жоспар құрып беремін.</p>
        <div class="m-starters">${STARTERS.map((s) => `<button type="button" class="chip" data-say="${esc(s)}">${esc(s)}</button>`).join('')}</div>
      </li>`;
    } else {
      log.innerHTML = chat.map(bubble).join('') + (busy ? '<li class="m-msg ai typing"><span class="m-ava" aria-hidden="true">' + ART('maestro') + '</span><div class="m-body"><span class="think"><span class="dots"><i></i><i></i><i></i></span><span id="m-think"></span></span></div></li>' : '');
    }
    $('m-clear').hidden = !chat.length;
    log.scrollTop = log.scrollHeight;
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
    chat.push({ role: 'user', content: text.slice(0, 2000) });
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
        body: JSON.stringify({ messages: chat.slice(-12).map((m) => ({ role: m.role, content: m.content })), context: context() }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.status === 429 && d.limit && quota) showQuota({ ...quota, used: quota.limit });
      if (!r.ok || !d.reply) throw new Error(d.error || 'Маэстро қазір жауап бере алмады. Сәлден соң қайта көр.');
      if (d.quota) showQuota(d.quota);
      msg = { role: 'assistant', content: d.reply, actions: d.actions || [] };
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
    if (gp) { tab('plan'); const c = document.querySelector(`#m-plan [data-p="${CSS.escape(gp.dataset.goplan)}"]`); if (c) c.click(); return; }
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

  function origin() {
    const r = fab.getBoundingClientRect();
    dlg.style.setProperty('--ox', `${r.left + r.width / 2}px`);
    dlg.style.setProperty('--oy', `${r.top + r.height / 2}px`);
  }

  function openMaestro(t) {
    $('m-know').textContent = `${projects.filter((p) => p.url).length} жоба · ${pages.length} бет · жаңалықтар · жоспар`;
    renderChat();
    peekQuota();
    if (!dlg.open) {
      origin();
      dlg.classList.remove('closing');
      dlg.showModal();
      document.documentElement.classList.add('m-open');
    }
    tab(t || dlg.dataset.tab || 'chat');
  }

  function closeMaestro(now) {
    if (!dlg.open || dlg.classList.contains('closing')) return;
    const done = () => { dlg.classList.remove('closing'); dlg.close(); document.documentElement.classList.remove('m-open'); };
    if (now === true || still()) { done(); return; }
    origin();
    dlg.classList.add('closing');
    dlg.addEventListener('animationend', done, { once: true });
    setTimeout(() => { if (dlg.classList.contains('closing')) done(); }, 600);
  }
  window.groowinMaestro = { open: openMaestro, close: closeMaestro, say: (t) => { openMaestro('chat'); say(t); } };

  fab.addEventListener('click', () => openMaestro());
  $('m-close').addEventListener('click', () => closeMaestro());
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); closeMaestro(); });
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
