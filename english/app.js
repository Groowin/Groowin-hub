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
  function answered(n = 1) { const d = dayNum(); S.days[d] = (S.days[d] || 0) + n; save(); }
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
    const tc = todayCount();
    const st = streak();
    $main.innerHTML = `
      <section class="today">
        <header class="hello">
          <h1>Бүгінгі маршрут</h1>
          <p>Жасыл белгідегі үш жолды жоғарыдан төмен қарай өт. Күніне 15 минут жетеді.</p>
        </header>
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
          <div class="meter">${odometer(total)}<p>сөз жатталды <small>255 сөздің ішінен. Бір сөзді бірнеше күн арамен үш рет дұрыс тапсаң, ол жатталды деп саналады.</small></p></div>
          <div class="meter goal">
            <svg viewBox="0 0 120 64" aria-hidden="true"><path d="M10 60a50 50 0 0 1 100 0" class="g-bg"/><path d="M10 60a50 50 0 0 1 100 0" class="g-fg" style="stroke-dasharray:${Math.min(tc / GOAL, 1) * 157} 157"/></svg>
            <p>Бүгінгі мақсат: <b>${tc}</b> / ${GOAL} жауап<small>${tc >= GOAL ? 'Мақсат орындалды.' : 'Тест пен қайталаудағы әр жауап есептеледі.'}</small></p>
          </div>
          <div class="meter"><span class="days"><b>${st}</b></span><p>${st ? 'күн қатарынан оқып келесің' : 'Қатарынан оқыған күндер осында саналады'}<small>Бір күн өткізіп алсаң, санақ басынан басталады.</small></p></div>
        </div>
        <section class="trip-map" aria-labelledby="map-h">
          <h2 id="map-h">Жол картасы</h2>
          <p>17 шығу жолы. Сары: үйренілгені, ақ: басталғаны.</p>
          <ol class="map-road">${TOPICS.map((t, i) => { const p = topicProgress(t); const cls = p.done === p.all ? 'done' : t === next ? 'here' : p.seen ? 'seen' : ''; return `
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
          <p>17 шығу жолы, ${ALL.length} американдық сөз бен тіркес. Ретімен жүрсең, күнделікті өмірден жұмыс пен саяхатқа жетесің.</p>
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
    </li>`;
  }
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
          </article>
          <div class="drill-nav"><button type="button" class="btn primary" data-next>${s.i < s.list.length - 1 ? 'Келесі сөз' : 'Енді тексерейік'}</button></div>
        </section>`;
      speak(w.en);
      return;
    }
    if (s.phase === 'quiz') return renderQ();
    renderResult();
  }
  // Сұрақ түрлері: ағылшын → қазақша, қазақша → ағылшын, тыңдап табу
  function makeQs(list, pool, per = 2) {
    const qs = [];
    list.forEach((w) => {
      const kinds = shuffle(['en-kk', 'kk-en', 'ear']).slice(0, per);
      kinds.forEach((k) => {
        const others = shuffle(pool.filter((x) => x.id !== w.id)).slice(0, 3);
        const opts = shuffle([w, ...others]);
        qs.push({ k, w, opts });
      });
    });
    return shuffle(qs);
  }
  function renderQ() {
    const s = sess;
    const q = s.qs[s.qi];
    const prompt = q.k === 'en-kk' ? `<h2 lang="en">${esc(q.w.en)}</h2><p class="hint">Қазақша аудармасын таңда</p>`
      : q.k === 'kk-en' ? `<h2>${esc(q.w.kk)}</h2><p class="hint">Ағылшынша қалай болады?</p>`
      : `<div class="ear">${sayBtn(q.w.en, 'Қайта тыңдау')}</div><p class="hint">Тыңда да, естіген сөзді таңда</p>`;
    $main.innerHTML = `
      <section class="drill">
        ${progressBar(s.qi, s.qs.length, s.kind === 'learn' ? 'Тексеру' : 'Тест')}
        <article class="plate q">${prompt}</article>
        <div class="opts">${q.opts.map((o) => `<button type="button" class="opt" data-pick="${o.id}" ${q.k === 'en-kk' ? '' : 'lang="en"'}>${esc(q.k === 'en-kk' ? o.kk : o.en)}</button>`).join('')}</div>
        <div class="drill-nav" id="after"></div>
      </section>`;
    if (q.k !== 'kk-en') speak(q.w.en);
  }
  function pick(id, btn) {
    const s = sess;
    const q = s.qs[s.qi];
    if (q.answered) return;
    q.answered = true;
    const ok = id === q.w.id;
    document.querySelectorAll('.opt').forEach((b) => { b.disabled = true; if (b.dataset.pick === q.w.id) b.classList.add('right'); });
    if (!ok) { btn.classList.add('wrong'); s.wrong.add(q.w.id); } else s.ok++;
    if (s.kind === 'quiz') answered(); // тест: тек күндік есепке
    if (s.kind === 'learn') answered();
    document.getElementById('after').innerHTML = `<p class="verdict ${ok ? 'ok' : 'no'}">${ok ? 'Дұрыс' : 'Дұрысы:'} <b lang="en">${esc(q.w.en)}</b> — ${esc(q.w.kk)}</p><button type="button" class="btn primary" data-qnext>${s.qi < s.qs.length - 1 ? 'Келесі' : 'Нәтиже'}</button>`;
    if (q.k === 'kk-en') speak(q.w.en);
    document.querySelector('[data-qnext]').focus();
  }
  function renderResult() {
    const s = sess;
    if (s.kind === 'learn') {
      s.list.forEach((w) => { S.w[w.id] = { b: s.wrong.has(w.id) ? 0 : 1, due: dayNum() + (s.wrong.has(w.id) ? 0 : 1) }; });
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
    sess = { kind: 'quiz', topic: id, list, qs: makeQs(list, pool, 1), qi: 0, ok: 0, wrong: new Set(), phase: 'quiz' };
    renderQ();
  }
  const progressBar = (i, n, label) => `<div class="trip" role="progressbar" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="${n}" aria-valuenow="${i}"><span>${esc(label)}</span><span class="trip-road"><i style="left:${(i / n) * 100}%"></i></span><span>${i + 1}/${n}</span></div>`;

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
    $main.innerHTML = `
      <section class="drill">
        ${progressBar(s.i, s.list.length, 'Қайталау')}
        <article class="plate ${s.shown ? 'open' : ''}">
          <div class="plate-top">${sayBtn(w.en)}<span class="from">${esc(w.topic.en)}</span></div>
          <h2 lang="en">${esc(w.en)}</h2>
          ${s.shown ? `<p class="ipa">${esc(w.ipa)}</p><p class="kk">${esc(w.kk)}</p><p class="ex"><span lang="en">${esc(w.ex)}</span> ${sayBtn(w.ex, 'Мысалды тыңдау')}<br><small>${esc(w.exk)}</small></p>` : '<p class="hint">Мағынасын есіңе түсір, сосын аш</p>'}
        </article>
        <div class="drill-nav">${s.shown
          ? '<button type="button" class="btn no" data-grade="0">Білмедім</button><button type="button" class="btn primary" data-grade="1">Білдім</button>'
          : '<button type="button" class="btn primary" data-show>Аудармасын көру</button>'}</div>
      </section>`;
    if (!s.shown) speak(w.en);
    const b = document.querySelector(s.shown ? '[data-grade="1"]' : '[data-show]'); if (b) b.focus();
  }
  function gradeCard(ok) {
    const s = sess; const w = s.list[s.i];
    if (!s.again.has(w.id)) { grade(w.id, ok); if (ok) s.ok++; }
    if (!ok && !s.again.has(w.id)) { s.again.add(w.id); s.list.push(w); } // бір рет соңына қайта қосамыз
    s.i++; s.shown = false; save(); renderCard();
  }

  /* ---------- Грамматика ---------- */
  function viewGrammar() {
    $main.innerHTML = `
      <section>
        <header class="page-head"><h1>Грамматика</h1><p>Жол ережелері: әр сабақта қазақша түсіндірме, американдық мысалдар және 8 сұрақтық тест. 6 дұрыс жауап — сабақ өтілді.</p></header>
        <ul class="rules">${GRAMMAR.map((g) => { const r = S.g[g.id]; return `
          <li><a class="rule ${r && r.done ? 'passed' : ''}" href="#/lesson/${g.id}">
            ${levelSign(g.level)}
            <span class="r-main"><b>${esc(g.title)}</b><small lang="en">${esc(g.en)}</small></span>
            <span class="r-st">${r ? (r.done ? `Өтілді: ${r.best}/8` : `Ең жақсы: ${r.best}/8`) : 'Басталмаған'}</span>
          </a></li>`; }).join('')}</ul>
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
  function route() {
    const [, a = '', b = ''] = (location.hash || '#/').split('/');
    const nav = a === '' ? 'today' : /^(words|topic|learn|quiz|review)$/.test(a) ? 'words' : /^(grammar|lesson)$/.test(a) ? 'grammar' : a === 'verbs' ? 'verbs' : 'today';
    document.querySelectorAll('[data-nav]').forEach((x) => x.setAttribute('aria-current', x.dataset.nav === nav ? 'page' : 'false'));
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    sess = null;
    if (a === 'words') viewWords();
    else if (a === 'topic') viewTopic(b);
    else if (a === 'learn') startLearn(b);
    else if (a === 'quiz') startQuiz(b);
    else if (a === 'review') startReview();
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
    if (t.closest('[data-next]')) { sess.i++; if (sess.i >= sess.list.length) { sess.phase = 'quiz'; sess.qs = makeQs(sess.list, wordsOf(sess.topic)); } renderLearn(); return; }
    const p = t.closest('[data-pick]'); if (p) { pick(p.dataset.pick, p); return; }
    if (t.closest('[data-qnext]')) { sess.qi++; if (sess.qi >= sess.qs.length) { sess.phase = 'done'; renderResult(); } else renderQ(); return; }
    if (t.closest('[data-show]')) { sess.shown = true; renderCard(); return; }
    const gr = t.closest('[data-grade]'); if (gr) { gradeCard(gr.dataset.grade === '1'); return; }
    const ga = t.closest('[data-g]'); if (ga) { gAnswer(ga); return; }
    if (t.closest('[data-retry]')) { viewLesson(sess.g.id); document.getElementById('chk').scrollIntoView({ behavior: 'smooth' }); return; }
    if (t.closest('[data-vnext]')) { sess.i++; sess.checked = false; renderVerb(); }
  });
  document.addEventListener('submit', (e) => { if (e.target.id === 'vform') { e.preventDefault(); checkVerb(e.target); } });
  // Пернетақта: 1-4 жауап таңдау, бос орын — аудармасын көру
  document.addEventListener('keydown', (e) => {
    if (!sess || /input|textarea/i.test(document.activeElement.tagName) || e.ctrlKey || e.metaKey) return;
    if (/^[1-4]$/.test(e.key)) { const b = document.querySelectorAll('.opts .opt')[Number(e.key) - 1]; if (b && !b.disabled) b.click(); }
    else if (sess.kind === 'review' && e.key === ' ' && !sess.shown) { e.preventDefault(); sess.shown = true; renderCard(); }
  });
  window.addEventListener('hashchange', route);
  window.addEventListener('storage', (e) => { if (e.key === KEY) S = load(); });
  route();
})();
