// Маэстроның код режимі (UNEM жобасы): сұрау бойынша тұтас бағдарлама жазады, өзгертеді, қатесін түзетеді.
// Бірінші жазушы — Gemini. Ол бос болмаса, бірден Nemotron жазады; кешіксе, екеуі қатар жүріп, бірінші дайын болғаны алынады.
// Синтаксисі бұзық код қабылданбайды (lint.ts), жазылғанын екінші айналым тексереді (review).
// Код чаттан бөлек, maestro_code кестесінде тұрады: чат синхроны ауырламайды, кез келген құрылғыдан ашылады.
// Жұмыс фонда жүреді: жазылып жатқаны (plan, draft) бірден көрінеді, ЖИ бос болмаса cron қайталайды (code_claim), дайын болса телефонға хабарлама барады.
// {op:"make", task, said, history} · {op:"edit", id, ask} · {op:"fix", id, error} · {op:"save", id, code} · {op:"undo", id} · {op:"get", id} · {op:"retry", id} (алғашқысы шықпаса)
// {op:"list"} — соңғы бағдарламалар · {op:"cancel", id} · {op:"ok", id} — іске қосылды, қатесі жоқ · {op:"tick"} — cron
import { CORS, db, json, member, over } from "../_shared/access.ts";
import { llm, type LlmOut, type Msg } from "../_shared/llm.ts";
import { language, prompt } from "../_shared/codejob.ts";
import { dress, GUIDE, strip } from "../_shared/kit.ts";
import { broken, lint } from "../_shared/lint.ts";
import { flush, later, notify, reset, TRIES } from "../_shared/notify.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;
const LIM_DAY = Number(Deno.env.get("CODE_LIMIT_DAY") ?? 80), KEEP = 100, MAX = 200_000;
/** Gemini-ге осынша уақыт береміз, сосын Nemotron қатар басталады */
export { language };
const LEAD = Number(Deno.env.get("CODE_LEAD_MS") ?? 20_000);

const RULES = `You are an expert creative front-end engineer. You write complete programs that run without errors on the first try. The user is a Kazakh physics teacher or student.

OUTPUT FORMAT (strict):
- First line: TITLE: <short program name in the user's language, max 5 words>
- Then PLAN: on its own line, followed by 3 to 5 lines starting with "- ". Each line is one short sentence (max 12 words) in the user's language about what you are building: layout, colours and style, the main animation, the controls. Plain words, no jargon.
- Then exactly one fenced code block and nothing else after it. No explanations.
- One self-contained HTML document in a \`\`\`html block, from <!doctype html> to </html>. Put all CSS and JS inline.
- Another language is allowed only when the message ends with a LANGUAGE line that names it. Then return one block in that language.
- USER'S OWN WORDS are the source of truth. TASK is an assistant's paraphrase and may be wrong or mistranslated: when they differ, follow the user's own words. Kazakh physics terms: "бірқалыпты қозғалыс" = uniform motion (constant velocity), "теңүдемелі / бірқалыпты үдемелі" = constant acceleration, "тербеліс" = oscillation.

ENVIRONMENT of the HTML program: a sandboxed iframe on an Android phone (WebView) or a desktop browser.
- The network is blocked: no CDN, external scripts, fonts, images, fetch or import. Draw graphics with canvas, SVG or CSS. Make sounds with WebAudio after a tap.
- For real 3D you may use the global THREE (three.js r188, already loaded, with THREE.OrbitControls). Never import it and never add a script tag for it. Use it only when 3D helps, otherwise use canvas 2D.
- alert, confirm, prompt, popups and navigation do not work: show messages inside the page. localStorage works only until the page is closed.

QUALITY:
- Works from 320 px phones to wide desktops: <meta name="viewport" content="width=device-width,initial-scale=1">, fluid layout, no horizontal scroll, canvas resized on window resize and scaled by devicePixelRatio (max 2).
- Touch and mouse through pointer events, plus keyboard where it makes sense. Buttons at least 44 px. Set touch-action: none on draggable or game canvases.
- Animate with requestAnimationFrame and a clamped time step (dt <= 0.05 s). Never write infinite or blocking loops.
- Physics must be correct: SI units, right formulas, stable integration (semi-implicit Euler or RK4), live values with units, sliders for the main parameters, start/pause and reset.
- Games: clear start, score, end and restart, playable by touch.
- The page has no LaTeX or Markdown renderer: never write $...$, \\frac, ** in visible text. Write formulas with HTML (<sub>, <sup>, ·, √, Δ), for example x = x<sub>0</sub> + v·t.
- On a phone the main canvas or game and the start button must be visible without scrolling. Put sliders and formulas below them.
- A moving object never leaves the picture: stop the run at the edge or shift the view with it.
- When a run ends, the start button must begin again from zero. Changing a slider updates the picture at once, and a moving object never jumps: either restart the run or integrate step by step.
- Offer only the controls that matter for this topic: every slider must visibly change the scene and the numbers. No mass slider in kinematics.
- Show the physics, not only a moving object: for motion leave marks at equal time intervals, draw the vectors, plot the graph next to it.
- All interface text in the user's language (Kazakh by default).
- Use getElementById only for ids that exist. Declare every variable before use. Guard against division by zero and NaN. Run the init code after the DOM is ready.
- Finish the whole program: no TODO, no placeholders, no "rest of the code". Prefer compact code, usually 150-450 lines.
Before answering, silently trace the code once from load to the first interaction and correct any mistake. Then look at it as a strict art director: is the scene rich and recognisable, are the colours from the palette, does anything overlap or leave the screen on a 360 px phone? Fix it before you answer.`;
const REVIEW = `You are a senior reviewer: a physics teacher, a native Kazakh editor and an art director in one. You get a program another developer has just written for the request below. Trace it line by line and correct everything you find:
1. Start, pause, reset, and start again after the run has ended: each must work, from zero after an end.
2. Changing each slider while it is running and while it is stopped: nothing jumps, breaks or stays stale. Remove controls that change nothing or do not belong to the topic.
3. Physics: right formulas, units, signs, axes. The graph's x axis is time when it plots x(t). Marks at equal time intervals are computed from time, not from distance.
4. At the smallest and largest slider values the object, vectors and labels stay inside the picture and do not cover each other.
5. Kazakh text: natural, correct grammar and school physics terms, no invented words. Rewrite awkward sentences.
6. Own CSS must not redefine .k-* classes: the kit already styles them.
7. The scene is rich and uses the kit well. Keep the design, improve it where it is weak.
Return the FULL corrected program in the same output format, even when little has changed.`;
const CHANGE = `You get a full program and a change request. Apply the change, keep everything else working and looking the same, and return the FULL updated program in the same output format.`;
const REPAIR = `You get a full program and the errors it produced when it ran. Find the root cause, fix it and every similar mistake, and return the FULL corrected program in the same output format. Do not remove features or simplify the design to hide the error.`;

/** Жауаптан атауын, тілін, кодын бөліп алады. Толық болмаса null */
export function extract(t: string): { title: string; lang: string; code: string } | null {
  const text = t.replace(/\r/g, "");
  const named = (text.match(/^\s*\**TITLE:\**\s*(.+)$/m)?.[1] || "").replace(/[*`<>]/g, "").trim().slice(0, 80);
  const doc = text.match(/(?:<!doctype html[^>]*>\s*)?<html[\s\S]*<\/html>/i)?.[0];
  if (doc) return doc.length < 150 ? null : { title: named || (doc.match(/<title>([^<]{1,80})/i)?.[1] || "").trim(), lang: "html", code: doc };
  if (/<!doctype html|<html/i.test(text)) return null; // соңы үзілген
  const blocks = [...text.matchAll(/```([\w+#-]*)[^\n]*\n([\s\S]*?)```/g)].sort((a, b) => b[2].length - a[2].length);
  if (!blocks.length) return null;
  const lang = blocks[0][1].toLowerCase() || "text", code = blocks[0][2].trim();
  if (code.length < 10) return null;
  // Тек <body> бөлігін не жалаң SVG/JS берсе де іске қосылатын бет жасаймыз
  const page = (body: string) => `<!doctype html>\n<html lang="kk">\n<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>\n<body>\n${body}\n</body>\n</html>`;
  if (lang === "html" || lang === "svg") return { title: named, lang: "html", code: page(code) };
  if (/^(js|javascript)$/.test(lang)) return { title: named, lang: "html", code: page(`<script>\n${code}\n</script>`) };
  return { title: named, lang: lang.replace(/[^a-z0-9+#-]/g, "").slice(0, 20), code };
}

/** Алдымен бірінші топ. LEAD ішінде дайын болмаса не құласа, екіншісі қатар басталады. Бірінші жарамды жауап алынады */
export async function race(first: () => Promise<LlmOut>, second: () => Promise<LlmOut>, lead: number): Promise<LlmOut> {
  const a = first();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wait = new Promise<void>((res) => { timer = setTimeout(res, lead); });
  const early = await Promise.race([a.then((x) => x, () => null), wait.then(() => null)]);
  clearTimeout(timer);
  if (early) return early;
  return await Promise.any([a, second()]);
}

export const planOf = (t: string) => (t.match(/^\s*\**PLAN:?\**:?\s*\n((?:\s*(?:[-•*]|\d+[.)])\s+[^\n]+\n)+)/m)?.[1] || "").split("\n").map((x) => x.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, "").replace(/[*`<>]/g, "").trim()).filter(Boolean).slice(0, 5).join("\n").slice(0, 700);

/** Үзілген жерінен жалғасын қосады: модель соңғы сөздерін қайталаса, қабаттасқаны алынады */
export function join(part: string, more: string): string {
  const m = more.replace(/^\s*```[\w-]*\n/, "");
  for (let k = Math.min(400, part.length, m.length); k >= 8; k--) if (part.endsWith(m.slice(0, k))) return part + m.slice(k);
  return part + m;
}
type Job = { n?: string; kind: "make" | "edit" | "fix"; user: string; lang?: string; part?: string };

async function write(job: Job, tries: number, onText: (t: string) => void): Promise<{ title: string; lang: string; code: string; model: string }> {
  const { kind, part } = job;
  // Дизайн жинағы тек HTML-ге: басқа тілде бет жоқ
  const sys = RULES + (!job.lang || job.lang === "html" ? "\n\n" + GUIDE : "") + (kind === "edit" ? "\n\n" + CHANGE : kind === "fix" ? "\n\n" + REPAIR : "");
  const messages: Msg[] = [{ role: "system", content: sys }, { role: "user", content: job.user }];
  if (part) messages.push({ role: "assistant", content: part }, { role: "user", content: "Your answer was cut off. Continue exactly from the next character. Output only the remaining text: no title, no plan, no opening fence, no repetition." });
  const full = (t: string) => (part ? join(part, t) : t);
  const good = (t: string) => { const e = extract(full(t)); return !!e && !(e.lang === "html" && broken(e.code)) && (e.lang === "html" || (job.lang ?? "") === "" || job.lang !== "html"); };
  const until = Date.now() + 90e3, ac = new AbortController();
  const got = ["", ""];
  const seen = (i: number) => (t: string) => { got[i] = t; if (t.length >= got[1 - i].length) onText(full(t)); };
  const base = { messages, maxTokens: 32000, temperature: kind === "fix" ? 0.1 : 0.3, whole: true, accept: good, until, effort: "low" as const, signal: ac.signal };
  const nem = () => llm({ ...base, tier: "code", tag: "code " + kind, each: 90e3, first: 40e3, idle: 20e3, onText: seen(0) });
  const alt = () => llm({ ...base, tier: "coder2", tag: "code2 " + kind, each: 80e3, first: 20e3, onText: seen(1) });
  let r: LlmOut;
  try {
    // Қайталағанда екеуі бірге басталады
    r = await race(alt, nem, tries ? 3e3 : LEAD).finally(() => ac.abort());
  } catch (e) {
    const best = full(got[0].length > got[1].length ? got[0] : got[1]);
    // Жартысы жазылып қалды: келесі айналым сол жерден жалғастырады (бір рет)
    if (!part && best.length > 2500 && /<html/i.test(best) && !extract(best)) throw Object.assign(new Error("үзілді, жалғасады"), { part: best.slice(0, MAX) });
    // Мықты үлгілер бос болмады: тезірегі жазады, бос қалғаннан жақсы
    r = await llm({ ...base, signal: undefined, until: Date.now() + 34e3, tier: "coder3", tag: "code3 " + kind, each: 30e3, first: 15e3, onText: (t) => onText(full(t)) });
  }
  return { ...extract(full(r.text))!, model: r.model };
}

type Out = { title: string; lang: string; code: string; model: string };
/** Екінші көз: жазылған бағдарламаны басқа айналым тексеріп, түзетеді. Ереже тапқан қателер (lint) тізіммен беріледі, қалса тағы бір рет. Үлгермесе не нашарласа, алдыңғысы қалады */
async function review(job: Job, was: Out, until: number): Promise<Out> {
  let now = was;
  for (let i = 0; i < 2 && until - Date.now() > 12e3; i++) {
    const code = strip(now.code), bugs = lint(code);
    if (!bugs.length && (i || job.kind !== "make")) break;
    const good = (t: string) => { const e = extract(t); return e?.lang === "html" && strip(e.code).length > code.length * 0.6 && !broken(e.code) && lint(e.code).length <= bugs.length; };
    try {
      const r = await llm({
        tier: "review", tag: "code review", maxTokens: 32000, temperature: 0.1, whole: true, accept: good, until, each: 45e3, first: 12e3, idle: 15e3, onText: () => {},
        messages: [{ role: "system", content: RULES + "\n\n" + GUIDE + "\n\n" + REVIEW }, { role: "user", content: `REQUEST:\n${job.kind === "make" ? job.user : "The program was just changed. Keep everything, only repair it."}\n\n${bugs.length ? "BUGS FOUND BY A CHECKER, all must be fixed:\n- " + bugs.join("\n- ") + "\n\n" : ""}PROGRAM:\n\`\`\`html\n${code}\n\`\`\`` }],
      });
      const e = extract(r.text)!;
      now = { ...e, title: e.title || was.title, model: was.model };
    } catch { break; }
  }
  return now;
}

const str = (x: unknown, n: number) => (typeof x === "string" ? x : "").trim().slice(0, n);
const pub = (r: any) => ({ id: r.id, title: r.title, lang: r.lang, code: r.code, status: r.status, error: r.error, model: r.model, ver: r.ver, undo: !!r.prev, ok: r.ok });
const BUSY = "ЖИ қызметтері қазір бос емес";

/** Бір айналым: жазады, шықпаса кезекке қояды */
async function step(row: any): Promise<void> {
  const T = () => db.from("maestro_code"), job = row.job as Job;
  // Адам тоқтатса не басқа тапсырма берсе (job.n ауысады), үстінен жазбаймыз
  const put = (ch: Record<string, unknown>) => T().update({ ...ch, updated_at: new Date().toISOString() }).eq("id", row.id).eq("status", "running").eq("job->>n", job.n ?? "").select("seen_at");
  let last = "", at = 0, wrote = Promise.resolve() as Promise<unknown>;
  const live = (t: string) => {
    last = t;
    if (Date.now() - at < 2500) return;
    at = Date.now();
    wrote = Promise.resolve(put({ draft: last.slice(0, MAX), plan: planOf(last) })).catch(() => {});
  };
  const beat = setInterval(() => { if (Date.now() - at > 14e3) { at = Date.now(); put({}).then(() => {}, () => {}); } }, 15e3);
  const say = async (seen: string | null | undefined, title: string, body: string) => {
    if (Date.now() - new Date(seen || 0).getTime() > 10e3) await notify(row.email, new Date(row.created_at).getTime(), title, body, "code-" + row.id);
  };
  try {
    if (row.tries >= TRIES) throw new Error("айналым бітті");
    const t0 = Date.now();
    let r = await write(job, row.tries, live);
    // Серверде бір айналымға ~150 с беріледі: уақыт қалса ғана тексеріледі
    if (r.lang === "html") r = await review(job, r, t0 + 138e3);
    clearInterval(beat); await wrote;
    // Түзету «алдыңғы нұсқаға» тимейді: онда соңғы істеп тұрған бағдарлама тұр
    const { data, error } = await put({
      status: "done", error: "", job: null, draft: "", ok: false, code: (r.lang === "html" ? dress(r.code) : r.code).slice(0, MAX), prev: job.kind === "fix" ? row.prev : row.code || null, lang: r.lang, model: r.model, ver: row.ver + 1,
      ...(planOf(last) ? { plan: planOf(last) } : {}), ...(job.kind === "make" && r.title ? { title: r.title } : {}),
    });
    if (error) throw new Error(error.message);
    if (data?.length) await say(data[0].seen_at, "Бағдарлама дайын", "Ашып, іске қосып көр");
  } catch (e) {
    clearInterval(beat); await wrote;
    console.log("code fail", job.kind, row.tries, String((e as Error).message || e).slice(0, 300), ((e as AggregateError).errors || []).map((x: Error) => x.message).join(" || ").slice(0, 400));
    const part = (e as any).part as string | undefined;
    if (row.tries + 1 < TRIES) {
      await put({ status: "wait", next_at: part ? new Date().toISOString() : later(row.tries), job: { ...job, part }, error: part ? "" : BUSY, ...(part ? {} : { draft: "" }) });
      return;
    }
    // Өзгерту шықпаса, бұрынғы код орнында қалады
    const { data } = await put({ status: row.code ? "done" : "error", job: null, draft: "", error: BUSY + ". Кейінірек қайта көр." });
    if (data?.length) await say(data[0].seen_at, "Бағдарлама жазылмады", "ЖИ қызметтері бос болмады. Ашып, қайта жібер");
  }
}
const spawn = (p: Promise<unknown>) => { if (typeof EdgeRuntime !== "undefined" && EdgeRuntime) { EdgeRuntime.waitUntil(p); return Promise.resolve(); } return p; };

export async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "POST керек" }, 405);
  let b: any;
  try { b = await req.json(); } catch { return json({ error: "JSON қате" }, 400); }
  if (b?.op === "tick") {
    // Кезегі келгенін ғана алады (code_claim), сондықтан кілт сұрамайды
    const { data, error } = await db.rpc("code_claim");
    if (error) console.log("code claim", error.message);
    await spawn(Promise.all([flush(), ...(data || []).map(step)]));
    return json({ ok: true, n: data?.length || 0 });
  }
  const email = await member((req.headers.get("x-hub-token") ?? "").trim());
  if (!email) return json({ error: "Код режимі тек Groowin-ге рұқсаты бар адамдарға ашық. Аккаунтқа кір.", signin: true }, 401);

  const T = () => db.from("maestro_code");
  const op = String(b?.op || "");
  let row: any = null;
  if (op === "list") {
    const { data } = await T().select("id,title,status,updated_at").eq("email", email).order("updated_at", { ascending: false }).limit(12);
    return json({ list: data || [] });
  }
  if (op !== "make") {
    if (!/^[0-9a-f-]{36}$/.test(String(b?.id || ""))) return json({ error: "Бағдарлама нөмірі қате" }, 400);
    row = (await T().select("*").eq("id", b.id).eq("email", email).maybeSingle()).data;
    if (!row) return json({ error: "Бағдарлама табылмады" }, 404);
  }
  const put = async (ch: Record<string, unknown>) => { const { error } = await T().update({ ...ch, updated_at: new Date().toISOString() }).eq("id", row.id); if (error) throw new Error(error.message); };
  const busy = row && /^(running|wait)$/.test(row.status);

  if (op === "get") {
    // light — күйін ғана сұрау; әйтпесе адам терезеге қарап отыр, хабарлама керек емес
    if (b.light) return json({ id: row.id, title: row.title, status: row.status, ver: row.ver });
    if (!busy) return json(pub(row));
    T().update({ seen_at: new Date().toISOString() }).eq("id", row.id).then(() => {}, () => {});
    return json({ id: row.id, title: row.title, status: row.status, ver: row.ver, plan: row.plan, draft: row.draft, kind: row.job?.kind, next_at: row.next_at, error: row.error, tries: row.tries });
  }
  if (op === "ok") { await T().update({ ok: true }).eq("id", row.id).eq("ver", Number(b.ver) || 0); return json({ ok: true }); }
  if (op === "cancel") {
    if (busy) await put({ status: row.code ? "done" : "error", job: null, draft: "", error: row.code ? "" : "Тоқтатылды" });
    return json(pub({ ...row, status: row.code ? "done" : "error", error: row.code ? "" : "Тоқтатылды" }));
  }
  if (busy) return json({ error: "Алдыңғы өзгеріс әлі жазылып жатыр" }, 409);
  if (op === "save") {
    const code = typeof b.code === "string" ? b.code.slice(0, MAX) : "";
    if (code.length < 5) return json({ error: "Код бос" }, 400);
    if (code !== row.code) await put({ code, prev: row.code, ver: row.ver + 1, error: "", ok: false });
    return json({ ok: true, ver: row.ver + (code !== row.code ? 1 : 0) });
  }
  if (op === "undo") {
    if (!row.prev) return json({ error: "Алдыңғы нұсқа жоқ" }, 400);
    await put({ code: row.prev, prev: row.code, ver: row.ver + 1, error: "" });
    return json(pub({ ...row, code: row.prev, prev: row.code, ver: row.ver + 1, error: "" }));
  }
  if (op === "retry" && row.code) return json(pub(row));
  if (!/^(make|edit|fix|retry)$/.test(op)) return json({ error: "Белгісіз әрекет" }, 400);

  const task = op === "retry" ? row.task : str(b.task, 3000), ask = str(b.ask, 2000), err = str(b.error, 2000);
  if (op === "make" || op === "retry" ? task.length < 3 : op === "edit" ? ask.length < 2 : err.length < 2) return json({ error: "Не істеу керек екенін жаз" }, 400);
  // Лимит бітсе де сұрау жоғалмайды: кезекке тұрып, лимит жаңарғанда жазылады
  let wait = "";
  try {
    if (await over("c:d:" + email, LIM_DAY)) {
      const { count } = await T().select("id", { count: "exact", head: true }).eq("email", email).eq("status", "wait");
      if (op === "fix" || (count ?? 0) >= 3) return json({ error: "Бүгінгі код лимиті бітті. Таңғы 05:00-де қайта толады.", limit: true }, 429);
      wait = reset();
    }
  }
  catch { return json({ error: "Лимит қызметі қолжетімсіз" }, 503); }

  const kind = (op === "retry" ? "make" : op) as "make" | "edit" | "fix";
  const lang = kind === "make" ? language(str(b.said, 2000) || task) : undefined;
  let user: string;
  if (kind === "make") user = prompt(task, str(b.said, 2000), b.history, lang!);
  else user = `PROGRAM (${row.lang}):\n\`\`\`${row.lang}\n${strip(row.code)}\n\`\`\`\n\n${kind === "edit" ? "CHANGE REQUEST:\n" + ask + (str(b.said, 2000) && str(b.said, 2000) !== ask ? "\n\nUSER'S OWN WORDS:\n" + str(b.said, 2000) : "") : "ERRORS:\n" + err}\n\nLANGUAGE: ${row.lang}`;
  const now = new Date().toISOString();
  const start = { job: { n: crypto.randomUUID(), kind, user, lang: lang ?? row.lang }, tries: 0, status: wait ? "wait" : "running", next_at: wait || null, error: wait ? "Бүгінгі код лимиті бітті" : "", draft: "", plan: "", seen_at: now, updated_at: now };
  const q = op === "make" ? T().insert({ email, task: str(b.said, 2000) || task, title: str(b.title, 80), ...start }) : T().update(start).eq("id", row.id);
  const { data, error } = await q.select("*").single();
  if (error || !data) { console.log("code save", error?.message); return json({ error: "Бағдарлама құрылмады. Қайта көр." }, 503); }
  if (op === "make") {
    T().select("id").eq("email", email).order("updated_at", { ascending: false }).range(KEEP, KEEP + 50)
      .then(({ data: old }: any) => (old?.length ? T().delete().in("id", old.map((x: any) => x.id)).then(() => {}) : null), () => {});
  }
  if (!wait) await spawn(step(data));
  return json({ id: data.id, status: data.status, ver: data.ver });
}
if (Deno.env.get("GROOWIN_TEST") !== "1") Deno.serve(handle);
