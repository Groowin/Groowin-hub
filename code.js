/*
  Маэстроның код терезесі: ЖИ жазған бағдарлама осында іске қосылады, көрінеді, түзетіледі.

  Код серверде (code функциясы, maestro_code кестесі) тұрады, чатта тек нөмірі бар: сондықтан компьютерде де, телефонда да сол бағдарлама ашылады.
  Іске қосу: sandbox="allow-scripts" iframe. Хабтың дерегіне, желіге, телефон көпіріне (GroowinApp) шықпайды.
  Код серверде фонда жазылады: жоспары, стилі, анимациясы жазылып жатқаны тірідей көрінеді. Терезе жабылса да тоқтамайды.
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
      <button class="icon-btn" type="button" id="cr-save" aria-label="Файл етіп жүктеу" title="Файл етіп жүктеу" hidden>${ic('M12 4v11M7 10.5l5 5 5-5M5 20h14')}</button>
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

  /* Дизайн жинағы (kit.ts) <head> жолында бір жолмен тұрады. Редакторда жасырамыз, іске қосқанда, көшіргенде, жүктегенде орнында болады */
  const KIT = /<style data-kit>[\s\S]*?<\/style><script data-kit>[\s\S]*?<\/script>/;
  const bare = (c) => String(c || '').replace(KIT, '');
  function into(code, add) {
    const m = /<head[^>]*>/i.exec(code) || /<html[^>]*>/i.exec(code) || /<!doctype[^>]*>/i.exec(code);
    const at = m ? m.index + m[0].length : 0;
    return code.slice(0, at) + add + code.slice(at);
  }
  /** Редактордағы мәтінге жинақты қайта қосады */
  const full = (text) => { const k = cur && KIT.exec(cur.code || ''); return k && !KIT.test(text) ? into(text, k[0]) : text; };
  async function lib3() {
    if (!three) three = await fetch(new URL('vendor/three.js', document.baseURI)).then((r) => { if (!r.ok) throw new Error('3D кітапханасы жүктелмеді'); return r.text(); });
    return `<script>${three}<` + '/script>';
  }
  // three бұрыннан бар: модель қосып жіберген сыртқы сілтемесі керек емес
  const no3 = (code) => code.replace(/<script[^>]+src=["'][^"']*three[^"']*["'][^>]*>\s*<\/script>/gi, (m) => m.replace(/[^\n]/g, ''));
  /** Хабтың қаріптері: бағдарлама желіге шықпайды, сондықтан файлдың ішіне салынады. Шықпаса, жүйе қарпімен жүре береді */
  let faces = null;
  function fonts() {
    faces = faces || (async () => {
      const rules = [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules].map((r) => ({ r, base: s.href })); } catch (e) { return []; } }).filter((x) => x.r.type === 5);
      const css = await Promise.all(rules.map(async ({ r, base }) => {
        const u = /url\(["']?([^"')]+)["']?\)/.exec(r.cssText);
        const b = await fetch(new URL(u[1], base || document.baseURI)).then((x) => { if (!x.ok) throw 0; return x.blob(); });
        const data = await new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(b); });
        return r.cssText.replace(u[0], `url(${data})`).replace(/\n/g, ' ');
      }));
      return css.length ? `<style data-kit-font>${css.join('')}</style>` : '';
    })().catch(() => { faces = null; return ''; });
    return faces;
  }

  // iframe ішінде бағдарламадан бұрын орындалады. KL — дизайн жинағы тұрған жол: қате сонда шықса, оны шақырған жолды айтамыз
  function prelude(OFF, KL) {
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
      var at = e.lineno;
      if (at === KL && e.error) String(e.error.stack).replace(/:(\d+):\d+/g, function (_, l) { if (at === KL && +l !== KL) at = +l; });
      var n = at > OFF ? at - OFF : 0;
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
    let lib = KIT.test(code) ? await fonts() : '';
    if (/\bTHREE\b/.test(bare(code))) { lib += await lib3(); code = no3(code); }
    const body = `<meta http-equiv="Content-Security-Policy" content="${CSP}">` + '<script>(' + String(prelude) + ')(__OFF__,__KL__)<' + '/script>' + lib;
    const off = body.split('\n').length - 1, k = code.search(KIT);
    return into(code, body.replace('__OFF__', () => String(off)).replace('__KL__', () => String(k < 0 ? 0 : code.slice(0, k).split('\n').length + off)));
  }
  /** Файл етіп жүктеу: HTML өз бетімен толық, хабсыз да, желісіз де ашылады */
  const EXT = { html: 'html', python: 'py', cpp: 'cpp', 'c++': 'cpp', c: 'c', arduino: 'ino', java: 'java', kotlin: 'kt', sql: 'sql', 'c#': 'cs', csharp: 'cs', pascal: 'pas', javascript: 'js', js: 'js' };
  async function save() {
    let text = full($('cr-src').value);
    const html = cur.lang === 'html';
    if (html) {
      let add = KIT.test(text) ? await fonts() : '';
      if (/\bTHREE\b/.test(bare(text))) { add += await lib3(); text = no3(text); }
      // Кодтау бірінші килобайтта тұруы керек: үлкен қаріптен кейін қалса, қазақ әріптері бұзылады
      text = into(text, '<meta charset="utf-8">' + add);
    }
    const name = ((cur.title || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Бағдарлама') + '.' + (EXT[cur.lang] || 'txt');
    const type = html ? 'text/html' : 'text/plain', app = window.GroowinApp;
    if (app) {
      if (!app.saveFile) return 'Файл сақтау үшін қосымшаны жаңарт: Профиль → жаңарту';
      const r = app.saveFile(name, type, text);
      return r === 'ok' ? `Жүктеулер ішіне сақталды: ${name}` : r === 'share' ? '' : 'Файл сақталмады';
    }
    const url = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    dlg.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return `Жүктелді: ${name}`;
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
    else if (e.data.crun === 'ok') { clearTimeout(startT); if (!errs.length && cur && !cur.ok) { cur.ok = true; call({ op: 'ok', id: cur.id, ver: cur.ver }).catch(() => {}); } if (!dlg.contains(document.activeElement) || !/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) frame.focus({ preventScroll: true }); }
  });
  /** Қатені жинаймыз: бір себептен бірнешеуі қатар келеді */
  function fail(t) {
    const n = Number((/ @(\d+)$/.exec(t) || [])[1]);
    const line = n && bare(cur.code).split('\n')[n - 1];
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
  /** Жазылып жатқан кодтың соңғы белгісі бойынша қай бөлігі екенін айтады */
  const STAGES = [[/<style/gi, 'Түстері мен стилін жазып жатыр'], [/@media/gi, 'Телефон мен компьютерге бейімдеп жатыр'], [/@keyframes/gi, 'Анимациясын жазып жатыр'], [/<body/gi, 'Экранның құрылымын құрып жатыр'], [/<script/gi, 'Есептеуін жазып жатыр'], [/new THREE\./g, '3D көрінісін құрып жатыр'], [/getContext|\.fillRect|\.arc\(|\.lineTo/g, 'Суретін салып жатыр'], [/addEventListener|\.onclick/g, 'Батырмаларын қосып жатыр'], [/requestAnimationFrame/g, 'Анимациясын жазып жатыр'], [/<\/html>/gi, 'Соңғы тексеру']];
  function stage(d) {
    let at = -1, name = '';
    STAGES.forEach(([re, n]) => { let m, last = -1; re.lastIndex = 0; while ((m = re.exec(d))) last = m.index; if (last > at) { at = last; name = n; } });
    return name;
  }
  const clean = (d) => { const i = d.search(/<!doctype|<html/i); return i < 0 ? '' : d.slice(i).replace(/```\s*$/, ''); };
  /** Әр сұраған сайын: жоспар, кезең, жазылып жатқан код */
  function progress(d) {
    if (d.title && !/^Бағдарлама$/.test(d.title)) $('cr-title').textContent = d.title;
    const w = $('cr-view').querySelector('.cr-wait');
    if (!w) return;
    const wait = d.status === 'wait', code = clean(d.draft || '');
    const far = d.next_at ? Date.parse(d.next_at) - Date.now() : 0;
    label = wait ? (far > 90 * 6e4 ? `${d.error || 'Лимит бітті'}. Жадымда тұр, сағат ${new Date(Date.parse(d.next_at)).toTimeString().slice(0, 5)}-де өзім жалғастырамын` : `${d.error || 'Кідіріп тұр'}. Өзім қайталап жатырмын`)
      : code ? stage(code) || 'Код жазып жатыр' : d.plan ? 'Жоспарын құрып жатыр' : base;
    const ul = w.querySelector('ul'), plan = String(d.plan || '').split('\n').filter(Boolean);
    if (ul.children.length !== plan.length || (ul.lastChild && ul.lastChild.textContent !== plan[plan.length - 1])) { ul.textContent = ''; plan.forEach((t) => ul.append(Object.assign(document.createElement('li'), { textContent: t }))); }
    ul.hidden = !plan.length;
    lines = code ? code.split('\n').length : 0;
    if (code && !(cur && cur.code)) { const t = $('cr-src'), end = t.scrollHeight - t.scrollTop - t.clientHeight < 60; t.value = code; if (end) t.scrollTop = t.scrollHeight; }
    paint();
  }
  let label = '', base = '', lines = 0, t0 = 0;
  function paint() {
    const p = $('cr-view').querySelector('.cr-wait p');
    if (p) p.textContent = `${label}… ${Math.round((Date.now() - t0) / 1000)} с` + (lines ? `, ${lines} жол` : '');
  }
  function busy(text) {
    clearInterval(tick);
    dlg.classList.toggle('is-busy', !!text);
    ['cr-run', 'cr-undo', 'cr-save', 'cr-in'].forEach((i) => { $(i).disabled = !!text; });
    $('cr-ask').querySelector('[type=submit]').disabled = !!text;
    $('cr-src').readOnly = !!text;
    if (!text) return;
    stop(); note(''); tab('view');
    t0 = Date.now(); base = label = text; lines = 0;
    $('cr-view').innerHTML = '<div class="cr-wait"><span class="dots"><i></i><i></i><i></i></span><p role="status"></p><ul hidden></ul><small>Терезені жаба берсең де болады: дайын болғанда хабарлама келеді</small><button type="button" class="m-g-open" data-cr-stop>Тоқтату</button></div>';
    paint(); tick = setInterval(paint, 1000);
  }
  function show(d) {
    cur = d;
    $('cr-title').textContent = d.title || 'Бағдарлама';
    $('cr-src').value = bare(d.code);
    $('cr-save').hidden = !d.code;
    $('cr-undo').hidden = !d.undo;
    if (d.code) store.put({ id: d.id, title: d.title, lang: d.lang, code: d.code, ver: d.ver });
  }
  /** Дайын болғанша сұраймыз. Терезе жабылса тоқтаймыз, сервер бәрібір аяғына дейін жазады */
  async function wait(id, my) {
    let lost = 0;
    while (my === live && dlg.open) {
      let d = null;
      try { d = await call({ op: 'get', id }); lost = 0; } catch (e) { if (e.status || ++lost > 8) throw e; }
      if (d && !/^(running|wait)$/.test(d.status)) return d;
      if (d) progress(d);
      await new Promise((r) => setTimeout(r, d && d.status === 'wait' ? 5000 : 2500));
      // Экран өшсе не басқа қосымшаға өтсе, сұрамаймыз: сервер мұны көріп, дайын болғанда хабарлама жібереді
      while (document.visibilityState !== 'visible' && my === live) await new Promise((r) => { const f = () => { document.removeEventListener('visibilitychange', f); r(); }; document.addEventListener('visibilitychange', f); });
    }
    return null;
  }
  async function finish(id, my) {
    pid = id;
    const d = await wait(id, my);
    if (!d || my !== live) return;
    changed(d);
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
  const changed = (d) => document.dispatchEvent(new CustomEvent('groowin:code', { detail: { id: d.id, status: d.status, title: d.title } }));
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
    $('cr-src').value = ''; $('cr-undo').hidden = true; $('cr-save').hidden = true; $('cr-in').value = '';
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
      if (/^(running|wait)$/.test(d.status)) { tries = 0; pid = id; busy('Код жазып жатыр'); progress(d); await finish(id, my); return; }
      busy(''); show(d); changed(d);
      if (!d.ok) tries = 0; // фонда жазылған, әлі бірде-бір рет іске қосылмаған: қатесі болса, өзі түзейді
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
    const b = o.id ? { op: 'edit', id: o.id, ask: o.task, said: o.said } : { op: 'make', task: o.task, title: o.title, said: o.said, history: o.history };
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
    const v = full($('cr-src').value);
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
    try { await navigator.clipboard.writeText(full($('cr-src').value)); } catch (e) { $('cr-src').select(); ok = document.execCommand('copy'); }
    note(ok ? 'Код көшірілді' : 'Көшіру мүмкін болмады');
    setTimeout(() => { if (/көшір/i.test($('cr-note').textContent)) note(''); }, 1800);
  });
  $('cr-save').addEventListener('click', async () => {
    const my = live;
    let t;
    try { t = await save(); } catch (e) { t = e.message || 'Файл сақталмады'; }
    if (my !== live || !t) return;
    note(t);
    setTimeout(() => { if ($('cr-note').textContent === t) note(''); }, 5000);
  });
  $('cr-close').addEventListener('click', () => close());
  dlg.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-cr]'); if (b) tab(b.dataset.cr);
    if (!e.target.closest('[data-cr-stop]') || !(pid || cur)) return;
    const my = ++live, id = pid || cur.id;
    busy(''); $('cr-view').textContent = '';
    try { const d = await call({ op: 'cancel', id }); if (my !== live) return; changed(d); if (d.code) { show(d); tries = FIXES; run(); } else note('Тоқтатылды', 'Қайта', again); } catch (x) { if (my === live) note(x.message); }
  });
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  dlg.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !$('cr-run').disabled) { e.preventDefault(); $('cr-run').click(); }
    if (e.key === 'Tab' && !e.shiftKey && e.target.id === 'cr-src' && !e.target.readOnly) { e.preventDefault(); e.target.setRangeText('  ', e.target.selectionStart, e.target.selectionEnd, 'end'); }
  });

  /** Соңғы бағдарламалар: басқа құрылғыда не бұрынғы сөйлесуде жасалғаны да көрінеді */
  const LIST = 'groowin-code-list';
  const gone = new Set();
  const recent = () => { try { return (JSON.parse(localStorage.getItem(LIST)) || []).filter((x) => !gone.has(x.id)); } catch (e) { return []; } };
  let listAt = 0;
  async function refresh() {
    if (Date.now() - listAt < 15000) return recent();
    listAt = Date.now();
    const l = (await call({ op: 'list' })).list.map((x) => ({ id: x.id, title: x.title, status: x.status, at: Date.parse(x.updated_at) }));
    try { localStorage.setItem(LIST, JSON.stringify(l)); } catch (e) {}
    return recent();
  }
  const status = (id) => call({ op: 'get', id, light: true });
  // Тізімнен бірден кетеді; сервер өшіре алмаса, орнына қайтады. Жолда жүрген ескі тізім оны қайтып әкелмейді
  async function remove(id) {
    gone.add(id);
    try { await call({ op: 'del', id }); } catch (e) { if (e.status !== 404) { gone.delete(id); throw e; } } // 404: басқа құрылғыда өшіп қойған
    try { localStorage.setItem(LIST, JSON.stringify(recent())); } catch (e) {}
  }
  window.groowinCode = { recent, refresh, remove, status, start, open, close, isOpen: () => dlg.open, wide };
})();
