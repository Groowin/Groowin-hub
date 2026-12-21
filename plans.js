/*
  «Жобаларым»: қолданушының өз жобалары мен жоспарлары.
  Әр жобаның түсі мен қолмен салынған иконкасы бар. Екі көрініс: карточкалар және карта (сызба).
  Деректер: groowin-myprojects, groowin-plan (localStorage), аккаунт арқылы синхрондалады.
  Өшірілгені «gone» белгісімен біраз уақыт қалады, әйтпесе синхрондағанда қайта оралады.
*/
(function () {
  const PLAN_KEY = 'groowin-plan';
  const PROJ_KEY = 'groowin-myprojects';
  const VIEW_KEY = 'groowin-plan-view';
  const INBOX = 'inbox';
  const COLORS = ['lilac', 'blue', 'green', 'ochre', 'coral', 'teal', 'pink'];
  const ICONS = ['star', 'book', 'flask', 'bulb', 'rocket', 'target', 'flag', 'heart', 'music', 'atom', 'board', 'speech', 'calc', 'globe', 'leaf', 'dna', 'palette', 'ball', 'pencil', 'clock', 'coin', 'code', 'camera', 'trophy', 'magnet', 'heartbeat'];

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const keep = (list) => { const week = Date.now() - 7 * 864e5; return list.filter((t) => !t.gone || t.at > week); };
  const art = (p) => window.groowinArt(p.icon, p.title, p.color);
  const tint = (c) => `--wash: var(--wash-${c}); --accent: var(--accent-${c})`;
  const changed = () => document.dispatchEvent(new CustomEvent('groowin:change'));

  /* ---------- Деректер ---------- */

  const api = {
    raw: () => store.get(PLAN_KEY, []).filter((t) => t && t.task),
    read() { return this.raw().filter((t) => !t.gone); },
    write(list) { store.set(PLAN_KEY, keep(list).slice(-200)); render(); },
    rawProjects: () => store.get(PROJ_KEY, []).filter((p) => p && p.title),
    writeProjects(list) { store.set(PROJ_KEY, keep(list).slice(-60)); render(); },

    projects() {
      const list = this.rawProjects().filter((p) => !p.gone);
      const ids = new Set(list.map((p) => p.id));
      // Жобасы жоқ тапсырмалар «Жалпы» деген жобада тұрады
      if (this.read().some((t) => !t.proj || !ids.has(t.proj))) list.unshift({ id: INBOX, title: 'Жалпы', color: 'lilac', icon: 'star', virtual: true });
      return list;
    },
    tasksOf(pid) {
      const ids = new Set(this.rawProjects().filter((p) => !p.gone).map((p) => p.id));
      return this.read().filter((t) => (pid === INBOX ? !t.proj || !ids.has(t.proj) : t.proj === pid));
    },
    find(ref) {
      if (!ref) return null;
      const r = String(ref).trim().toLowerCase();
      return this.projects().find((p) => p.id === ref || p.title.toLowerCase() === r) || null;
    },

    addProject({ title, color, icon }) {
      title = String(title || '').trim().slice(0, 60);
      if (!title) return null;
      const p = { id: uid(), title, color: COLORS.includes(color) ? color : COLORS[this.rawProjects().length % COLORS.length], icon: ICONS.includes(icon) ? icon : 'star', at: Date.now() };
      store.set(PROJ_KEY, keep([...this.rawProjects(), p]));
      changed(); render();
      return p;
    },
    removeProject(id) {
      const now = Date.now();
      store.set(PROJ_KEY, keep(this.rawProjects().map((p) => (p.id === id ? { ...p, gone: true, at: now } : p))));
      store.set(PLAN_KEY, keep(this.raw().map((t) => (t.proj === id ? { ...t, gone: true, at: now } : t))));
      changed(); render();
    },
    updateProject(id, ch) {
      const list = this.rawProjects();
      const p = list.find((x) => x.id === id && !x.gone);
      if (!p) return null;
      if (ch.title && String(ch.title).trim()) p.title = String(ch.title).trim().slice(0, 60);
      if (COLORS.includes(ch.color)) p.color = ch.color;
      if (ICONS.includes(ch.icon)) p.icon = ch.icon;
      p.at = Date.now();
      store.set(PROJ_KEY, keep(list));
      changed(); render();
      return p;
    },
    updateTask(id, ch) {
      const list = this.raw();
      const t = list.find((x) => x.id === id && !x.gone);
      if (!t) return null;
      if (ch.task && String(ch.task).trim()) t.task = String(ch.task).trim().slice(0, 140);
      if (ch.due === null) t.due = '';
      else if (/^\d{4}-\d{2}-\d{2}$/.test(ch.due || '')) t.due = ch.due;
      if (ch.proj !== undefined) t.proj = ch.proj && ch.proj !== INBOX ? ch.proj : '';
      if (typeof ch.done === 'boolean' && ch.done !== t.done) { t.done = ch.done; t.doneAt = t.done ? Date.now() : 0; }
      t.at = Date.now();
      store.set(PLAN_KEY, list);
      changed(); render();
      return t;
    },
    addTask(task, due, proj) {
      task = String(task || '').trim().slice(0, 140);
      if (!task) return null;
      const t = { id: uid(), task, due: /^\d{4}-\d{2}-\d{2}$/.test(due || '') ? due : '', done: false, proj: proj && proj !== INBOX ? proj : '', at: Date.now() };
      store.set(PLAN_KEY, keep([...this.raw(), t]).slice(-200));
      changed(); render();
      return t;
    },
    toggle(id, done) {
      const list = this.raw();
      const t = list.find((x) => x.id === id);
      if (!t) return null;
      t.done = done ?? !t.done;
      t.at = Date.now();
      t.doneAt = t.done ? t.at : 0; // апталық есеп үшін
      store.set(PLAN_KEY, list);
      changed(); render();
      return t;
    },
    removeTask(id) {
      store.set(PLAN_KEY, keep(this.raw().map((x) => (x.id === id ? { ...x, gone: true, at: Date.now() } : x))));
      changed(); render();
    },
    openCount() { return this.read().filter((t) => !t.done).length; },
    colors: COLORS,
    icons: ICONS,
  };
  window.groowinPlan = api;

  const MONTHS = ['қаң', 'ақп', 'нау', 'сәу', 'мам', 'мау', 'шіл', 'там', 'қыр', 'қаз', 'қар', 'жел'];
  const fmtDue = (d) => {
    if (!d) return '';
    const t = new Date(d + 'T00:00');
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const diff = Math.round((t - today) / 864e5);
    if (diff === 0) return 'бүгін';
    if (diff === 1) return 'ертең';
    if (diff < 0) return 'кешікті';
    return t.getDate() + ' ' + MONTHS[t.getMonth()];
  };
  api.fmtDue = fmtDue;

  /* ---------- Көрініс ---------- */

  const pane = $('m-plan');
  if (!pane) return;
  pane.innerHTML = `
    <div class="pl-top">
      <div class="seg" role="group" aria-label="Көрініс">
        <button type="button" data-view="cards">Карточкалар</button>
        <button type="button" data-view="map">Карта</button>
      </div>
      <button type="button" class="btn btn-ink pl-new" data-new>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Жоба
      </button>
    </div>
    <div class="pl-stage">
      <ul class="pl-cards" id="pl-cards"></ul>
      <div class="pl-map" id="pl-map" hidden></div>
      <section class="pl-detail" id="pl-detail" hidden></section>
    </div>
    <form class="pl-sheet" id="pl-sheet" hidden>
      <div class="pl-sheet-box">
        <div class="pl-preview" id="pl-preview"></div>
        <input id="pl-title" type="text" maxlength="60" placeholder="Жоба атауы" aria-label="Жоба атауы" required>
        <div class="pl-swatches" role="radiogroup" aria-label="Түсі">
          ${COLORS.map((c) => `<button type="button" class="sw" data-color="${c}" style="${tint(c)}" aria-label="${c}"></button>`).join('')}
        </div>
        <div class="pl-icons" role="radiogroup" aria-label="Иконка" id="pl-icons"></div>
        <div class="pl-sheet-acts">
          <button type="button" class="btn" data-cancel>Болдырмау</button>
          <button type="submit" class="btn btn-ink">Құру</button>
        </div>
      </div>
    </form>`;

  let view = store.get(VIEW_KEY, 'cards');
  let open = null; // ашық тұрған жоба id
  const draft = { color: 'lilac', icon: 'star' };

  function progress(tasks) {
    const done = tasks.filter((t) => t.done).length;
    return { done, all: tasks.length, pct: tasks.length ? Math.round((done / tasks.length) * 100) : 0 };
  }

  function renderCards() {
    const list = api.projects();
    const ul = $('pl-cards');
    if (!list.length) {
      ul.innerHTML = `<li class="pl-empty">
        <span class="pl-empty-art">${window.groowinArt('rocket', '', 'lilac')}</span>
        <p class="pl-empty-title">Алғашқы жобаңды құр</p>
        <p class="pl-empty-text">Сабақ, олимпиада, кітап, кез келген мақсат. Түсін, иконкасын таңда да, қадамдарға бөл.</p>
        <div class="pl-empty-acts">
          <button type="button" class="btn btn-ink" data-new>Жоба құру</button>
          <button type="button" class="btn" data-ask="Маған бір апталық жоба құрып бер: 8-сыныпқа Ньютон заңдары тақырыбын өту">Маэстро құрсын</button>
        </div>
      </li>`;
      return;
    }
    ul.innerHTML = list.map((p, i) => {
      const tasks = api.tasksOf(p.id);
      const pr = progress(tasks);
      const next = tasks.filter((t) => !t.done).sort((a, b) => (a.due || '9') < (b.due || '9') ? -1 : 1)[0];
      return `<li style="--i:${i}"><button type="button" class="pl-card" data-p="${esc(p.id)}" style="${tint(p.color)}">
        <span class="pl-art">${art(p)}</span>
        <span class="pl-name">${esc(p.title)}</span>
        <span class="pl-meta">${pr.all ? `${pr.done}/${pr.all}` : 'Қадам жоқ'}${pr.all && pr.done === pr.all ? ' · бітті' : ''}</span>
        <span class="pl-progress"><i style="width:${pr.pct}%"></i></span>
        ${next ? `<span class="pl-next"><span>${esc(next.task)}</span>${next.due ? ` <time class="${fmtDue(next.due) === 'кешікті' ? 'late' : ''}">${esc(fmtDue(next.due))}</time>` : ''}</span>` : ''}
      </button></li>`;
    }).join('');
  }

  function renderDetail() {
    const box = $('pl-detail');
    const p = api.projects().find((x) => x.id === open);
    if (!p) { open = null; box.hidden = true; return; }
    const tasks = api.tasksOf(p.id).sort((a, b) => (a.done - b.done) || ((a.due || '9') < (b.due || '9') ? -1 : 1));
    const pr = progress(tasks);
    const C = 2 * Math.PI * 22;
    box.style.cssText = tint(p.color);
    box.innerHTML = `
      <div class="pd-head">
        <button type="button" class="icon-btn" data-back aria-label="Артқа"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
        <span class="pd-art">${art(p)}</span>
        <div class="pd-name"><h3>${esc(p.title)}</h3><p>${pr.all ? `${pr.done} / ${pr.all} қадам` : 'Қадам қос'}</p></div>
        <svg class="pd-ring" viewBox="0 0 52 52" aria-label="${pr.pct}%"><circle cx="26" cy="26" r="22"/><circle class="v" cx="26" cy="26" r="22" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pr.pct / 100)}"/><text x="26" y="30">${pr.pct}</text></svg>
        ${p.virtual ? '' : `<button type="button" class="icon-btn pd-del" data-delp="${esc(p.id)}" aria-label="Жобаны өшіру" title="Жобаны өшіру"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg></button>`}
      </div>
      <ul class="pd-tasks">${tasks.map((t, i) => `<li class="pd-task${t.done ? ' done' : ''}" style="--i:${i}">
          <label><input type="checkbox" data-t="${esc(t.id)}"${t.done ? ' checked' : ''}><span class="box" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7"/></svg></span><span class="txt">${esc(t.task)}</span></label>
          ${t.due ? `<time class="${fmtDue(t.due) === 'кешікті' && !t.done ? 'late' : ''}">${esc(fmtDue(t.due))}</time>` : ''}
          <button type="button" class="pd-x" data-delt="${esc(t.id)}" aria-label="Өшіру">×</button>
        </li>`).join('') || '<li class="pd-none">Әзірге қадам жоқ. Төменге жаз.</li>'}</ul>
      <form class="m-form pd-form" data-add="${esc(p.id)}">
        <input name="task" type="text" placeholder="Жаңа қадам…" aria-label="Жаңа қадам" maxlength="140" autocomplete="off">
        <input name="due" type="date" aria-label="Мерзімі">
        <button class="m-send" type="submit" aria-label="Қосу"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
      </form>`;
    box.hidden = false;
  }

  /* Карта: ортада «Мен», айналасында жобалар, жобадан қадамдар тарайды */
  /* Телефонда: тігінен ағаш. Жоғарыда «Мен», төмен қарай жобалар, әрқайсысынан қадамдар тарайды */
  function renderTree(host, list, me) {
    const W = Math.max(host.clientWidth, 300);
    const X = 34, TX = 96; // діңгек және қадам нүктесі
    const fit = (str) => { const n = Math.floor((W - TX - 22) / 8.3); return str.length > n ? str.slice(0, n - 1) + '…' : str; };
    let y = 40, lines = '', nodes = '', k = 0;
    nodes += `<g class="mp-me"><circle cx="${X}" cy="${y}" r="26"/><text x="${X}" y="${y + 6}" text-anchor="middle" style="font-size:15px">${esc(me.charAt(0).toUpperCase())}</text></g>
      <text class="mp-me-name" x="${X + 40}" y="${y + 6}">${esc(fit(me))}</text>`;
    let prev = y + 26;
    list.forEach((p, i) => {
      const py = y + 92;
      const tasks = api.tasksOf(p.id).sort((a, b) => (a.done - b.done) || ((a.due || '9') < (b.due || '9') ? -1 : 1));
      const pr = progress(tasks);
      lines += `<path class="mp-link" style="${tint(p.color)}; --d:${i * 0.1}s" d="M${X} ${prev}L${X} ${py - 30}" pathLength="1"/>`;
      nodes += `<g class="mp-proj" style="${tint(p.color)}; --d:${0.1 + i * 0.1}s" data-p="${esc(p.id)}" tabindex="0" role="button" aria-label="${esc(p.title)}">
        <circle cx="${X}" cy="${py}" r="30"/>
        ${art(p).replace('<svg class="art"', `<svg class="art" x="${X - 20}" y="${py - 22}" width="40" height="40"`)}
        <text x="${X + 44}" y="${py - 2}" style="font-size:17px">${esc(fit(p.title))}</text>
        <text class="mp-pct" x="${X + 44}" y="${py + 18}">${pr.all ? `${pr.done}/${pr.all} қадам` : 'қадам жоқ'}</text>
      </g>`;
      let ty = py + 34;
      tasks.slice(0, 8).forEach((t) => {
        ty += 36;
        lines += `<path class="mp-twig" style="${tint(p.color)}; --d:${0.3 + k * 0.03}s" d="M${X} ${py + 30}C${X} ${ty} ${X + 20} ${ty} ${TX - 10} ${ty}" pathLength="1"/>`;
        nodes += `<g class="mp-task${t.done ? ' done' : ''}" style="${tint(p.color)}; --d:${0.4 + k * 0.03}s" data-t="${esc(t.id)}" tabindex="0" role="checkbox" aria-checked="${t.done}">
          <rect x="${TX - 12}" y="${ty - 17}" width="${W - TX + 8}" height="34" fill="transparent" stroke="none"/>
          <circle cx="${TX}" cy="${ty}" r="9"/>
          <text x="${TX + 18}" y="${ty + 5}">${esc(fit(t.task))}</text>
        </g>`;
        k++;
      });
      if (tasks.length > 8) { ty += 30; nodes += `<text class="mp-more" x="${TX - 8}" y="${ty + 5}">+${tasks.length - 8} қадам</text>`; }
      prev = py + 30;
      y = ty + 10;
    });
    const H = y + 40;
    host.innerHTML = `<svg class="mp mp-tree" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Жобалар картасы">${lines}${nodes}</svg>`;
  }

  function renderMap() {
    const host = $('pl-map');
    const list = api.projects();
    const meName = ((window.groowinUser && window.groowinUser()) || 'Мен').trim();
    if (list.length && host.clientWidth < 640) { renderTree(host, list, meName); return; }
    const w = Math.max(host.clientWidth, 320);
    const h = Math.max(host.clientHeight, 360);
    const W = 1000;
    const H = Math.round(W * Math.min(Math.max(h / w, 0.55), 1.6));
    const cx = W / 2, cy = H / 2;
    const rx = W * 0.3, ry = H * 0.3;
    const me = meName.split(/\s+/)[0];
    const short = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
    let lines = '', nodes = '', k = 0;

    list.forEach((p, i) => {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / Math.max(list.length, 1);
      const px = cx + rx * Math.cos(a), py = cy + ry * Math.sin(a);
      const mx = (cx + px) / 2 + Math.sin(a) * 40, my = (cy + py) / 2 - Math.cos(a) * 40;
      lines += `<path class="mp-link" style="${tint(p.color)}; --d:${i * 0.08}s" d="M${cx} ${cy}Q${mx} ${my} ${px} ${py}" pathLength="1"/>`;
      const tasks = api.tasksOf(p.id).slice(0, 7);
      const spread = Math.min(1.5, 0.32 * Math.max(tasks.length - 1, 1));
      tasks.forEach((t, j) => {
        const ta = a + (tasks.length > 1 ? -spread / 2 + (spread * j) / (tasks.length - 1) : 0);
        const d = 118 + (j % 2) * 26;
        const tx = px + d * Math.cos(ta), ty = py + d * Math.sin(ta);
        const right = Math.cos(ta) >= -0.1;
        lines += `<path class="mp-twig" style="${tint(p.color)}; --d:${0.35 + k * 0.03}s" d="M${px} ${py}L${tx} ${ty}" pathLength="1"/>`;
        nodes += `<g class="mp-task${t.done ? ' done' : ''}" style="${tint(p.color)}; --d:${0.45 + k * 0.03}s" data-t="${esc(t.id)}" tabindex="0" role="checkbox" aria-checked="${t.done}">
          <circle cx="${tx}" cy="${ty}" r="9"/>
          <text x="${tx + (right ? 16 : -16)}" y="${ty + 5}" text-anchor="${right ? 'start' : 'end'}">${esc(short(t.task, 26))}</text>
        </g>`;
        k++;
      });
      const pr = progress(api.tasksOf(p.id));
      nodes += `<g class="mp-proj" style="${tint(p.color)}; --d:${0.15 + i * 0.08}s" data-p="${esc(p.id)}" tabindex="0" role="button" aria-label="${esc(p.title)}">
        <circle cx="${px}" cy="${py}" r="52"/>
        ${art(p).replace('<svg class="art"', `<svg class="art" x="${px - 34}" y="${py - 38}" width="68" height="68"`)}
        <text x="${px}" y="${py + 76}" text-anchor="middle">${esc(short(p.title, 22))}</text>
        <text class="mp-pct" x="${px}" y="${py + 98}" text-anchor="middle">${pr.all ? pr.done + '/' + pr.all : ''}</text>
      </g>`;
    });

    host.innerHTML = list.length
      ? `<svg class="mp" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Жобалар картасы">
          ${lines}
          <g class="mp-me"><circle cx="${cx}" cy="${cy}" r="58"/><text x="${cx}" y="${cy + 8}" text-anchor="middle">${esc(short(me, 10))}</text></g>
          ${nodes}
        </svg>`
      : `<p class="pl-map-empty">Жоба құрғанда, карта осында өседі.</p>`;
    // Сызба экраннан шықпасын: viewBox-ты нақты өлшеміне қарай қоямыз
    const svg = host.querySelector('svg');
    if (svg) {
      try {
        const bb = svg.getBBox();
        const pad = 30;
        svg.setAttribute('viewBox', `${bb.x - pad} ${bb.y - pad} ${bb.width + pad * 2} ${bb.height + pad * 2}`);
      } catch (e) {}
    }
  }

  // Android қосымшасында: мерзімі бар қадамдарды еске салғышқа береміз (таңғы 08:00 хабарлама)
  let remSent = '';
  function syncReminders() {
    if (!window.GroowinApp || !window.GroowinApp.setReminders) return;
    const titles = Object.fromEntries(api.projects().map((p) => [p.id, p.title]));
    const json = JSON.stringify(api.read().filter((t) => !t.done && t.due).slice(0, 100)
      .map((t) => ({ id: t.id, task: t.task, due: t.due, project: titles[t.proj] || '' })));
    if (json === remSent) return;
    remSent = json;
    try { window.GroowinApp.setReminders(json); } catch (e) {}
  }

  function render() {
    syncReminders();
    const n = api.openCount();
    document.querySelectorAll('[data-plan-count]').forEach((b) => { b.textContent = n || ''; b.hidden = !n; });
    pane.dataset.mode = view;
    pane.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
    if (pane.hidden && !pane.dataset.force) return;
    $('pl-cards').hidden = view !== 'cards' || !!open;
    $('pl-map').hidden = view !== 'map' || !!open;
    if (open) renderDetail(); else $('pl-detail').hidden = true;
    if (!open && view === 'cards') renderCards();
    if (!open && view === 'map') renderMap();
  }
  api.render = () => { pane.dataset.force = '1'; render(); delete pane.dataset.force; };

  function show(id) {
    open = id;
    render();
    const box = $('pl-detail');
    box.classList.remove('in'); void box.offsetWidth; box.classList.add('in');
    const f = box.querySelector('input[name="task"]');
    if (f && matchMedia('(pointer: fine)').matches) f.focus({ preventScroll: true });
  }

  /* ---------- Жаңа жоба ---------- */

  function renderSheet() {
    $('pl-preview').innerHTML = window.groowinArt(draft.icon, '', draft.color);
    $('pl-preview').style.cssText = tint(draft.color);
    pane.querySelectorAll('.sw').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.color === draft.color)));
    $('pl-icons').innerHTML = ICONS.map((ic) => `<button type="button" class="ic" data-icon="${ic}" aria-checked="${ic === draft.icon}" aria-label="${ic}">${window.groowinArt(ic, '', draft.color)}</button>`).join('');
  }
  function openSheet() {
    draft.color = COLORS[api.rawProjects().length % COLORS.length];
    draft.icon = ICONS[api.rawProjects().length % ICONS.length];
    $('pl-title').value = '';
    renderSheet();
    $('pl-sheet').hidden = false;
    $('pl-title').focus();
  }
  const closeSheet = () => { $('pl-sheet').hidden = true; };
  api.openNew = openSheet;

  /* ---------- Оқиғалар ---------- */

  pane.addEventListener('click', (e) => {
    const t = e.target;
    const v = t.closest('[data-view]');
    if (v) { view = v.dataset.view; store.set(VIEW_KEY, view); open = null; api.render(); return; }
    if (t.closest('[data-new]')) { openSheet(); return; }
    if (t.closest('[data-cancel]') || t === $('pl-sheet')) { closeSheet(); return; }
    const sw = t.closest('[data-color]');
    if (sw) { draft.color = sw.dataset.color; renderSheet(); return; }
    const ic = t.closest('[data-icon]');
    if (ic) { draft.icon = ic.dataset.icon; renderSheet(); return; }
    const ask = t.closest('[data-ask]');
    if (ask && window.groowinMaestro) { window.groowinMaestro.say(ask.dataset.ask); return; }
    if (t.closest('[data-back]')) { open = null; api.render(); return; }
    const delp = t.closest('[data-delp]');
    // Android WebView-та confirm() жұмыс істемейді: екі рет басу арқылы растаймыз
    if (delp) {
      if (delp.classList.contains('arm')) { open = null; api.removeProject(delp.dataset.delp); api.render(); return; }
      delp.classList.add('arm');
      delp.setAttribute('aria-label', 'Растау: жобаны өшіру');
      delp.insertAdjacentHTML('beforeend', '<span>Өшіру?</span>');
      setTimeout(() => { if (delp.isConnected) { delp.classList.remove('arm'); delp.querySelector('span')?.remove(); } }, 3500);
      return;
    }
    const delt = t.closest('[data-delt]');
    if (delt) { api.removeTask(delt.dataset.delt); api.render(); return; }
    const mt = t.closest('.mp-task');
    if (mt) { api.toggle(mt.dataset.t); api.render(); return; }
    const p = t.closest('[data-p]');
    if (p) show(p.dataset.p);
  });
  pane.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.mp-proj, .mp-task')) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent('click', { bubbles: true })); }
    if (e.key === 'Escape' && !$('pl-sheet').hidden) { e.preventDefault(); e.stopPropagation(); closeSheet(); }
  });
  pane.addEventListener('change', (e) => {
    if (!e.target.dataset.t) return;
    const li = e.target.closest('.pd-task');
    if (li) li.classList.toggle('done', e.target.checked);
    // Белгі анимациясы көрінсін, сосын қайта сызамыз
    setTimeout(() => { api.toggle(e.target.dataset.t, e.target.checked); api.render(); }, 380);
  });
  pane.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target;
    if (f.id === 'pl-sheet') {
      const p = api.addProject({ title: $('pl-title').value, color: draft.color, icon: draft.icon });
      if (p) { closeSheet(); show(p.id); }
      return;
    }
    if (f.dataset.add) {
      const pid = f.dataset.add;
      if (api.addTask(f.task.value, f.due.value, pid)) {
        open = pid; api.render();
        const nf = $('pl-detail').querySelector('input[name="task"]');
        if (nf) nf.focus({ preventScroll: true });
        const last = [...$('pl-detail').querySelectorAll('.pd-task')].find((li) => li.querySelector('.txt').textContent === f.task.value.trim());
        if (last) last.classList.add('just');
      }
    }
  });
  let rt;
  addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (view === 'map' && !pane.hidden) renderMap(); }, 150); });

  render();
})();
