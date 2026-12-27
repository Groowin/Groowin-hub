/*
  Маэстроның даусы: жауаптың астындағы батырма оқып береді, басындағы «Дауыс» қосулы болса, әр жаңа жауапты өзі айтады.
  Дыбысты voice функциясы береді (Gemini TTS). Ол бос болмаса, браузерде қазақша дауыс бар болса, сонымен оқимыз.
*/
(function () {
  const URL_ = 'https://okgphzubuldtdzsfqkap.supabase.co/functions/v1/voice', KEY = 'groowin-voice';
  let ctx = null, node = null, run = 0, key = '', state = '';
  const ready = new Map(); // осы сеанста айтылғандары: қайта басса, лимит кетпейді

  /** Браузер дыбысты тек басу кезінде рұқсат етеді: жауап кеш келсе де ойнауы үшін алдын ала ашып қоямыз */
  function unlock() {
    const A = window.AudioContext || window.webkitAudioContext;
    if (!A) return;
    if (!ctx) ctx = new A();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  }
  function set(s, err) {
    state = s;
    document.dispatchEvent(new CustomEvent('groowin:voice', { detail: { key, state: s, err: err || '' } }));
    if (!s) key = '';
  }
  function stop() {
    run++;
    if (node) { node.onended = null; try { node.stop(); } catch (e) {} node = null; }
    if (window.speechSynthesis) speechSynthesis.cancel();
    if (state) set('');
  }

  const MATH = [[/\\?[=]/g, ' тең '], [/[·×⋅*]/g, ' көбейту '], [/[/÷]/g, ' бөлу '], [/[−–-]/g, ' минус '], [/\+/g, ' плюс '], [/²|\^2\b/g, ' квадраты'], [/³|\^3\b/g, ' кубы'], [/√/g, ' түбір '], [/Δ/g, ' дельта '], [/π/g, ' пи '], [/≈/g, ' шамамен '], [/[_^{}()\\]/g, ' ']];
  /** Жауапты оқуға ыңғайлы мәтінге айналдырады: белгілеу, эмодзи, код алынады, формула сөзбен айтылады */
  function plain(t, math) {
    const say = (x) => MATH.reduce((s, [a, b]) => s.replace(a, b), math ? math(x) : x);
    return String(t || '')
      .replace(/```[\s\S]*?(```|$)/g, ' ').replace(/<svg[\s\S]*?<\/svg>/g, ' ')
      .replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)/g, (m, a, b, c) => say(a || b || c))
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/https?:\/\/\S+/g, ' ').replace(/[*_#`|<>]/g, ' ')
      .replace(/[\p{Extended_Pictographic}\u200d\ufe0f]/gu, ' ')
      .replace(/^\s*[-•]\s+/gm, '').replace(/([^.!?:;,\s])\s*\n+/g, '$1. ').replace(/\s+/g, ' ').trim();
  }
  /** Бірінші бөлігі қысқа: дыбыс тез басталады. Барлығы екі сұраудан аспайды */
  function parts(t) {
    const cutAt = (s, n) => { if (s.length <= n) return s.length; const p = Math.max(...['. ', '! ', '? '].map((x) => s.lastIndexOf(x, n))); return p > n * 0.3 ? p + 1 : Math.max(s.lastIndexOf(' ', n), 1); };
    if (t.length <= 380) return t ? [t] : [];
    const a = cutAt(t, 260), rest = t.slice(a).trim();
    return [t.slice(0, a).trim(), rest.slice(0, cutAt(rest, 860)).trim()].filter(Boolean);
  }
  async function load(text) {
    if (ready.has(text)) return ready.get(text);
    const token = (window.groowinGate && await window.groowinGate.token()) || '';
    const r = await fetch(URL_, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-hub-token': token }, body: JSON.stringify({ text }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Дауыс келмеді');
    const buf = await ctx.decodeAudioData(await r.arrayBuffer());
    ready.set(text, buf);
    if (ready.size > 12) ready.delete(ready.keys().next().value);
    return buf;
  }
  const play = (buf, my) => new Promise((res) => {
    if (my !== run) { res(); return; }
    node = ctx.createBufferSource();
    node.buffer = buf; node.connect(ctx.destination); node.onended = () => res(); node.start();
    set('play');
  });
  /** Браузердің өз дауысы (мысалы Edge-те қазақша бар) */
  function local(text, my) {
    const S = window.speechSynthesis, v = S && S.getVoices().filter((x) => /^kk/i.test(x.lang));
    if (!v || !v.length) return null;
    return new Promise((res, rej) => {
      const u = new SpeechSynthesisUtterance(text);
      u.voice = v.find((x) => /daulet/i.test(x.name)) || v[0]; u.lang = u.voice.lang; u.pitch = 0.7; u.rate = 0.95;
      u.onstart = () => { if (my === run) set('play'); }; u.onend = () => res(true); u.onerror = () => rej(new Error('Дауыс шықпады'));
      S.speak(u);
    });
  }
  /** Осы жауап айтылып жатса, тоқтатады; болмаса басынан айтады */
  async function speak(k, text) {
    if (state && key === k) { stop(); return; }
    stop(); unlock();
    const my = ++run, list = parts(text);
    if (!list.length || !ctx) return;
    key = k; set('load');
    try {
      const got = list.map((t) => load(t));
      got.forEach((p) => p.catch(() => {}));
      for (const p of got) { const buf = await p; if (my !== run) return; if (state !== 'play') set('load'); await play(buf, my); if (my !== run) return; }
      set('');
    } catch (e) {
      if (my !== run) return;
      // Бірінші бөлігі айтылып, екіншісі келмей қалса, үнсіз аяқталады
      if (state === 'play') { set(''); return; }
      try { const l = local(list.join(' '), my); if (l) { await l; if (my === run) set(''); return; } } catch (x) {}
      set('', e instanceof TypeError ? 'Желі жоқ сияқты' : e.message);
    }
  }
  window.groowinVoice = {
    can: () => !!(window.AudioContext || window.webkitAudioContext),
    on: () => localStorage.getItem(KEY) === '1',
    turn(v) { try { localStorage.setItem(KEY, v ? '1' : '0'); } catch (e) {} if (v) unlock(); else stop(); },
    state: (k) => (key === k ? state : ''),
    speak, stop, unlock, plain, parts,
  };
})();
