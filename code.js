/*
  Маэстроның код терезесі: ЖИ жазған бағдарлама осында іске қосылады, көрінеді, түзетіледі.

  Код серверде (code функциясы, maestro_code кестесі) тұрады, чатта тек нөмірі бар: сондықтан компьютерде де, телефонда да сол бағдарлама ашылады.
  Іске қосу: sandbox="allow-scripts" iframe. Хабтың дерегіне, желіге, телефон көпіріне (GroowinApp) шықпайды.
  Қате шықса, өзі серверге қайтарып түзеттіреді (ең көбі екі рет), одан кейін шешім қолданушыда.
*/
(function () {
  const URL_ = 'https://okgphzubuldtdzsfqkap.supabase.co/functions/v1/code';
  const CACHE = 'groowin-code', FIXES = 2;
  const el = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstElementChild; };
  const wide = () => matchMedia('(min-width: 900px)').matches;
  const store = {
    get() { try { return JSON.parse(localStorage.getItem(CACHE)) || {}; } catch (e) { return {}; } },
    // Желісіз де ашылуы үшін соңғы алтауы осы құрылғыда қалады
    put(p) {
      const m = Object.values({ ...this.get(), [p.id]: { ...p, at: Date.now() } }).sort((a, b) => b.at - a.at).slice(0, 6);
      try { localStorage.setItem(CACHE, JSON.stringify(Object.fromEntries(m.map((x) => [x.id, x])))); } catch (e) {}
    },
  };
  async function call(b) {
    const token = (window.groowinGate && await window.groowinGate.token()) || '';
    const r = await fetch(URL_, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-hub-token': token }, body: JSON.stringify(b) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.error || 'Код қызметі жауап бермеді'), { status: r.status });
    return d;
  }

  const ic = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const dlg = el(`<dialog class="cr" id="coder" aria-labelledby="cr-title" data-tab="view">
    <header class="cr-head">
      <h2 id="cr-title"></h2>
      <div class="m-tabs cr-tabs" role="tablist">
        <button type="button" role="tab" data-cr="view" aria-selected="true">Нәтиже</button>
        <button type="button" role="tab" data-cr="code" aria-selected="false">Код</button>
      </div>
      <button class="icon-btn" type="button" id="cr-undo" aria-label="Алдыңғы нұсқа" title="Алдыңғы нұсқа" hidden>${ic('M9 7L4 12l5 5M4 12h10a6 6 0 0 1 0 12')}</button>
      <button class="icon-btn" type="button" id="cr-copy" aria-label="Кодты көшіру" title="Кодты көшіру">${ic('M9 9h11v11H9zM5 15H4V4h11v1')}</button>
      <button class="icon-btn" type="button" id="cr-close" aria-label="Жабу">${ic('M6 6l12 12M18 6L6 18')}</button>
    </header>
    <div class="cr-main">
      <section class="cr-src" aria-label="Код"><textarea id="cr-src" spellcheck="false" autocapitalize="off" autocomplete="off" wrap="off" aria-label="Бағдарлама коды"></textarea></section>
      <section class="cr-view" id="cr-view" aria-label="Нәтиже"></section>
    </div>
    <div class="cr-note" id="cr-note" role="status" hidden></div>
    <form class="cr-ask" id="cr-ask">
      <button class="cr-run" type="button" id="cr-run" title="Іске қосу (Ctrl+Enter)">${ic('M8 5l11 7-11 7z')}<span>Іске қосу</span></button>
      <input id="cr-in" type="text" maxlength="1500" placeholder="Не өзгертейін?" aria-label="Өзгеріс" autocomplete="off" enterkeyhint="send">
      <button class="m-send" type="submit" aria-label="Жіберу">${ic('M12 19V5M6 11l6-6 6 6')}</button>
    </form>
  </dialog>`);
  document.body.append(dlg);
  const $ = (id) => document.getElementById(id);
  let cur = null;      // {id,title,lang,code,ver,undo}
  let live = 0;        // ашылу нөмірі: ескі сұраудың жауабы жаңа терезеге түспейді
  let tries = 0, frame = null, errs = [], errT = 0, startT = 0, ranAt = 0, tick = 0, three = '';

  /* ---------- Іске қосу ---------- */

  // iframe ішінде бағдарламадан бұрын орындалады
  function prelude(OFF) {
    var W = window, say = function (k, t) { parent.postMessage({ crun: k, t: String(t || '').slice(0, 700) }, '*'); };
    try { Object.defineProperty(W, 'GroowinApp', { value: undefined, writable: false, configurable: false }); } catch (e) { try { delete W.GroowinApp; W.GroowinApp = undefined; } catch (x) {} }
    ['localStorage', 'sessionStorage'].forEach(function (k) {
      try { W[k].getItem('x'); } catch (e) {
        var m = {};
        Object.defineProperty(W, k, { value: { getItem: function (i) { return Object.prototype.hasOwnProperty.call(m, i) ? m[i] : null; }, setItem: function (i, v) { m[i] = String(v); }, removeItem: function (i) { delete m[i]; }, clear: function () { m = {}; }, key: function (i) { return Object.keys(m)[i] || null; }, get length() { return Object.keys(m).length; } } });
      }
    });
    W.addEventListener('error', function (e) {
      var t = e.target;
      if (t && t !== W && t.nodeType === 1) { say('err', 'Blocked external resource: ' + (t.src || t.href || t.nodeName)); return; }
      if (/ResizeObserver loop/.test(e.message)) return; // браузердің зиянсыз ескертуі
      var n = e.lineno > OFF ? e.lineno - OFF : 0;
      say('err', (e.message || 'Error') + (n ? ' @' + n : ''));
    }, true);
    W.addEventListener('unhandledrejection', function (e) { say('err', 'Unhandled rejection: ' + ((e.reason && e.reason.message) || e.reason)); });
    var ce = console.error;
    console.error = function () { say('err', 'console.error: ' + [].map.call(arguments, function (x) { return (x && x.message) || x; }).join(' ')); ce.apply(console, arguments); };
    W.addEventListener('load', function () {
      setTimeout(function () {
        var b = document.body;
        if (!b || (!b.innerText.trim() && !b.querySelector('canvas,svg,img,input,button,video'))) say('err', 'The page is blank after loading');
        say('ok');
      }, 700);
    });
  }
  const CSP = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; worker-src blob:; connect-src data: blob:; form-action 'none'; base-uri 'none'";
  async function wrap(code) {
    let lib = '';
    if (/\bTHREE\b/.test(code)) {
      if (!three) three = await fetch(new URL('vendor/three.js', document.baseURI)).then((r) => { if (!r.ok) throw new Error('3D кітапханасы жүктелмеді'); return r.text(); });
      lib = `<script>${three}<` + '/script>';
      // three бұрыннан бар: модель қосып жіберген сыртқы сілтемесі керек емес
      code = code.replace(/<script[^>]+src=["'][^"']*three[^"']*["'][^>]*>\s*<\/script>/gi, (m) => m.replace(/[^\n]/g, ''));
    }
    const body = `<meta http-equiv="Content-Security-Policy" content="${CSP}">` + '<script>(' + String(prelude) + ')(__OFF__)<' + '/script>' + lib;
    const add = body.replace('__OFF__', () => String(body.split('\n').length - 1));
    const m = /<head[^>]*>/i.exec(code) || /<html[^>]*>/i.exec(code) || /<!doctype[^>]*>/i.exec(code);
    const at = m ? m.index + m[0].length : 0;
    return code.slice(0, at) + add + code.slice(at);
  }
  function stop() {
    clearTimeout(errT); clearTimeout(startT);
    if (frame) frame.remove();
    frame = null; errs = [];
  }
  async function run() {
    if (!cur) return;
    stop(); note('');
    const box = $('cr-view'), my = live;
    box.textContent = '';
    if (cur.lang !== 'html') {
      box.append(el('<p class="cr-empty"></p>'));
      box.firstChild.textContent = `${cur.lang} коды браузерде іске қосылмайды. Кодты көшіріп, өз ортасында іске қос.`;
      tab('code');
      return;
    }
    tab('view');
    let doc;
    try { doc = await wrap(cur.code); } catch (e) { if (my === live) note(e.message); return; }
    if (my !== live || !dlg.open) return;
    frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('allow', 'autoplay');
    frame.title = cur.title || 'Бағдарлама';
    frame.srcdoc = doc;
    ranAt = Date.now();
    box.append(frame);
    startT = setTimeout(() => fail('The program did not finish loading in 15 s: a blocking or infinite loop'), 15000);
  }
  addEventListener('message', (e) => {
    if (!frame || e.source !== frame.contentWindow || !e.data || !e.data.crun) return;
    if (e.data.crun === 'err') fail(String(e.data.t));
    else if (e.data.crun === 'ok') { clearTimeout(startT); if (!dlg.contains(document.activeElement) || !/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) frame.focus({ preventScroll: true }); }
  });
  /** Қатені жинаймыз: бір себептен бірнешеуі қатар келеді */
  function fail(t) {
    const n = Number((/ @(\d+)$/.exec(t) || [])[1]);
    const line = n && cur.code.split('\n')[n - 1];
    const full = t.replace(/ @\d+$/, '') + (n ? ` (line ${n}: ${String(line || '').trim().slice(0, 160)})` : '');
    if (errs.includes(full) || errs.length > 6) return;
    errs.push(full);
    clearTimeout(errT);
    clearTimeout(startT);
    errT = setTimeout(() => {
      const auto = tries < FIXES && Date.now() - ranAt < 20000;
      if (auto) fix(); else note(`Қате: ${errs[0]}`, 'Түзету', () => { tries = FIXES; fix(); });
    }, 700);
  }
  function fix() {
    tries++;
    const all = errs.join('\n');
    send({ op: 'fix', id: cur.id, error: all }, 'Қатесін тауып, түзетіп жатыр');
  }

  /* ---------- Сервер ---------- */

  function note(text, btn, act) {
    const n = $('cr-note');
    n.hidden = !text;
    n.textContent = '';
    if (!text) return;
    n.append(Object.assign(document.createElement('span'), { textContent: text }));
    if (btn) { const b = Object.assign(document.createElement('button'), { type: 'button', className: 'm-g-go', textContent: btn }); b.onclick = act; n.append(b); }
  }
  function busy(text) {
    clearInterval(tick);
    dlg.classList.toggle('is-busy', !!text);
    ['cr-run', 'cr-undo', 'cr-in'].forEach((i) => { $(i).disabled = !!text; });
    $('cr-ask').querySelector('[type=submit]').disabled = !!text;
    $('cr-src').readOnly = !!text;
    if (!text) return;
    stop(); note(''); tab('view');
    const t0 = Date.now(), box = $('cr-view');
    box.innerHTML = '<div class="cr-wait"><span class="dots"><i></i><i></i><i></i></span><p></p></div>';
    const p = box.querySelector('p'), show = () => { p.textContent = `${text}… ${Math.round((Date.now() - t0) / 1000)} с`; };
    show(); tick = setInterval(show, 1000);
  }
  function show(d) {
    cur = d;
    $('cr-title').textContent = d.title || 'Бағдарлама';
    $('cr-src').value = d.code || '';
    $('cr-undo').hidden = !d.undo;
    if (d.code) store.put({ id: d.id, title: d.title, lang: d.lang, code: d.code, ver: d.ver });
  }
  /** Дайын болғанша сұраймыз. Терезе жабылса тоқтаймыз, сервер бәрібір аяғына дейін жазады */
  async function wait(id, my) {
    const until = Date.now() + 200e3;
    let lost = 0;
    while (my === live && dlg.open) {
      let d = null;
      try { d = await call({ op: 'get', id }); lost = 0; } catch (e) { if (e.status || ++lost > 8) throw e; }
      if (d && d.status !== 'running') return d;
      if (Date.now() > until) throw new Error('Тым ұзаққа созылды. Сәлден соң қайта аш.');
      await new Promise((r) => setTimeout(r, 2500));
    }
    return null;
  }
  async function finish(id, my) {
    pid = id;
    const d = await wait(id, my);
    if (!d || my !== live) return;
    const old = cur;
    busy('');
    if (d.code) show(d);
    if (d.error || !d.code) {
      $('cr-view').textContent = '';
      if (old && old.code) await run();
      note(d.error || 'Код жазылмады', 'Қайта', () => again());
      return;
    }
    await run();
  }
  let last = null, pid = ''; // соңғы сұрау: сәтсіз болса қайталау үшін
  const again = () => {
    // Алғашқы жазуы шықпаса, сол нөмірмен қайталаймыз: чаттағы карточка соған сілтейді
    if (pid && !(cur && cur.code)) return send({ op: 'retry', id: pid }, 'Код жазып жатыр');
    return last ? send(last.b, last.t) : 0;
  };
  async function send(b, text) {
    const my = live;
    last = { b, t: text };
    busy(text);
    try {
      const r = await call(b);
      if (my !== live) return;
      await finish(r.id, my);
    } catch (e) {
      if (my !== live) return;
      busy('');
      $('cr-view').textContent = '';
      if (cur && cur.code) await run();
      note(e.status ? e.message : 'Желі жоқ сияқты. Қайта көр.', 'Қайта', () => again());
    }
  }

  /* ---------- Терезе ---------- */

  function tab(t) {
    dlg.dataset.tab = t;
    dlg.querySelectorAll('[data-cr]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.cr === t)));
  }
  function up(title) {
    live++;
    cur = null; last = null; pid = ''; stop(); note('');
    $('cr-title').textContent = title || 'Бағдарлама';
    $('cr-src').value = ''; $('cr-undo').hidden = true; $('cr-in').value = '';
    tab('view');
    if (!dlg.open) {
      dlg.showModal();
      // Телефондағы «Артқа» осы терезені ғана жабады, Маэстро орнында қалады (maestro.js popstate)
      if (!(history.state && history.state.code)) history.pushState({ ...(history.state || {}), code: 1 }, '');
    }
    return live;
  }
  function close(fromPop) {
    if (!dlg.open) return;
    if (!fromPop && history.state && history.state.code) { history.back(); return; }
    live++; stop(); clearInterval(tick); $('cr-view').textContent = '';
    dlg.close();
  }
  async function open(id, title) {
    const my = up(title);
    tries = FIXES; // бұрын істеп тұрған бағдарлама: рұқсатсыз өзгертпейміз
    busy('Ашып жатыр');
    try {
      let d = await call({ op: 'get', id });
      if (my !== live) return;
      if (d.status === 'running') { tries = 0; busy('Код жазып жатыр'); await finish(id, my); return; }
      busy(''); show(d);
      if (d.code) await run(); else { $('cr-view').textContent = ''; pid = id; note(d.error || 'Код жазылмаған', 'Қайта', again); }
    } catch (e) {
      if (my !== live) return;
      busy('');
      $('cr-view').textContent = '';
      const c = !e.status && store.get()[id];
      if (c) { show(c); await run(); } else note(e.status ? e.message : 'Желі жоқ сияқты.', 'Қайта', () => open(id, title));
    }
  }
  /** Чаттан: жаңа бағдарлама не бар бағдарламаның өзгерісі. Нөмірін бірден қайтарады, терезе өзі ашылады */
  async function start(o) {
    const b = o.id ? { op: 'edit', id: o.id, ask: o.task } : { op: 'make', task: o.task, title: o.title, said: o.said, history: o.history };
    const r = await call(b);
    if (o.show) {
      const my = up(o.title), text = o.id ? 'Өзгертіп жатыр' : 'Код жазып жатыр';
      tries = 0; last = { b, t: text };
      busy(text);
      finish(r.id, my).catch((e) => { if (my === live) { busy(''); $('cr-view').textContent = ''; pid = r.id; note(e.message, 'Қайта', () => open(r.id, o.title)); } });
    }
    return r.id;
  }

  function edited() {
    const v = $('cr-src').value;
    if (!cur || v === cur.code || v.trim().length < 5) return;
    cur = { ...cur, code: v, undo: true };
    $('cr-undo').hidden = false;
    store.put(cur);
    return call({ op: 'save', id: cur.id, code: v }).catch((e) => note('Сақталмады: ' + e.message));
  }
  $('cr-run').addEventListener('click', () => { edited(); tries = FIXES; run(); });
  $('cr-ask').addEventListener('submit', async (e) => {
    e.preventDefault();
    const t = $('cr-in').value.trim();
    if (!t || !cur) return;
    $('cr-in').value = ''; $('cr-in').blur();
    const my = live;
    await edited();
    if (my !== live) return;
    tries = 0;
    send({ op: 'edit', id: cur.id, ask: t }, 'Өзгертіп жатыр');
  });
  $('cr-undo').addEventListener('click', async () => {
    const my = live;
    try { const d = await call({ op: 'undo', id: cur.id }); if (my === live) { show(d); tries = FIXES; run(); } } catch (e) { note(e.message); }
  });
  $('cr-copy').addEventListener('click', async () => {
    let ok = true;
    try { await navigator.clipboard.writeText($('cr-src').value); } catch (e) { $('cr-src').select(); ok = document.execCommand('copy'); }
    note(ok ? 'Код көшірілді' : 'Көшіру мүмкін болмады');
    setTimeout(() => { if (/көшір/i.test($('cr-note').textContent)) note(''); }, 1800);
  });
  $('cr-close').addEventListener('click', () => close());
  dlg.addEventListener('click', (e) => { const b = e.target.closest('[data-cr]'); if (b) tab(b.dataset.cr); });
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  dlg.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !$('cr-run').disabled) { e.preventDefault(); $('cr-run').click(); }
    if (e.key === 'Tab' && !e.shiftKey && e.target.id === 'cr-src' && !e.target.readOnly) { e.preventDefault(); e.target.setRangeText('  ', e.target.selectionStart, e.target.selectionEnd, 'end'); }
  });

  window.groowinCode = { start, open, close, isOpen: () => dlg.open, wide };
})();
