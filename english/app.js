/*
  Groowin English: американдық ағылшын, ересектерге.
  Бөлімдер: Бүгін, Сөздер (тақырыптар, жаттау, қайталау, сөздік), Грамматика, Бұрыс етістіктер.
  Жаттау: Leitner қораптары (1, 2, 4, 8, 16, 32 күннен кейін қайталау). Прогресс: localStorage 'groowin-english'.
*/
(function () {
  const TOPICS = window.EN_TOPICS;
  const GRAMMAR = window.EN_GRAMMAR;
  const VERBS = window.EN_IRREGULAR;
  const KEY = 'groowin-english';
  const GAP = [0, 1, 2, 4, 8, 16, 32];
  const GOAL = 20; // күндік мақсат: жауап саны
  const NEW_PER_SESSION = 5;
  const $main = document.getElementById('main');

  /* ---------- Көмекшілер ---------- */
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const dayNum = (d = new Date()) => Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 864e5);
  const plural = (n, w) => `${n} ${w}`;

  // Барлық сөз бір тізімде: id = тақырып:сөз
  const ALL = [];
  TOPICS.forEach((t) => t.words.forEach((w, i) => ALL.push({ id: t.id + ':' + i, topic: t, en: w[0], ipa: w[1], kk: w[2], ex: w[3], exk: w[4], uk: w[5] || '' })));
  const byId = new Map(ALL.map((w) => [w.id, w]));
  const wordsOf = (tid) => ALL.filter((w) => w.topic.id === tid);

  /* ---------- Сақтау ---------- */
  function load() {
    try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.w) return s; } catch (e) {}
    return { w: {}, g: {}, days: {}, v: 0 };
  }
  let S = load();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
  let remT;
  function answered(n = 1) { const d = dayNum(); S.days[d] = (S.days[d] || 0) + n; save(); clearTimeout(remT); remT = setTimeout(() => { scheduleRemind(); toWidget(); }, 1500); }
  // Android виджеті: қатар күн саны және бүгінгі жауаптар
  function toWidget() {
    const app = window.GroowinApp;
    if (!app || !app.setWidget) return;
    const n = new Date(), day = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
    const words = Array.from({ length: 7 }, (_, i) => { const w = ALL[(dayNum() + i) % ALL.length]; return { en: w.en, kk: w.kk }; });
    try { app.setWidget('en', JSON.stringify({ streak: streak(), today: todayCount(), day, from: day, words })); } catch (e) {}
  }
  setTimeout(toWidget, 2000);
  const todayCount = () => S.days[dayNum()] || 0;
  function streak() {
    let d = dayNum(); let n = 0;
    if (!S.days[d]) d--; // бүгін әлі жаттамаса, кешеден санаймыз
    while (S.days[d]) { n++; d--; }
    return n;
  }
  const card = (id) => S.w[id];
  const isNew = (id) => !S.w[id];
  const learned = (id) => S.w[id] && S.w[id].b >= 3;
  const due = () => ALL.filter((w) => S.w[w.id] && S.w[w.id].due <= dayNum());
  function grade(id, ok) {
    const c = S.w[id] || { b: 0, due: 0 };
    c.b = ok ? Math.min(c.b + 1, GAP.length - 1) : 1;
    c.due = dayNum() + (ok ? GAP[c.b] : 0);
    c.t = Date.now();
    if (!ok) c.l = (c.l || 0) + 1; // ұмытқан саны: әлсіз сөздерді табу үшін
    S.w[id] = c;
    answered();
  }

  /* ---------- Дыбыс: Android-та қосымша TTS, браузерде Web Speech ---------- */
  let voice = null;
  function pickVoice() {
    if (!('speechSynthesis' in window)) return;
    const vs = speechSynthesis.getVoices().filter((v) => /^en[-_]US/i.test(v.lang));
    voice = vs.find((v) => /natural|google|samantha|aria|jenny/i.test(v.name)) || vs[0] || null;
  }
  if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
  function speak(text, slow) {
    text = String(text).replace(/\s*\/.*$/, '');
    try { if (window.GroowinApp && window.GroowinApp.speak) { window.GroowinApp.speak(text, 'en-US', slow ? 0.7 : 0.95); return; } } catch (e) {}
    if (!('speechSynthesis' in window)) { toast('Бұл браузерде дыбыс жоқ'); return; }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US'; u.rate = slow ? 0.7 : 0.95; if (voice) u.voice = voice;
    speechSynthesis.speak(u);
  }
  const sayBtn = (text, label = 'Тыңдау') => `<button type="button" class="say" data-say="${esc(text)}" aria-label="${esc(label)}: ${esc(text)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4Z"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"/></svg></button>`;

  let toastT;
  function toast(t) { const el = document.getElementById('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2200); }

  // Маэстро хабта тұрады: сұрақты хабқа жібереміз, ол Маэстроны ашып, бірден сұрайды
  const askMaestro = (q) => '../#maestro=' + encodeURIComponent(q);
  const maestroLink = (q, text, cls = '') => `<a class="ask ${cls}" href="${askMaestro(q)}"><span class="ask-dot" aria-hidden="true"></span>${esc(text)}</a>`;

  /* ---------- Көрініс бөліктері ---------- */
  const levelSign = (l) => `<span class="limit" aria-label="Деңгей ${esc(l)}"><small>LEVEL</small><b>${esc(l)}</b></span>`;
  function odometer(n) {
    const s = String(n).padStart(4, '0');
    return `<span class="odo" aria-label="${n}">${[...s].map((c, i) => `<span class="${i === s.length - 1 ? 'last' : ''}">${c}</span>`).join('')}</span>`;
  }
  const topicProgress = (t) => { const ws = wordsOf(t.id); return { all: ws.length, seen: ws.filter((w) => !isNew(w.id)).length, done: ws.filter((w) => learned(w.id)).length }; };
  const lanes = (p) => `<span class="lane" aria-hidden="true"><i style="width:${Math.round((p.done / p.all) * 100)}%"></i><b style="width:${Math.round(((p.seen - p.done) / p.all) * 100)}%"></b></span>`;

  /* ---------- Бүгін ---------- */
  function viewToday() {
    const d = due();
    const next = TOPICS.find((t) => wordsOf(t.id).some((w) => isNew(w.id)));
    const g = GRAMMAR.find((x) => !(S.g[x.id] && S.g[x.id].done)) || GRAMMAR[0];
    const total = ALL.filter((w) => learned(w.id)).length;
    const nTopic = next ? TOPICS.indexOf(next) + 1 : 0;
    const STAGE = 20;
    const stage = Math.floor(((next ? TOPICS.indexOf(next) : TOPICS.length - 1)) / STAGE);
    const legs = TOPICS.slice(stage * STAGE, stage * STAGE + STAGE);
    const tc = todayCount();
    const st = streak();
    $main.innerHTML = `
      <section class="today">
        <header class="hello">
          <h1>Бүгінгі маршрут</h1>
          <p>Жасыл белгідегі үш жолды жоғарыдан төмен қарай өт. Күніне 15 минут жетеді.</p>
        </header>
        ${Object.keys(S.w).length ? '' : `<ol class="welcome" aria-label="Қалай жаттаймыз">
          <li><b>Таны</b><span>Тақырыптан 5 жаңа сөз: тыңдайсың, мысал сөйлемін оқисың, дауыстап қайталайсың.</span></li>
          <li><b>Тексер</b><span>Алдымен дұрысын таңдайсың, сосын сөйлемге қоясың, соңында өзің жазасың.</span></li>
          <li><b>Қайтала</b><span>Сөз ертең, 2 күннен, 4 күннен, кейін 8 күннен соң қайта шығады. Осылай ұзақ есте қалады.</span></li>
        </ol>`}
        <div class="sign big" role="list">
          <a role="listitem" class="route" href="#/review" ${d.length ? '' : 'aria-disabled="true"'}>
            <span class="arrow up" aria-hidden="true"></span>
            <span class="what"><b>Қайталау</b><small>${d.length ? plural(d.length, 'сөздің кезегі келді') : 'Бүгінге қайталайтын сөз жоқ'}</small></span>
            <span class="miles">${d.length}<small>сөз</small></span>
          </a>
          ${next ? `<a role="listitem" class="route" href="#/learn/${next.id}">
            <span class="arrow right" aria-hidden="true"></span>
            <span class="what"><span class="tab">EXIT ${nTopic}</span><b>${esc(next.en)}</b><small>${esc(next.title)}: ${NEW_PER_SESSION} жаңа сөз</small></span>
            <span class="miles">${NEW_PER_SESSION}<small>сөз</small></span>
          </a>` : ''}
          <a role="listitem" class="route" href="#/lesson/${g.id}">
            <span class="arrow left" aria-hidden="true"></span>
            <span class="what"><b>${esc(g.title)}</b><small>Грамматика, ${esc(g.level)} деңгейі</small></span>
            <span class="miles">${g.quiz.length}<small>сұрақ</small></span>
          </a>
        </div>
        <ul class="how" aria-label="Белгілер нені білдіреді">
          <li>Қайталау: бұрын көрген сөздер ұмытылмас үшін</li>
          <li>Жаңа сөздер: тақырыптан 5 сөз, соңында қысқа тест</li>
          <li>Грамматика: бір ереже, мысалдар, 8 сұрақ</li>
        </ul>
        <div class="dash">
          ${slipCard()}
          <div class="meter">${odometer(total)}<p>сөз жатталды <small>${ALL.length} сөздің ішінен. Бір сөзді бірнеше күн арамен үш рет дұрыс тапсаң, ол жатталды деп саналады.</small></p></div>
          <div class="meter goal">
            <svg viewBox="0 0 120 64" aria-hidden="true"><path d="M10 60a50 50 0 0 1 100 0" class="g-bg"/><path d="M10 60a50 50 0 0 1 100 0" class="g-fg" style="stroke-dasharray:${Math.min(tc / GOAL, 1) * 157} 157"/></svg>
            <p>Бүгінгі мақсат: <b>${tc}</b> / ${GOAL} жауап<small>${tc >= GOAL ? 'Мақсат орындалды.' : 'Тест пен қайталаудағы әр жауап есептеледі.'}</small></p>
          </div>
          ${maestroLink(d.length ? `Ағылшынша жаттығу: менің қайталайтын сөздерімнен ${Math.min(d.length, 5)} сұрақ қой, бір-бірлеп, жауабымды тексеріп отыр.` : 'Ағылшынша жаттығу: менің үйренген сөздерімнен қысқа диалог құрып, маған сұрақ қой.', 'Маэстромен сөйлесіп жаттығу', 'meter')}
          <div class="meter"><span class="days"><b>${st}</b></span><p>${st ? 'күн қатарынан оқып келесің' : 'Қатарынан оқыған күндер осында саналады'}<small>Бір күн өткізіп алсаң, санақ басынан басталады.</small></p></div>
        </div>
        <div class="extra">
          ${scenesHtml()}
          ${remindHtml()}
        </div>
        <section class="trip-map" aria-labelledby="map-h">
          <h2 id="map-h">Жол картасы</h2>
          <p>${stage + 1}-кезең: ${stage * STAGE + 1}–${stage * STAGE + legs.length} шығу жолдары (барлығы ${TOPICS.length}). Сары: толық жатталғаны, ақ: басталғаны, жақтаулысы: келесі.</p>
          <ol class="map-road" style="--n:${legs.length}">${legs.map((t, j) => { const i = stage * STAGE + j; const p = topicProgress(t); const cls = p.done === p.all ? 'done' : t === next ? 'here' : p.seen ? 'seen' : ''; return `
            <li class="${cls}"><a href="#/topic/${t.id}" title="${esc(t.en)}: ${p.done}/${p.all}"><span class="post">${i + 1}</span><span class="mname">${esc(t.en)}</span></a></li>`; }).join('')}</ol>
        </section>
      </section>`;
  }

  /* ---------- Сөздер ---------- */
  function viewWords(q = '') {
    $main.innerHTML = `
      <section>
        <header class="page-head">
          <h1>Сөздер</h1>
          <p>${TOPICS.length} шығу жолы, ${ALL.length} американдық сөз бен тіркес. Ретімен жүрсең, күнделікті өмірден жұмыс пен саяхатқа жетесің.</p>
          <label class="search"><span class="sr">Сөз іздеу</span><input id="q" name="q" type="search" placeholder="Мысалы: breakfast не таңғы ас…" value="${esc(q)}" autocomplete="off"></label>
        </header>
        <div id="results"></div>
        <ol class="exits">${TOPICS.map((t, i) => { const p = topicProgress(t); return `
          <li><a class="exit" href="#/topic/${t.id}">
            <span class="tab">EXIT ${i + 1}</span>
            <span class="ico" aria-hidden="true">${t.icon}</span>
            <b>${esc(t.en)}</b>
            <small>${esc(t.title)}</small>
            ${lanes(p)}
            <span class="cnt">${p.done}/${p.all}</span>
          </a></li>`; }).join('')}</ol>
      </section>`;
    const inp = document.getElementById('q');
    inp.addEventListener('input', () => search(inp.value));
    if (q) search(q);
  }
  function search(q) {
    const el = document.getElementById('results');
    q = q.trim().toLowerCase();
    if (q.length < 2) { el.innerHTML = ''; return; }
    const r = ALL.filter((w) => w.en.toLowerCase().includes(q) || w.kk.toLowerCase().includes(q) || (w.uk && w.uk.toLowerCase().includes(q))).slice(0, 12);
    el.innerHTML = r.length ? `<ul class="words found">${r.map(wordRow).join('')}</ul>` : `<p class="empty">«${esc(q)}» табылмады. Басқаша жазып көр: ағылшынша не қазақша.</p>`;
  }
  function wordRow(w) {
    const c = card(w.id);
    const st = !c ? '' : c.b >= 3 ? '<span class="st ok">үйренілді</span>' : '<span class="st">жатталып жатыр</span>';
    return `<li class="word">
      ${sayBtn(w.en)}
      <div class="w-main"><b lang="en">${esc(w.en)}</b> <span class="ipa">${esc(w.ipa)}</span>${w.uk ? `<span class="uk">UK: ${esc(w.uk)}</span>` : ''}
        <span class="kk">${esc(w.kk)}</span>
        <span class="ex"><span lang="en">${esc(w.ex)}</span> ${sayBtn(w.ex, 'Мысалды тыңдау')}<br><small>${esc(w.exk)}</small></span></div>
      ${st}
      <button type="button" class="w-pic" data-wpic="${esc(w.en)}" title="Суретін көр" aria-label="Суретін көр"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4.5" width="18" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="m4 18 5.5-5 4 3.5 2.5-2 4.5 3.5"/></svg></button>
    </li>`;
  }
  // Сөздің суреті: басқанда ғана іздейді (pics.js, Wikimedia Commons/Openverse)
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-wpic]');
    if (!b) return;
    const li = b.closest('li');
    const old = li.querySelector('.pics');
    if (old) { old.remove(); b.classList.remove('on'); return; }
    const box = document.createElement('div');
    box.className = 'pics'; box.dataset.picsN = '3'; box.dataset.pics = b.dataset.wpic;
    li.appendChild(box); b.classList.add('on');
  });
  function viewTopic(id) {
    const t = TOPICS.find((x) => x.id === id);
    if (!t) return go('#/words');
    const ws = wordsOf(id);
    const left = ws.filter((w) => isNew(w.id)).length;
    const i = TOPICS.indexOf(t);
    $main.innerHTML = `
      <section>
        <a class="crumb" href="#/words">Барлық тақырып</a>
        <header class="topic-head">
          <div class="sign exit-sign"><span class="tab">EXIT ${i + 1}</span><b lang="en">${esc(t.en)}</b><small>${esc(t.title)}</small></div>
          <div class="actions">
            ${left ? `<a class="btn primary" href="#/learn/${id}">Жаңа сөздерді жаттау (${Math.min(left, NEW_PER_SESSION)})</a>` : '<span class="done-note">Барлық сөз жатталып жатыр. Қайталау арқылы бекіт.</span>'}
            <a class="btn" href="#/quiz/${id}">Тақырып бойынша тест</a>
          </div>
        </header>
        <ul class="words">${ws.map(wordRow).join('')}</ul>
      </section>`;
  }

  /* ---------- Жаттау: таныстыру, сосын тексеру ---------- */
  let sess = null;
  function startLearn(id) {
    const fresh = wordsOf(id).filter((w) => isNew(w.id)).slice(0, NEW_PER_SESSION);
    if (!fresh.length) return go('#/topic/' + id);
    sess = { kind: 'learn', topic: id, list: fresh, i: 0, phase: 'intro', qs: [], qi: 0, ok: 0, wrong: new Set() };
    renderLearn();
  }
  function renderLearn() {
    const s = sess;
    if (s.phase === 'intro') {
      const w = s.list[s.i];
      $main.innerHTML = `
        <section class="drill">
          ${progressBar(s.i, s.list.length, 'Жаңа сөздер')}
          <article class="plate">
            <div class="plate-top">${sayBtn(w.en)}<button type="button" class="slow" data-slow="${esc(w.en)}">Баяу</button></div>
            <h2 lang="en">${esc(w.en)}</h2>
            <p class="ipa">${esc(w.ipa)}</p>
            <p class="kk">${esc(w.kk)}</p>
            ${w.uk ? `<p class="uk">Британша: ${esc(w.uk)}</p>` : ''}
            <p class="ex"><span lang="en">${esc(w.ex)}</span> ${sayBtn(w.ex, 'Мысалды тыңдау')}<br><small>${esc(w.exk)}</small></p>
            <p class="hint">Тыңда да, сөзді дауыстап екі рет қайтала. Мысал сөйлемді де айтып көр.</p>
          </article>
          <div class="drill-nav">
            <button type="button" class="btn" data-known>Бұл сөзді білемін</button>
            <button type="button" class="btn primary" data-next>${s.i < s.list.length - 1 ? 'Келесі сөз' : 'Енді тексерейік'} <kbd>Enter</kbd></button>
          </div>
        </section>`;
      speak(w.en);
      return;
    }
    if (s.phase === 'quiz') return renderQ();
    renderResult();
  }
  // Сұрақ түрлері. Оңайдан қиынға: таны (en-kk, ear) → есіңе түсір (kk-en, cloze) → өзің жаз (type)
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function cloze(w) {
    const m = w.ex.match(new RegExp('\\b' + reEsc(w.en.replace(/[?.!]$/, '')) + '\\b', 'i'));
    return m ? w.ex.slice(0, m.index) + '_____' + w.ex.slice(m.index + m[0].length) : '';
  }
  const optsFor = (w, pool) => shuffle([w, ...shuffle(pool.filter((x) => x.id !== w.id && x.en !== w.en && x.kk !== w.kk)).slice(0, 3)]);
  function makeLearnQs(list, pool) {
    const a = shuffle(list).map((w) => ({ k: Math.random() < 0.5 ? 'en-kk' : 'ear', w, opts: optsFor(w, pool) }));
    const b = shuffle(list).map((w) => ({ k: cloze(w) ? 'cloze' : 'kk-en', w, opts: optsFor(w, pool) }));
    const c = shuffle(list).map((w) => ({ k: 'type', w }));
    return [...a, ...b, ...c];
  }
  function makeQs(list, pool) {
    return shuffle(list.map((w) => {
      const kinds = ['en-kk', 'kk-en', 'ear', 'type'];
      if (cloze(w)) kinds.push('cloze');
      return { k: kinds[Math.floor(Math.random() * kinds.length)], w, opts: optsFor(w, pool) };
    }));
  }
  const HINT = {
    'en-kk': 'Қазақша аудармасын таңда',
    'kk-en': 'Ағылшынша қалай болады? Таңда',
    ear: 'Тыңда да, естіген сөзді таңда',
    cloze: 'Сөйлемдегі бос орынға қай сөз келеді?',
    type: 'Ағылшынша өзің жаз. Есіңе түспесе, дыбысын тыңда',
  };
  function renderQ() {
    const s = sess;
    const q = s.qs[s.qi];
    const prompt = q.k === 'en-kk' ? `<h2 lang="en">${esc(q.w.en)}</h2>`
      : q.k === 'kk-en' || q.k === 'type' ? `<h2>${esc(q.w.kk)}</h2>`
      : q.k === 'cloze' ? `<p class="cloze" lang="en">${esc(cloze(q.w))}</p><p class="cloze-kk">${esc(q.w.exk)}</p>`
      : `<div class="ear">${sayBtn(q.w.en, 'Қайта тыңдау')}</div>`;
    const body = q.k === 'type'
      ? `<form class="tform" id="tform" autocomplete="off">
          <label class="sr" for="ta">Ағылшынша жаз</label>
          <input id="ta" name="a" lang="en" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="Мұнда жаз…">
          <button type="button" class="say-sm" data-say="${esc(q.w.en)}">Тыңдау</button>
          <button class="btn primary">Тексеру</button>
        </form>
        <div class="drill-nav" id="after"><button type="button" class="btn" data-tskip>Білмеймін, көрсет</button></div>`
      : `<div class="opts">${q.opts.map((o, n) => `<button type="button" class="opt" data-pick="${o.id}" ${q.k === 'en-kk' ? '' : 'lang="en"'}><kbd>${n + 1}</kbd>${esc(q.k === 'en-kk' ? o.kk : o.en)}</button>`).join('')}</div>
        <div class="drill-nav" id="after"></div>`;
    $main.innerHTML = `
      <section class="drill">
        ${progressBar(s.qi, s.qs.length, s.kind === 'learn' ? 'Тексеру' : 'Тест')}
        <p class="step">${HINT[q.k]}${q.retry ? ' (қате кеткен сөз, тағы бір рет)' : ''}</p>
        <article class="plate q">${prompt}</article>
        ${body}
      </section>`;
    if (q.k === 'en-kk' || q.k === 'ear') speak(q.w.en);
    if (q.k === 'type') document.getElementById('ta').focus();
  }
  const norm = (x) => String(x).toLowerCase().replace(/[’`]/g, "'").replace(/[^a-z' ]/g, ' ').replace(/\s+/g, ' ').trim();
  function dist(a, b) { // Левенштейн: бір әріп қатесін кешіреміз
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }
  function checkTyped(val) {
    const q = sess.qs[sess.qi];
    const a = norm(val), r = norm(q.w.en);
    if (!a) return;
    const ok = a === r || (r.length > 4 && dist(a, r) === 1);
    const inp = document.getElementById('ta');
    inp.readOnly = true; inp.classList.add(ok ? 'right' : 'wrong');
    answer(ok, a !== r && ok ? 'Сәл қате, бірақ есептедік. Дұрысы:' : '');
  }
  function pick(id, btn) {
    const q = sess.qs[sess.qi];
    if (q.answered) return;
    const ok = id === q.w.id;
    document.querySelectorAll('.opt').forEach((b) => { b.disabled = true; if (b.dataset.pick === q.w.id) b.classList.add('right'); });
    if (!ok) btn.classList.add('wrong');
    answer(ok);
  }
  function answer(ok, note) {
    const s = sess;
    const q = s.qs[s.qi];
    if (q.answered) return;
    q.answered = true;
    if (ok) s.ok++;
    else {
      s.wrong.add(q.w.id);
      // Жаттау кезінде қате сөз соңында тағы бір рет шығады
      if (s.kind === 'learn' && !q.retry) s.qs.push({ k: q.k === 'type' ? 'type' : 'kk-en', w: q.w, opts: shuffle(q.opts || optsFor(q.w, wordsOf(s.topic))), retry: true });
    }
    answered();
    document.getElementById('after').innerHTML = `<p class="verdict ${ok ? 'ok' : 'no'}">${note || (ok ? 'Дұрыс:' : 'Дұрысы:')} <b lang="en">${esc(q.w.en)}</b> ${sayBtn(q.w.en)} <span>${esc(q.w.kk)}</span>${!ok && s.kind === 'learn' && !q.retry ? '<small>Бұл сөз соңында тағы шығады.</small>' : ''}</p><button type="button" class="btn primary" data-qnext>${s.qi < s.qs.length - 1 ? 'Келесі' : 'Нәтиже'} <kbd>Enter</kbd></button>`;
    if (q.k !== 'en-kk' && q.k !== 'ear') speak(q.w.en);
    document.querySelector('[data-qnext]').focus();
  }
  function renderResult() {
    const s = sess;
    if (s.kind === 'learn') {
      s.list.forEach((w) => { const bad = s.wrong.has(w.id); S.w[w.id] = { b: bad ? 0 : 1, due: dayNum() + (bad ? 0 : 1), t: Date.now(), ...(bad ? { l: 1 } : {}) }; });
      save();
    }
    const pct = Math.round((s.ok / s.qs.length) * 100);
    $main.innerHTML = `
      <section class="drill">
        <article class="plate result">
          <span class="limit big"><small>SCORE</small><b>${pct}</b></span>
          <h2>${pct >= 80 ? 'Жарайсың, жол ашық' : pct >= 50 ? 'Жаман емес, тағы бір айналым' : 'Қайталап көрейік'}</h2>
          <p>${s.ok} / ${s.qs.length} дұрыс.${s.kind === 'learn' ? (s.wrong.size ? ` Қате кеткен ${s.wrong.size} сөз бүгін қайталауға қосылды.` : ' Бұл сөздер ертең қайталауға шығады.') : ''}</p>
        </article>
        <div class="drill-nav">
          ${s.wrong.size ? maestroLink(`Ағылшын сөздерінде қателестім: ${[...s.wrong].map((id) => byId.get(id)).map((w) => `${w.en} (${w.kk})`).join(', ')}. Әрқайсысын есте сақтаудың оңай тәсілін айт (қазақша ұқсастық, сурет, сөйлем), сосын мені тексер.`, 'Қателерді Маэстромен талдау') : ''}
          ${s.kind === 'learn' && wordsOf(s.topic).some((w) => isNew(w.id)) ? `<a class="btn primary" href="#/learn/${s.topic}" data-again>Тағы ${NEW_PER_SESSION} жаңа сөз</a>` : ''}
          ${due().length ? `<a class="btn ${s.kind === 'learn' && wordsOf(s.topic).some((w) => isNew(w.id)) ? '' : 'primary'}" href="#/review">Қайталау (${due().length})</a>` : ''}
          <a class="btn" href="#/topic/${s.topic}">Тақырыпқа қайту</a>
        </div>
      </section>`;
    sess = null;
  }
  function startQuiz(id) {
    const pool = wordsOf(id);
    if (!pool.length) return go('#/words');
    const list = shuffle(pool).slice(0, 10);
    sess = { kind: 'quiz', topic: id, list, qs: makeQs(list, pool), qi: 0, ok: 0, wrong: new Set(), phase: 'quiz' };
    renderQ();
  }
  const exitTo = () => (sess && sess.topic ? '#/topic/' + sess.topic : sess && sess.kind === 'verbs' ? '#/verbs' : '#/');
  const progressBar = (i, n, label) => `<div class="trip" role="progressbar" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="${n}" aria-valuenow="${i}"><a class="trip-x" href="${exitTo()}" aria-label="Тоқтату және шығу">Тоқтату</a><span>${esc(label)}</span><span class="trip-road"><i style="left:${(i / n) * 100}%"></i></span><span>${i + 1}/${n}</span></div>`;

  /* ---------- Қайталау: карточка ---------- */
  function startReview() {
    const list = shuffle(due()).slice(0, 30);
    if (!list.length) {
      $main.innerHTML = `<section class="drill"><article class="plate result"><h2>Қайталайтын сөз жоқ</h2><p>Кезегі келген сөз әзірге жоқ. Жаңа тақырыптан бес сөз жаттап ал: олар ертең осында шығады.</p></article><div class="drill-nav"><a class="btn primary" href="#/words">Тақырып таңдау</a></div></section>`;
      return;
    }
    sess = { kind: 'review', list, i: 0, ok: 0, shown: false, n: list.length, again: new Set() };
    renderCard();
  }
  function renderCard() {
    const s = sess;
    if (s.i >= s.list.length) {
      $main.innerHTML = `<section class="drill"><article class="plate result"><span class="limit big"><small>DONE</small><b>${s.ok}</b></span><h2>Қайталау бітті</h2><p>${s.n} сөздің ${s.ok}-ын бірден білдің. Қалғаны келесі жолы қайта шығады.</p></article><div class="drill-nav"><a class="btn primary" href="#/">Бүгінгі маршрутқа</a><a class="btn" href="#/words">Жаңа сөздер</a></div></section>`;
      sess = null; return;
    }
    const w = s.list[s.i];
    // Екі бағыт: жақсы білетін сөзде қазақшадан ағылшыншаға (қиынырақ, бірақ пайдалырақ)
    if (s.dir == null) s.dir = (S.w[w.id] && S.w[w.id].b >= 2 && Math.random() < 0.5) ? 'kk' : 'en';
    const front = s.dir === 'kk'
      ? `<h2>${esc(w.kk)}</h2>${s.shown ? `<p class="answer" lang="en">${esc(w.en)} ${sayBtn(w.en)}</p><p class="ipa">${esc(w.ipa)}</p>` : '<p class="hint">Ағылшынша қалай болады? Іштей айт, сосын аш</p>'}`
      : `<div class="plate-top">${sayBtn(w.en)}</div><h2 lang="en">${esc(w.en)}</h2>${s.shown ? `<p class="ipa">${esc(w.ipa)}</p><p class="kk">${esc(w.kk)}</p>` : '<p class="hint">Мағынасын есіңе түсір, сосын аш</p>'}`;
    $main.innerHTML = `
      <section class="drill">
        ${progressBar(s.i, s.list.length, 'Қайталау')}
        <p class="step">${esc(w.topic.en)}: ${s.dir === 'kk' ? 'қазақшадан ағылшыншаға' : 'ағылшыншадан қазақшаға'}</p>
        <article class="plate ${s.shown ? 'open' : ''}">
          ${front}
          ${s.shown ? `<p class="ex"><span lang="en">${esc(w.ex)}</span> ${sayBtn(w.ex, 'Мысалды тыңдау')}<br><small>${esc(w.exk)}</small></p>` : ''}
        </article>
        <div class="drill-nav">${s.shown
          ? '<button type="button" class="btn no" data-grade="0">Білмедім <kbd>1</kbd></button><button type="button" class="btn primary" data-grade="1">Білдім <kbd>2</kbd></button>'
          : '<button type="button" class="btn primary" data-show>Жауабын көру <kbd>Space</kbd></button>'}</div>
        ${s.shown ? '<p class="step">Шын білсең ғана «Білдім» бас: сөз кейінірек, сирек шығады. «Білмедім» десең, ертең қайта шығады.</p>' : ''}
      </section>`;
    if (!s.shown && s.dir === 'en') speak(w.en);
    if (s.shown && s.dir === 'kk') speak(w.en);
  }
  function gradeCard(ok) {
    const s = sess; const w = s.list[s.i];
    if (!s.again.has(w.id)) { grade(w.id, ok); if (ok) s.ok++; }
    if (!ok && !s.again.has(w.id)) { s.again.add(w.id); s.list.push(w); } // бір рет соңына қайта қосамыз
    s.i++; s.shown = false; s.dir = null; save(); renderCard();
  }

  /* ---------- Грамматика ---------- */
  function viewGrammar() {
    // Деңгей бойынша топтар: ретімен оқылады, әр топтың прогресі көрінеді
    const LV = { A1: 'Негіз', A2: 'Күнделікті сөйлеу', B1: 'Еркін сөйлеу' };
    const done = (g) => !!(S.g[g.id] && S.g[g.id].done);
    const next = GRAMMAR.find((g) => !done(g));
    const total = GRAMMAR.filter(done).length;
    const row = (g) => { const r = S.g[g.id]; return `
          <li><a class="rule ${r && r.done ? 'passed' : ''} ${g === next ? 'is-next' : ''}" href="#/lesson/${g.id}">
            <span class="r-n" aria-hidden="true">${GRAMMAR.indexOf(g) + 1}</span>
            <span class="r-main"><b>${esc(g.title)}</b><small lang="en">${esc(g.en)}</small></span>
            <span class="r-st">${r ? (r.done ? `<i class="r-ok" aria-hidden="true"></i><span class="sr">Өтілді, </span>${r.best}/8` : `${r.best}/8`) : g === next ? 'Келесі' : ''}</span>
          </a></li>`; };
    $main.innerHTML = `
      <section class="grammar">
        <header class="page-head"><h1>Грамматика</h1><p>Ретімен өт: әр сабақ — түсіндірме, мысалдар, 8 сұрақ. 6 дұрыс жауап болса, өтілді.</p></header>
        <p class="g-total"><b>${total}</b> / ${GRAMMAR.length} өтілді</p>
        ${next ? `<a class="g-next" href="#/lesson/${next.id}">${levelSign(next.level)}<span><small>Жалғастыру</small><b>${esc(next.title)}</b></span></a>` : ''}
        ${Object.keys(LV).filter((l) => GRAMMAR.some((g) => g.level === l)).map((l) => { const list = GRAMMAR.filter((g) => g.level === l); return `
        <section class="g-level" aria-labelledby="lv-${l}">
          <h2 id="lv-${l}">${levelSign(l)}<span>${LV[l]}</span><small>${list.filter(done).length}/${list.length}</small></h2>
          <ol class="rules">${list.map(row).join('')}</ol>
        </section>`; }).join('')}
      </section>`;
  }
  function viewLesson(id) {
    const g = GRAMMAR.find((x) => x.id === id);
    if (!g) return go('#/grammar');
    const blk = (b) => {
      if (b.us) return `<aside class="usnote"><span class="us-shield" aria-hidden="true">US</span><p>${esc(b.us)}</p></aside>`;
      let h = b.h ? `<h3>${esc(b.h)}</h3>` : '';
      if (b.p) h += `<p>${esc(b.p)}</p>`;
      if (b.table) h += `<div class="tbl"><table>${b.table.head.some(Boolean) ? `<thead><tr>${b.table.head.map((x) => `<th>${esc(x)}</th>`).join('')}</tr></thead>` : ''}<tbody>${b.table.rows.map((r) => `<tr>${r.map((x, i) => `<td${/[a-z]/i.test(x) && !/[а-яәғқңөұүһі]/i.test(x) ? ' lang="en"' : ''}>${esc(x)}${i > 0 && /[a-z]{2}/i.test(x) && !/[а-яәғқңөұүһі]/i.test(x) && /[.!?]$/.test(x) ? ' ' + sayBtn(x) : ''}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
      if (b.ex) h += `<ul class="examples">${b.ex.map(([e, k]) => `<li>${sayBtn(e)}<span><b lang="en">${esc(e)}</b><small>${esc(k)}</small></span></li>`).join('')}</ul>`;
      return `<div class="blk">${h}</div>`;
    };
    const i = GRAMMAR.indexOf(g);
    const nx = GRAMMAR[i + 1];
    $main.innerHTML = `
      <article class="lesson">
        <a class="crumb" href="#/grammar">Барлық ереже</a>
        <header class="lesson-head">${levelSign(g.level)}<div><h1>${esc(g.title)}</h1><p class="sub" lang="en">${esc(g.en)}</p></div></header>
        <p class="intro">${esc(g.intro)}</p>
        ${maestroLink(`Ағылшын грамматикасы: «${g.title}» (${g.en}). Маған қарапайым қазақша түсіндір, күнделікті өмірден 3 мысал бер, соңында түсінгенімді 2 сұрақпен тексер.`, 'Түсініксіз болса, Маэстро басқаша түсіндіреді')}
        ${g.blocks.map(blk).join('')}
        <section class="check" aria-labelledby="chk">
          <h2 id="chk">Өзіңді тексер</h2>
          <ol class="qs">${g.quiz.map((q, n) => `
            <li class="gq" data-n="${n}">
              <p lang="en">${esc(q.q).replace('___', '<span class="gap">___</span>')}</p>
              <div class="gopts">${shuffle(q.o).map((o) => `<button type="button" class="opt sm" lang="en" data-g="${n}" data-o="${esc(o)}">${esc(o)}</button>`).join('')}</div>
              <p class="gk" hidden></p>
            </li>`).join('')}</ol>
          <p class="score" id="gscore" aria-live="polite"></p>
        </section>
        ${nx ? `<a class="next-rule" href="#/lesson/${nx.id}"><span>Келесі ереже</span><b>${esc(nx.title)}</b></a>` : ''}
      </article>`;
    sess = { kind: 'lesson', g, ok: 0, n: 0 };
  }
  function gAnswer(btn) {
    const s = sess; if (!s || s.kind !== 'lesson') return;
    const n = Number(btn.dataset.g);
    const q = s.g.quiz[n];
    const li = btn.closest('.gq');
    if (li.dataset.done) return;
    li.dataset.done = '1';
    const ok = btn.dataset.o === q.a;
    li.querySelectorAll('.opt').forEach((b) => { b.disabled = true; if (b.dataset.o === q.a) b.classList.add('right'); });
    if (!ok) btn.classList.add('wrong');
    li.querySelector('.gap').textContent = q.a === '—' ? '∅' : q.a;
    li.classList.add(ok ? 'is-ok' : 'is-no');
    const k = li.querySelector('.gk'); k.hidden = false; k.textContent = q.kk;
    speak(q.q.replace('___', q.a === '—' ? '' : q.a).replace(/\(.*?\)/g, ''));
    s.n++; if (ok) s.ok++;
    answered();
    if (s.n === s.g.quiz.length) {
      const r = S.g[s.g.id] || { best: 0, done: false };
      r.best = Math.max(r.best, s.ok); r.done = r.done || s.ok >= 6;
      S.g[s.g.id] = r; save();
      document.getElementById('gscore').innerHTML = `<span class="limit"><small>SCORE</small><b>${s.ok}/8</b></span> ${s.ok >= 6 ? 'Ереже өтілді. Келесісіне өтуге болады.' : 'Тағы бір рет оқып шығып, қайта тапсыр: 6 дұрыс жауап керек.'} <button type="button" class="btn" data-retry>Қайта тапсыру</button>`;
    }
  }

  /* ---------- Бұрыс етістіктер ---------- */
  function viewVerbs(q = '') {
    $main.innerHTML = `
      <section>
        <header class="page-head"><h1>Бұрыс етістіктер</h1><p>${VERBS.length} жиі етістік. Американша get → got → <b>gotten</b>, ал learn, dream дұрыс етістік: learned, dreamed.</p>
          <div class="row"><label class="search"><span class="sr">Етістік іздеу</span><input id="vq" name="vq" type="search" lang="en" spellcheck="false" placeholder="Мысалы: go…" value="${esc(q)}" autocomplete="off"></label><a class="btn primary" href="#/verbs/quiz">Жаттығу: 10 етістік</a></div>
        </header>
        <div class="tbl verbs"><table>
          <thead><tr><th>1-форма <small>Infinitive</small></th><th>2-форма <small>Past: өткен шақ</small></th><th>3-форма <small>Past participle: have-пен</small></th><th>Мағынасы</th></tr></thead>
          <tbody id="vbody"></tbody>
        </table></div>
      </section>`;
    const fill = (f) => {
      f = f.trim().toLowerCase();
      document.getElementById('vbody').innerHTML = VERBS.filter((v) => !f || v.join(' ').toLowerCase().includes(f))
        .map((v) => `<tr><td lang="en">${sayBtn(v.slice(0, 3).join(', '), 'Үш түрін тыңдау')}<b>${esc(v[0])}</b></td><td lang="en">${esc(v[1])}</td><td lang="en">${esc(v[2])}</td><td>${esc(v[3])}</td></tr>`).join('');
    };
    fill(q);
    document.getElementById('vq').addEventListener('input', (e) => fill(e.target.value));
  }
  function startVerbQuiz() {
    sess = { kind: 'verbs', list: shuffle(VERBS).slice(0, 10), i: 0, ok: 0, checked: false };
    renderVerb();
  }
  function renderVerb() {
    const s = sess;
    if (s.i >= s.list.length) {
      $main.innerHTML = `<section class="drill"><article class="plate result"><span class="limit big"><small>SCORE</small><b>${s.ok}</b></span><h2>${s.ok >= 8 ? 'Керемет!' : 'Жаттығу бітті'}</h2><p>10 етістіктің ${s.ok}-ын толық дұрыс жаздың.</p></article><div class="drill-nav"><a class="btn primary" href="#/verbs/quiz" data-again>Тағы 10 етістік</a><a class="btn" href="#/verbs">Кестеге қайту</a></div></section>`;
      sess = null; return;
    }
    const v = s.list[s.i];
    $main.innerHTML = `
      <section class="drill">
        ${progressBar(s.i, s.list.length, 'Бұрыс етістіктер')}
        <article class="plate"><div class="plate-top">${sayBtn(v[0])}</div><h2 lang="en">${esc(v[0])}</h2><p class="kk">${esc(v[3])}</p></article>
        <form class="vform" id="vform" autocomplete="off">
          <label><span>2-форма (Past)</span><input name="p" lang="en" autocapitalize="off" autocomplete="off" spellcheck="false" required></label>
          <label><span>3-форма (Past participle)</span><input name="pp" lang="en" autocapitalize="off" autocomplete="off" spellcheck="false" required></label>
          <button class="btn primary" type="submit">Тексеру</button>
        </form>
        <div class="drill-nav" id="after"></div>
      </section>`;
    document.querySelector('#vform input').focus();
  }
  function checkVerb(form) {
    const s = sess; if (s.checked) return;
    const v = s.list[s.i];
    const norm = (x) => x.trim().toLowerCase().replace(/\s+/g, ' ');
    const okP = v[1].split(' / ').includes(norm(form.p.value)) || norm(form.p.value) === norm(v[1]);
    const okPP = norm(form.pp.value) === norm(v[2]);
    form.p.classList.add(okP ? 'right' : 'wrong'); form.pp.classList.add(okPP ? 'right' : 'wrong');
    form.querySelectorAll('input,button').forEach((x) => { x.disabled = true; });
    s.checked = true; if (okP && okPP) s.ok++;
    answered();
    speak(v.slice(0, 3).join(', '));
    document.getElementById('after').innerHTML = `<p class="verdict ${okP && okPP ? 'ok' : 'no'}"><b lang="en">${esc(v[0])} → ${esc(v[1])} → ${esc(v[2])}</b></p><button type="button" class="btn primary" data-vnext>${s.i < s.list.length - 1 ? 'Келесі' : 'Нәтиже'}</button>`;
    document.querySelector('[data-vnext]').focus();
  }

  /* ---------- Маршрутизатор ---------- */
  function go(h) { if (location.hash !== h) location.hash = h; else route(); }
  /* ---------- Тайғақ сөздер: бірнеше рет ұмытылғанын басқа жолмен бекіту ---------- */
  // l — неше рет ұмытылды (grade қатесінде өседі). Екі рет ұмытылса не жаңа сөз бірден ұмытылса — «тайғақ»
  const weakList = () => ALL.filter((w) => { const c = S.w[w.id]; return c && ((c.l || 0) >= 2 && c.b < 4 || (c.l || 0) >= 1 && c.b <= 1); })
    .sort((a, b) => (S.w[b.id].l || 0) - (S.w[a.id].l || 0) || S.w[a.id].b - S.w[b.id].b);
  const SLIP_ICON = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M22 26h20l4 9H18Z"/><rect x="15" y="34" width="34" height="9" rx="3"/><circle cx="22" cy="44" r="3.5"/><circle cx="42" cy="44" r="3.5"/><path class="trk" d="M18 52c4-4 0-6 4-10M30 54c4-4 0-6 4-10M42 52c4-4 0-6 4-10"/></svg>';
  function slipCard() {
    const n = weakList().length;
    if (!n) return '';
    return `<a class="slip" href="#/boost">
      <span class="diamond" aria-hidden="true">${SLIP_ICON}</span>
      <span class="slip-t"><b>Тайғақ сөздер: ${n}</b><small>Бұл сөздер бірнеше рет ұмытылды. Оларды басқа жолмен бекітеміз: жадтан жаз, дауыстап айт, өз сөйлеміңді құр.</small></span>
      <span class="slip-go">Бекіту</span>
    </a>`;
  }

  let bst = null;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  function startBoost() {
    const list = weakList().slice(0, 6);
    if (!list.length) {
      $main.innerHTML = `<section class="drill"><a class="crumb" href="#/">Бүгінгі маршрут</a><article class="plate result">
        <span class="diamond calm" aria-hidden="true">${SLIP_ICON}</span><h2>Тайғақ сөз жоқ</h2>
        <p>Қайталауда бір сөзді екі рет ұмытсаң, ол осында шығады. Сонда оны басқа жолмен бекітеміз.</p></article></section>`;
      return;
    }
    bst = { list, i: 0, stage: 0, okRecall: false, fixed: 0 };
    renderBoost();
  }
  function renderBoost() {
    const w = bst.list[bst.i];
    const c = S.w[w.id] || {};
    const st = bst.stage;
    const cz = cloze(w);
    const mine = (S.mine || {})[w.id] || '';
    const stepCls = (n) => (st > n ? 'done' : st === n ? 'now' : 'next');
    const card = st === 0 ? '' : `<article class="plate boost-card">
        <div class="plate-top">${sayBtn(w.en)}<button type="button" class="slow" data-slow="${esc(w.en)}">Баяу</button></div>
        <h2>${esc(w.en)}</h2><p class="ipa">${esc(w.ipa)}</p><p class="kk">${esc(w.kk)}</p>
        <p class="ex">${esc(w.ex)} ${sayBtn(w.ex, 'Сөйлемді тыңдау')}<br><small>${esc(w.exk)}</small></p>
      </article>`;
    $main.innerHTML = `
      <section class="drill boost">
        <div class="trip"><span>${bst.i + 1} / ${bst.list.length}</span><span class="trip-road"><i style="left:${((bst.i + st / 4) / bst.list.length) * 100}%"></i></span><a class="trip-x" href="#/">Тоқтату</a></div>
        <p class="step"><span class="diamond mini" aria-hidden="true">${SLIP_ICON}</span>Тайғақ сөз: ${c.l || 1} рет ұмытылған. Үш қадаммен бекітеміз.</p>
        ${card}
        <ol class="bsteps">
          <li class="${stepCls(0)}"><b>Жадтан жаз</b>
            ${st === 0 ? `<span>Алдымен өзің есіңе түсір: ми сөзді іздеген сайын жол бекиді.</span>
              <p class="b-q"><span class="b-kk">${esc(w.kk)}</span>${cz ? `<span class="b-cz">${esc(cz)}</span>` : ''}</p>
              <form class="tform" id="bform"><input id="bin" name="answer" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Ағылшынша жаз…" aria-label="Ағылшынша сөз"><button class="btn primary" type="submit">Тексеру</button><button class="btn" type="button" data-bshow>Білмеймін</button></form>`
              : `<span>${bst.okRecall ? 'Есіңе түсірдің.' : 'Енді көрдің: келесі жолы есіңде болады.'}</span>`}</li>
          <li class="${stepCls(1)}"><b>Тыңда да, дауыстап айт</b>
            ${st === 1 ? `<span>Сөзді тыңда, сосын өзің айт. ${SR ? 'Микрофонды бас: дұрыс айтқаныңды тексереміз.' : 'Екі рет дауыстап қайтала.'}</span>
              <div class="b-row">${SR ? '<button type="button" class="btn primary" data-bmic>Айту</button>' : ''}<button type="button" class="btn${SR ? '' : ' primary'}" data-bsaid>Айттым</button></div><p class="b-heard" id="bheard" aria-live="polite"></p>`
              : st > 1 ? '<span>Айтылды.</span>' : '<span>Сөзді естіп, өзің айтасың.</span>'}</li>
          <li class="${stepCls(2)}"><b>Өз сөйлемің</b>
            ${st === 2 ? `<span>Өзің туралы бір қысқа сөйлем жаз. Өз өміріңмен байланысқан сөз ұзақ есте қалады.</span>
              <form class="tform own" id="bown"><input id="bsent" name="sentence" autocomplete="off" spellcheck="true" value="${esc(mine)}" placeholder="Мысалы: I have ${esc(w.en.split(' ')[0])}…" aria-label="Өз сөйлемің"><button class="btn primary" type="submit">Сақтау</button></form>`
              : st > 2 ? `<span class="b-mine">«${esc(mine)}»</span>` : '<span>Сөзбен өзің туралы сөйлем құрасың.</span>'}</li>
        </ol>
        <div class="drill-nav">
          ${st >= 3 ? `${maestroLink(`Ағылшынша өз сөйлемімді тексерші: «${mine}». Сөз: ${w.en} (${w.kk}). Қатесі болса түзет, американша табиғи нұсқасын айт.`, 'Маэстро сөйлемімді тексерсін')}
            <button type="button" class="btn primary" data-bnext>${bst.i + 1 < bst.list.length ? 'Келесі сөз' : 'Аяқтау'}</button>` : ''}
          ${maestroLink(`«${w.en}» (${w.kk}) сөзін бірнеше рет ұмытып жүрмін. Есте сақтаудың оңай тәсілін ойлап берші: қазақша дыбыстас ұқсастық, күлкілі сурет, қысқа сөйлем.`, 'Маэстродан есте сақтау кілтін сұра')}
        </div>
      </section>`;
    const f = document.getElementById(st === 0 ? 'bin' : st === 2 ? 'bsent' : '');
    if (f) f.focus();
    if (st === 1) speak(w.en);
  }
  function boostNext(stage) { bst.stage = stage; renderBoost(); }
  function boostDone() {
    const w = bst.list[bst.i];
    grade(w.id, bst.okRecall);
    if (bst.okRecall) { const c = S.w[w.id]; c.l = Math.max(0, (c.l || 0) - 1); bst.fixed++; }
    save();
    bst.i++; bst.stage = 0; bst.okRecall = false;
    if (bst.i < bst.list.length) { renderBoost(); return; }
    const n = bst.fixed; bst = null;
    $main.innerHTML = `<section class="drill"><article class="plate result">
      <span class="diamond calm" aria-hidden="true">${SLIP_ICON}</span><h2>Жол құрғады</h2>
      <p>${n ? `${n} сөз бекітілді. Олар ертең қайталауда тағы шығады: сонда сенімдірек табасың.` : 'Сөздер қайталауға қосылды. Ертең тағы бір көрейік.'}</p>
      <div class="actions" style="justify-content:center;margin-top:1.25rem"><a class="btn primary" href="#/">Маршрутқа оралу</a></div></article></section>`;
  }
  document.addEventListener('submit', (e) => {
    if (!bst) return;
    if (e.target.id === 'bform') {
      e.preventDefault();
      const w = bst.list[bst.i];
      const a = norm(document.getElementById('bin').value), r = norm(w.en);
      if (!a) return;
      bst.okRecall = a === r || (r.length > 4 && dist(a, r) === 1);
      toast(bst.okRecall ? 'Дұрыс! Енді дауыстап айтайық' : `Дұрысы: ${w.en}`);
      boostNext(1);
    } else if (e.target.id === 'bown') {
      e.preventDefault();
      const w = bst.list[bst.i];
      const v = document.getElementById('bsent').value.trim();
      const key = norm(w.en).split(' ').filter((x) => x.length > 2)[0] || norm(w.en);
      if (v.split(/\s+/).length < 3) { toast('Кемінде 3 сөзден тұратын сөйлем жаз'); return; }
      if (!norm(v).split(' ').some((x) => x.startsWith(key.slice(0, Math.max(3, key.length - 2))))) { toast(`Сөйлемде «${w.en}» сөзі болсын`); return; }
      S.mine = S.mine || {}; S.mine[w.id] = v.slice(0, 200); save();
      boostNext(3);
    }
  });
  document.addEventListener('click', (e) => {
    if (!bst) return;
    const t = e.target;
    const w = bst.list[bst.i];
    if (t.closest('[data-bshow]')) { bst.okRecall = false; boostNext(1); return; }
    if (t.closest('[data-bsaid]')) { boostNext(2); return; }
    if (t.closest('[data-bnext]')) { boostDone(); return; }
    if (t.closest('[data-bmic]') && SR) {
      const out = document.getElementById('bheard');
      const rec = new SR();
      rec.lang = 'en-US'; rec.interimResults = false; rec.maxAlternatives = 3;
      out.textContent = 'Тыңдап тұрмын…';
      rec.onresult = (ev) => {
        const alts = [...ev.results[0]].map((x) => x.transcript);
        const hit = alts.some((x) => norm(x).includes(norm(w.en)) || dist(norm(x), norm(w.en)) <= 1);
        out.textContent = `Естідім: «${alts[0]}». ` + (hit ? 'Дұрыс айттың!' : 'Тағы бір рет көр не «Айттым» бас.');
        if (hit) setTimeout(() => { if (bst && bst.stage === 1) boostNext(2); }, 900);
      };
      rec.onerror = () => { out.textContent = 'Микрофон қосылмады. «Айттым» батырмасын бас.'; };
      try { rec.start(); } catch (er) { out.textContent = 'Микрофон қосылмады.'; }
    }
  });

  /* ---------- Маэстромен рөлдік ойын ---------- */
  const SCENES = [
    { t: 'cafe', title: 'Кафеде', sub: 'Тапсырыс беру', ico: '☕', role: 'кафедегі даяшысың, мен клиентпін' },
    { t: 'interview', title: 'Сұхбатта', sub: 'Жұмысқа орналасу', ico: '🤝', role: 'жұмыс берушісің, мен сұхбатқа келген үміткермін' },
    { t: 'travel', title: 'Әуежайда', sub: 'Тіркеу, қонақүй', ico: '✈️', role: 'әуежайдағы тіркеу қызметкерісің, мен жолаушымын' },
    { t: 'health', title: 'Дәрігерде', sub: 'Не ауыратынын айту', ico: '🩺', role: 'дәрігерсің, мен науқаспын' },
  ];
  function scenesHtml() {
    const mineWords = ALL.filter((w) => !isNew(w.id)).slice(-12).map((w) => w.en);
    return `<section class="scenes" aria-labelledby="sc-h">
      <h2 id="sc-h">Маэстромен рөлдік ойын</h2>
      <p>Нағыз жағдайда сөйлесіп көр: Маэстро рөл ойнайды, сен жауап бересің, ол қатеңді жұмсақ түзетеді.</p>
      <ul>${SCENES.map((x) => `<li><a class="scene" href="${askMaestro(`Ағылшынша рөлдік ойын ойнайық: сен ${x.role}. Американдық ағылшынмен қысқа сөйлемдермен сөйле, бір хабарламада бір сөйлем. ${mineWords.length ? 'Мүмкіндігінше менің сөздерімді қолдан: ' + mineWords.join(', ') + '. ' : ''}Әр жауабымнан кейін қатем болса, жақшада қазақша түзет. Бірінші өзің баста.`)}">
        <span class="sc-ico" aria-hidden="true">${x.ico}</span><b>${esc(x.title)}</b><small>${esc(x.sub)}</small></a></li>`).join('')}</ul>
    </section>`;
  }

  /* ---------- Күнделікті еске салу (Groowin қосымшасында хабарландыру) ---------- */
  const REM = 'groowin-english-remind';
  const remPref = () => { try { return { on: false, time: '20:00', ...JSON.parse(localStorage.getItem(REM)) }; } catch (e) { return { on: false, time: '20:00' }; } };
  const appAlarm = () => !!(window.GroowinApp && window.GroowinApp.setAlarm);
  const REM_TEXT = ['5 минут ағылшын: бүгінгі сөздерің күтіп тұр', 'Бір қысқа қайталау, сосын демал', 'Сөз ұмытылмас үшін бүгін 5 минут жетеді', 'Жолды жалғастыр: бүгінгі шығу жолы ашық'];
  function scheduleRemind() {
    if (!appAlarm()) return;
    const A = window.GroowinApp;
    for (let i = 0; i < 7; i++) { try { A.cancelAlarm('en-' + i); } catch (e) {} }
    const p = remPref();
    if (!p.on) return;
    const [h, m] = p.time.split(':').map(Number);
    const nDue = due().length;
    const p2 = (n) => String(n).padStart(2, '0');
    for (let i = 0; i < 7; i++) {
      const d = new Date(); d.setDate(d.getDate() + i); d.setHours(h, m, 0, 0);
      const skip = d.getTime() <= Date.now() || (i === 0 && todayCount() > 0); // бүгін оқып қойса, мазаламаймыз
      if (skip) d.setDate(d.getDate() + 7); // бұл күн келесі аптадан жалғасады
      const text = i === 0 && !skip && nDue ? `${nDue} сөздің қайталау кезегі келді. 5 минут жетеді.` : REM_TEXT[(d.getDate()) % REM_TEXT.length];
      try { A.setAlarm(JSON.stringify({ id: 'en-' + i, title: 'Groowin English', text, every: 7, at: `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(h)}:${p2(m)}` })); } catch (e) {}
    }
  }
  function remindHtml() {
    const p = remPref();
    const app = appAlarm();
    const note = !p.on ? 'Өшірулі. Қоссаң, күнде бір рет еске саламыз. Мазаласа, осы жерден өшіресің.'
      : app ? `Күнде ${p.time}-де телефонға хабарландыру келеді. Сол күні оқып қойсаң, келмейді.`
      : `Хабарландыру Groowin қосымшасында келеді. Сайтта: ${p.time}-ден кейін ашсаң және бүгін оқымасаң, осында еске саламыз.`;
    return `<section class="remind" aria-labelledby="rem-h">
      <span class="rem-sign" aria-hidden="true"><small>DAILY</small><b>5</b><small>MIN</small></span>
      <div class="rem-t"><h2 id="rem-h">Күнделікті еске салу</h2><p>${esc(note)}</p></div>
      <label class="rem-time"><span>Уақыты</span><input type="time" id="rem-time" name="remind-time" value="${esc(p.time)}" ${p.on ? '' : 'disabled'}></label>
      <button type="button" class="rem-sw" role="switch" id="rem-sw" aria-checked="${p.on}" aria-label="Күнделікті еске салу"><i></i></button>
    </section>`;
  }
  function setRemind(patch) {
    const p = { ...remPref(), ...patch };
    try { localStorage.setItem(REM, JSON.stringify(p)); } catch (e) {}
    if (patch.on && appAlarm() && window.GroowinApp.askNotify) { try { window.GroowinApp.askNotify(); } catch (e) {} }
    scheduleRemind();
    const box = document.querySelector('.remind');
    if (box) box.outerHTML = remindHtml();
    toast(p.on ? `Әр күні ${p.time}-де еске саламыз` : 'Еске салу өшірілді');
  }
  document.addEventListener('click', (e) => { if (e.target.closest('#rem-sw')) setRemind({ on: !remPref().on }); });
  document.addEventListener('change', (e) => { if (e.target.id === 'rem-time' && /^\d{2}:\d{2}$/.test(e.target.value)) setRemind({ time: e.target.value }); });
  // Сайтта: уақыты өтсе және бүгін оқымаса, бір рет ескертеміз
  function webNudge() {
    const p = remPref();
    if (!p.on || appAlarm() || todayCount() > 0) return;
    const [h, m] = p.time.split(':').map(Number);
    const n = new Date();
    if (n.getHours() * 60 + n.getMinutes() < h * 60 + m || sessionStorage.getItem('en-nudge')) return;
    sessionStorage.setItem('en-nudge', '1');
    setTimeout(() => toast('Бүгін әлі оқымадың: 5 минут жетеді'), 1200);
  }

  function route() {
    const [, a = '', b = ''] = (location.hash || '#/').split('/');
    const nav = a === '' ? 'today' : /^(words|topic|learn|quiz|review)$/.test(a) ? 'words' : a === 'boost' ? 'today' : /^(grammar|lesson)$/.test(a) ? 'grammar' : a === 'verbs' ? 'verbs' : 'today';
    document.querySelectorAll('[data-nav]').forEach((x) => x.setAttribute('aria-current', x.dataset.nav === nav ? 'page' : 'false'));
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    sess = null; bst = null;
    if (a === 'words') viewWords();
    else if (a === 'topic') viewTopic(b);
    else if (a === 'learn') startLearn(b);
    else if (a === 'quiz') startQuiz(b);
    else if (a === 'review') startReview();
    else if (a === 'boost') startBoost();
    else if (a === 'grammar') viewGrammar();
    else if (a === 'lesson') viewLesson(b);
    else if (a === 'verbs' && b === 'quiz') startVerbQuiz();
    else if (a === 'verbs') viewVerbs();
    else viewToday();
    window.scrollTo(0, 0);
    $main.focus({ preventScroll: true });
  }

  document.addEventListener('click', (e) => {
    const t = e.target;
    const sb = t.closest('[data-say]'); if (sb) { speak(sb.dataset.say); return; }
    const sl = t.closest('[data-slow]'); if (sl) { speak(sl.dataset.slow, true); return; }
    if (t.closest('[data-again]')) { e.preventDefault(); route(); return; }
    if (!sess) return;
    if (t.closest('[data-known]')) { // білетін сөзді өткізіп жібереміз: бірден «жатталған» қорабына
      const w = sess.list[sess.i]; S.w[w.id] = { b: 3, due: dayNum() + GAP[3], t: Date.now() }; save();
      sess.list.splice(sess.i, 1); toast(`«${w.en}» білетін сөздерге қосылды`);
      if (!sess.list.length) { go('#/topic/' + sess.topic); return; }
      if (sess.i >= sess.list.length) { sess.phase = 'quiz'; sess.qs = makeLearnQs(sess.list, wordsOf(sess.topic)); }
      renderLearn(); return;
    }
    if (t.closest('[data-tskip]')) { const inp = document.getElementById('ta'); inp.readOnly = true; inp.value = ''; answer(false); return; }
    if (t.closest('[data-next]')) { sess.i++; if (sess.i >= sess.list.length) { sess.phase = 'quiz'; sess.qs = makeLearnQs(sess.list, wordsOf(sess.topic)); } renderLearn(); return; }
    const p = t.closest('[data-pick]'); if (p) { pick(p.dataset.pick, p); return; }
    if (t.closest('[data-qnext]')) { sess.qi++; if (sess.qi >= sess.qs.length) { sess.phase = 'done'; renderResult(); } else renderQ(); return; }
    if (t.closest('[data-show]')) { sess.shown = true; renderCard(); return; }
    const gr = t.closest('[data-grade]'); if (gr) { gradeCard(gr.dataset.grade === '1'); return; }
    const ga = t.closest('[data-g]'); if (ga) { gAnswer(ga); return; }
    if (t.closest('[data-retry]')) { viewLesson(sess.g.id); document.getElementById('chk').scrollIntoView({ behavior: 'smooth' }); return; }
    if (t.closest('[data-vnext]')) { sess.i++; sess.checked = false; renderVerb(); }
  });
  document.addEventListener('submit', (e) => {
    if (e.target.id === 'vform') { e.preventDefault(); checkVerb(e.target); }
    if (e.target.id === 'tform') { e.preventDefault(); if (sess && !sess.qs[sess.qi].answered) checkTyped(e.target.a.value); }
  });
  // Пернетақта: 1-4 жауап таңдау, бос орын — аудармасын көру
  document.addEventListener('keydown', (e) => {
    if (!sess || /input|textarea/i.test(document.activeElement.tagName) || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Enter' && !/^(button|a)$/i.test(document.activeElement.tagName)) { const n = document.querySelector('[data-qnext],[data-next],[data-vnext]'); if (n) { e.preventDefault(); n.click(); return; } }
    if (sess.kind === 'review') {
      if (e.key === ' ' && !sess.shown) { e.preventDefault(); sess.shown = true; renderCard(); }
      else if (sess.shown && (e.key === '1' || e.key === '2')) gradeCard(e.key === '2');
      return;
    }
    if (/^[1-4]$/.test(e.key)) { const b = document.querySelectorAll('.opts .opt')[Number(e.key) - 1]; if (b && !b.disabled) b.click(); }
  });
  /* ---------- Маэстро батырмасы: әр бетте, сол беттің сөзі не сабағы бойынша дайын сұрақтар ---------- */
  const mBox = document.createElement('div');
  mBox.className = 'mae';
  mBox.innerHTML = `
    <div class="mae-pop" id="mae-pop" role="dialog" aria-labelledby="mae-h" hidden>
      <header><h2 id="mae-h">Маэстродан сұра</h2><p>Groowin-нің ЖИ-көмекшісі. Сенің прогресіңді көреді, қазақша түсіндіреді, ағылшынша сөйлесіп жаттықтырады.</p></header>
      <div class="mae-list" id="mae-list"></div>
      <form class="mae-form" id="mae-form"><label class="sr" for="mae-q">Өз сұрағың</label><input id="mae-q" name="q" autocomplete="off" placeholder="Өз сұрағыңды жаз…"><button class="btn primary">Сұрау</button></form>
    </div>
    <button type="button" class="mae-fab" id="mae-fab" aria-expanded="false" aria-controls="mae-pop">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19L15 9"/><path class="spark" d="M17.5 3.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z"/><path class="spark s2" d="M9 4l.5 1.2 1.2.5-1.2.5L9 7.4l-.5-1.2-1.2-.5 1.2-.5z"/></svg>
      <span>Маэстродан сұра</span>
    </button>`;
  document.body.appendChild(mBox);
  function maeSuggest() {
    const [, a = '', b = ''] = (location.hash || '#/').split('/');
    let w = null;
    if (sess && sess.kind === 'learn' && sess.phase === 'intro') w = sess.list[sess.i];
    else if (sess && sess.qs && sess.qs[sess.qi] && sess.qs[sess.qi].answered) w = sess.qs[sess.qi].w;
    else if (sess && sess.kind === 'review' && sess.shown) w = sess.list[sess.i];
    if (w) return [
      [`«${w.en}» сөзін қалай оңай есте сақтаймын? Қазақша ұқсастық, сурет не әзіл ойлап тап.`, `«${w.en}» сөзін қалай есте сақтаймын?`],
      [`«${w.en}» (${w.kk}) сөзімен күнделікті өмірден 3 американдық сөйлем құрастыр, қазақша аудармасымен.`, `«${w.en}» сөзімен 3 мысал`],
      [`«${w.en}» сөзін қалай дұрыс айтады? Қазақ тіліндегі дыбыстармен салыстырып түсіндір.`, 'Айтылуын түсіндір'],
    ];
    const g = a === 'lesson' && GRAMMAR.find((x) => x.id === b);
    if (g) return [
      [`Ағылшын грамматикасы: «${g.title}» (${g.en}). Қарапайым қазақша түсіндір, күнделікті өмірден 3 мысал бер.`, 'Бұл ережені басқаша түсіндір'],
      [`«${g.en}» ережесі бойынша маған 5 сұрақ қой, бір-бірлеп, жауабымды тексеріп отыр.`, 'Осы ереже бойынша мені тексер'],
      [`«${g.en}» ережесінде қазақ тілді адамдар жиі жіберетін қателер қандай?`, 'Жиі кездесетін қателер'],
    ];
    const t = (a === 'topic' || a === 'learn' || a === 'quiz') && TOPICS.find((x) => x.id === b);
    if (t) return [
      [`«${t.en}» тақырыбы бойынша ағылшынша қысқа диалог құр (американша), сосын менімен рөл ойнап сөйлес.`, `«${t.en}» бойынша диалог`],
      [`«${t.en}» тақырыбының сөздерін есте сақтаудың тәсілін айт.`, 'Бұл сөздерді қалай жаттаймын?'],
    ];
    if (a === 'verbs') return [
      ['Бұрыс етістіктерді оңай жаттаудың тәсілі қандай? Топтарға бөліп көрсет.', 'Бұрыс етістіктерді қалай жаттаймын?'],
      ['Маған 5 бұрыс етістік бойынша сұрақ қой, бір-бірлеп.', 'Мені 5 етістікпен тексер'],
    ];
    return [
      ['Ағылшыннан бүгін не істейін? Менің прогресіме қарап, нақты айт.', 'Бүгін не істейін?'],
      ['Ағылшынша жаттығу: менің үйренген сөздерімнен сұрақ қой, бір-бірлеп, жауабымды тексеріп отыр.', 'Менің сөздерім бойынша жаттықтыр'],
      ['Менімен ағылшынша 5 минут сөйлесейік: қарапайым сұрақ қой, қатем болса жұмсақ түзет.', 'Ағылшынша сөйлесейік'],
    ];
  }
  function maeToggle(open) {
    const pop = document.getElementById('mae-pop'), fab = document.getElementById('mae-fab');
    if (open == null) open = pop.hidden;
    if (open) document.getElementById('mae-list').innerHTML = maeSuggest().map(([q, t]) => `<a class="mae-s" href="${askMaestro(q)}">${esc(t)}</a>`).join('');
    pop.hidden = !open; fab.setAttribute('aria-expanded', String(open));
  }
  document.getElementById('mae-fab').addEventListener('click', () => maeToggle());
  document.getElementById('mae-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = e.target.q.value.trim();
    if (q) location.href = askMaestro('Ағылшын бойынша: ' + q);
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('.mae')) { const pop = document.getElementById('mae-pop'); if (!pop.hidden) maeToggle(false); } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') maeToggle(false); });

  window.addEventListener('hashchange', () => maeToggle(false));
  window.addEventListener('hashchange', route);
  window.addEventListener('storage', (e) => { if (e.key === KEY) S = load(); });
  // Басқа құрылғыдан синхрон келді: жаңа деректі оқып, бет сабақ ортасында болмаса қайта саламыз
  document.addEventListener('groowin:synced', (e) => { if (!e.detail || !e.detail.keys.includes(KEY)) return; S = load(); if (!sess && !bst) route(); });
  route();
  scheduleRemind();
  webNudge();
})();
