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

  /* ---------- Жоспар ---------- */

  // Өшірілгені «gone» белгісімен қалады, әйтпесе синхрондағанда қайта оралады
  const plan = {
    raw: () => store.get(PLAN_KEY, []).filter((t) => t && t.task),
    read() { return this.raw().filter((t) => !t.gone); },
    write(list) {
      const week = Date.now() - 7 * 864e5;
      store.set(PLAN_KEY, list.filter((t) => !t.gone || t.at > week).slice(-80));
      renderPlan();
    },
    save(list) { this.write(list); document.dispatchEvent(new CustomEvent('groowin:change')); },
  };
  window.groowinPlan = plan;

  function addTask(task, due) {
    task = String(task || '').trim().slice(0, 140);
    if (!task) return null;
    const list = plan.raw();
    const item = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), task, due: /^\d{4}-\d{2}-\d{2}$/.test(due || '') ? due : '', done: false, at: Date.now() };
    list.push(item);
    plan.save(list);
    return item;
  }
  function toggleTask(id, done) {
    const list = plan.raw();
    const t = list.find((x) => x.id === id);
    if (!t) return null;
    t.done = done ?? !t.done;
    t.at = Date.now();
    plan.save(list);
    return t;
  }
  function removeTask(id) {
    plan.save(plan.raw().map((x) => (x.id === id ? { ...x, gone: true, at: Date.now() } : x)));
  }

  const fmtDue = (d) => {
    if (!d) return '';
    const t = new Date(d + 'T00:00');
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const diff = Math.round((t - today) / 864e5);
    if (diff === 0) return 'бүгін';
    if (diff === 1) return 'ертең';
    if (diff < 0) return 'мерзімі өтті';
    return t.toLocaleDateString('kk-KZ', { day: 'numeric', month: 'short' });
  };

  function renderPlan() {
    const list = plan.read();
    const open = list.filter((t) => !t.done).length;
    $('m-plan-count').textContent = open || '';
    $('m-plan-count').hidden = !open;
    const ul = $('m-plan-list');
    if (!ul) return;
    ul.innerHTML = list.length
      ? list.map((t) => `<li class="plan-item${t.done ? ' done' : ''}">
          <label><input type="checkbox" data-id="${esc(t.id)}"${t.done ? ' checked' : ''}><span>${esc(t.task)}</span></label>
          ${t.due ? `<time class="${fmtDue(t.due) === 'мерзімі өтті' && !t.done ? 'late' : ''}">${esc(fmtDue(t.due))}</time>` : ''}
          <button type="button" class="plan-del" data-del="${esc(t.id)}" aria-label="Өшіру">×</button>
        </li>`).join('')
      : '<li class="plan-empty">Жоспар бос. Төменге жаз немесе Маэстродан сұра: «аптаға жоспар құр».</li>';
  }

  $('m-plan-list').addEventListener('change', (e) => { if (e.target.dataset.id) toggleTask(e.target.dataset.id, e.target.checked); });
  $('m-plan-list').addEventListener('click', (e) => { const b = e.target.closest('[data-del]'); if (b) removeTask(b.dataset.del); });
  $('m-plan-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (addTask($('m-plan-input').value, $('m-plan-due').value)) { $('m-plan-input').value = ''; $('m-plan-due').value = ''; }
  });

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

    const list = plan.read();
    lines.push('\nЖОСПАР:' + (list.length ? '' : ' бос'));
    list.forEach((t, i) => lines.push(`${i + 1}. [${t.done ? 'x' : ' '}] ${t.task}${t.due ? ' (мерзімі ' + t.due + ')' : ''}`));
    return lines.join('\n');
  }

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
    const notes = (m.notes || []).map((n) => `<li>${esc(n)}</li>`).join('');
    return `<li class="m-msg ai${m.error ? ' err' : ''}">
      <span class="m-ava" aria-hidden="true">${ART('maestro')}</span>
      <div class="m-body">${md(m.content)}${notes ? `<ul class="m-notes">${notes}</ul>` : ''}${acts ? `<div class="m-acts">${acts}</div>` : ''}</div>
    </li>`;
  }

  const STARTERS = [
    'Бүгін сабақта не көрсетейін?',
    'Ом заңы бойынша зертхана тап',
    'Осы аптаға жоспар құр',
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
      log.innerHTML = chat.map(bubble).join('') + (busy ? '<li class="m-msg ai typing"><span class="m-ava" aria-hidden="true">' + ART('maestro') + '</span><div class="m-body"><span class="dots"><i></i><i></i><i></i></span></div></li>' : '');
    }
    $('m-clear').hidden = !chat.length;
    log.scrollTop = log.scrollHeight;
  }

  function saveChat() { store.set(CHAT_KEY, chat.slice(-CHAT_MAX)); }

  // Қауіпсіз әрекеттер бірден орындалады, ашу әрекеттері батырма болып қалады
  function applyActions(actions) {
    const notes = [];
    (actions || []).forEach((a) => {
      if (!a || typeof a !== 'object') return;
      if (a.do === 'plan_add') {
        const t = addTask(a.task, a.due);
        if (t) notes.push('Жоспарға қосылды: ' + t.task + (t.due ? ' (' + fmtDue(t.due) + ')' : ''));
      } else if (a.do === 'plan_done') {
        const list = plan.read();
        const t = list[Number(a.n) - 1];
        if (t && !t.done) { toggleTask(t.id, true); notes.push('Орындалды: ' + t.task); }
      } else if (a.do === 'theme' && /^(white|milk|black)$/.test(a.value) && window.groowinTheme) {
        window.groowinTheme.set(a.value);
        notes.push('Тақырып ауысты');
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
    let msg;
    try {
      if (!navigator.onLine) throw new Error('offline');
      const r = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + device() },
        body: JSON.stringify({ messages: chat.slice(-12).map((m) => ({ role: m.role, content: m.content })), context: context() }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.reply) throw new Error(d.error || 'Маэстро қазір жауап бере алмады. Сәлден соң қайта көр.');
      msg = { role: 'assistant', content: d.reply, actions: d.actions || [] };
      msg.notes = applyActions(msg.actions);
    } catch (e) {
      msg = { role: 'assistant', error: true, content: e.message === 'offline' || e instanceof TypeError ? 'Желі жоқ сияқты. Интернет қосылғанда қайта жаз.' : e.message };
    }
    busy = false;
    chat.push(msg);
    saveChat();
    renderChat();
  }

  log.addEventListener('click', (e) => {
    const s = e.target.closest('[data-say]');
    if (s) { say(s.dataset.say); return; }
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const a = JSON.parse(b.dataset.act);
    const go = window.groowinGo;
    if (a.do === 'open') {
      const p = byId(a.id);
      dlg.close();
      if (p.action) location.hash = p.action; else go.open(go.projectItem(p));
      return;
    }
    const it = knownUrls().get(a.url);
    if (!it) return;
    const item = { url: it.url, title: it.title, project: it.project, hint: it.hint || '' };
    if (a.do === 'lesson') { go.remember(item); location.href = go.lessonUrl(item); } else { dlg.close(); go.open(item); }
  });

  const input = $('m-input');
  $('m-form').addEventListener('submit', (e) => { e.preventDefault(); const v = input.value; input.value = ''; grow(); say(v); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('m-form').requestSubmit(); }
  });
  function grow() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 160) + 'px'; }
  input.addEventListener('input', grow);
  $('m-clear').addEventListener('click', () => { chat = []; saveChat(); renderChat(); input.focus(); });

  /* ---------- Терезе ---------- */

  function tab(name) {
    dlg.dataset.tab = name;
    dlg.querySelectorAll('[role="tab"]').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === name)));
    $('m-chat').hidden = name !== 'chat';
    $('m-plan').hidden = name !== 'plan';
    (name === 'chat' ? input : $('m-plan-input')).focus({ preventScroll: true });
  }
  dlg.querySelectorAll('[role="tab"]').forEach((t) => t.addEventListener('click', () => tab(t.dataset.tab)));

  function openMaestro(t) {
    $('m-know').textContent = `${projects.filter((p) => p.url).length} жоба · ${pages.length} бет · жаңалықтар · жоспар`;
    renderChat();
    renderPlan();
    if (!dlg.open) dlg.showModal();
    tab(t || dlg.dataset.tab || 'chat');
  }
  window.groowinMaestro = { open: openMaestro, say: (t) => { openMaestro('chat'); say(t); } };

  $('maestro-open').addEventListener('click', () => openMaestro());
  $('m-close').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

  function hashOpen() {
    if (location.hash !== '#maestro' && location.hash !== '#plan') return;
    const t = location.hash === '#plan' ? 'plan' : 'chat';
    history.replaceState(null, '', location.pathname + location.search);
    openMaestro(t);
  }
  window.addEventListener('hashchange', hashOpen);
  hashOpen();

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') { e.preventDefault(); dlg.open ? dlg.close() : openMaestro(); }
  });

  renderPlan();
})();
