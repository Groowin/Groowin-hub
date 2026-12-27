// Маэстроның код режимі (UNEM жобасы): сұрау бойынша тұтас бағдарлама жазады, өзгертеді, қатесін түзетеді.
// Бірінші жазушы — Nemotron. Ол кешіксе не жарамсыз жауап берсе, күшті қосалқы үлгілер қатар іске қосылып, бірінші дайын болғаны алынады.
// Код чаттан бөлек, maestro_code кестесінде тұрады: чат синхроны ауырламайды, кез келген құрылғыдан ашылады.
// {op:"make", task, said, history} · {op:"edit", id, ask} · {op:"fix", id, error} · {op:"save", id, code} · {op:"undo", id} · {op:"get", id} · {op:"retry", id} (алғашқысы шықпаса)
import { CORS, db, json, member, over } from "../_shared/access.ts";
import { llm, type LlmOut, type Msg } from "../_shared/llm.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;
const LIM_DAY = Number(Deno.env.get("CODE_LIMIT_DAY") ?? 80), KEEP = 100, MAX = 200_000, STALE = 170e3;
/** Nemotron-ға осынша уақыт береміз, сосын қосалқысы қатар басталады */
const LEAD = Number(Deno.env.get("CODE_LEAD_MS") ?? 50_000);

const RULES = `You are an expert creative front-end engineer. You write complete programs that run without errors on the first try. The user is a Kazakh physics teacher or student.

OUTPUT FORMAT (strict):
- First line: TITLE: <short program name in the user's language, max 5 words>
- Then exactly one fenced code block and nothing else after it. No explanations.
- Default: one self-contained HTML document in a \`\`\`html block, from <!doctype html> to </html>. Put all CSS and JS inline.
- Only if the user explicitly asks for another language (Python, C++, Java, SQL, Arduino...), return one block in that language instead.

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
- Clean modern look, readable contrast, calm palette. All interface text in the user's language (Kazakh by default).
- Use getElementById only for ids that exist. Declare every variable before use. Guard against division by zero and NaN. Run the init code after the DOM is ready.
- Finish the whole program: no TODO, no placeholders, no "rest of the code". Prefer compact code, usually 150-450 lines.
Before answering, silently trace the code once from load to the first interaction and correct any mistake.`;
const CHANGE = `You get a full program and a change request. Apply the change, keep everything else working, and return the FULL updated program in the same output format.`;
const REPAIR = `You get a full program and the errors it produced when it ran. Find the root cause, fix it and every similar mistake, and return the FULL corrected program in the same output format. Do not remove features to hide the error.`;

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

async function write(kind: "make" | "edit" | "fix", messages: Msg[]): Promise<{ title: string; lang: string; code: string; model: string }> {
  const until = Date.now() + 135e3;
  const base = { messages, maxTokens: 32000, temperature: kind === "fix" ? 0.1 : 0.3, whole: true, accept: (t: string) => !!extract(t), until };
  const nem = () => llm({ ...base, tier: "code", tag: "code " + kind, effort: "low", each: 110e3 });
  const alt = () => llm({ ...base, tier: "coder2", tag: "code2 " + kind, effort: "low", each: 80e3 });
  // Қатені түзетуде қосалқы үлгілер мықтырақ, сондықтан олар бірінші
  const r = kind === "fix" ? await race(alt, nem, 60e3) : await race(nem, alt, LEAD);
  return { ...extract(r.text)!, model: r.model };
}

const str = (x: unknown, n: number) => (typeof x === "string" ? x : "").trim().slice(0, n);
const pub = (r: any) => ({ id: r.id, title: r.title, lang: r.lang, code: r.code, status: r.status, error: r.error, model: r.model, ver: r.ver, undo: !!r.prev });

export async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "POST керек" }, 405);
  let b: any;
  try { b = await req.json(); } catch { return json({ error: "JSON қате" }, 400); }
  const email = await member((req.headers.get("x-hub-token") ?? "").trim());
  if (!email) return json({ error: "Код режимі тек Groowin-ге рұқсаты бар адамдарға ашық. Аккаунтқа кір.", signin: true }, 401);

  const T = () => db.from("maestro_code");
  const op = String(b?.op || "");
  let row: any = null;
  if (op !== "make") {
    if (!/^[0-9a-f-]{36}$/.test(String(b?.id || ""))) return json({ error: "Бағдарлама нөмірі қате" }, 400);
    row = (await T().select("*").eq("id", b.id).eq("email", email).maybeSingle()).data;
    if (!row) return json({ error: "Бағдарлама табылмады" }, 404);
    // Сервер ортасынан тоқтап қалса, мәңгі «жазып жатыр» болмасын
    if (row.status === "running" && Date.now() - new Date(row.updated_at).getTime() > STALE) {
      row = { ...row, status: row.code ? "done" : "error", error: "Уақыт жетпеді. Қайта көр." };
      await T().update({ status: row.status, error: row.error }).eq("id", row.id).eq("status", "running");
    }
  }
  const put = async (ch: Record<string, unknown>) => { const { error } = await T().update({ ...ch, updated_at: new Date().toISOString() }).eq("id", row.id); if (error) throw new Error(error.message); };

  if (op === "get") return json(row.status === "running" ? { id: row.id, title: row.title, status: "running", ver: row.ver } : pub(row));
  if (row?.status === "running") return json({ error: "Алдыңғы өзгеріс әлі жазылып жатыр" }, 409);
  if (op === "save") {
    const code = typeof b.code === "string" ? b.code.slice(0, MAX) : "";
    if (code.length < 5) return json({ error: "Код бос" }, 400);
    if (code !== row.code) await put({ code, prev: row.code, ver: row.ver + 1, error: "" });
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
  try { if (await over("c:d:" + email, LIM_DAY)) return json({ error: "Бүгінгі код лимиті бітті. Таңғы 05:00-де қайта толады.", limit: true }, 429); }
  catch { return json({ error: "Лимит қызметі қолжетімсіз" }, 503); }

  const kind = (op === "retry" ? "make" : op) as "make" | "edit" | "fix";
  let user: string;
  if (op === "retry") {
    user = "TASK:\n" + task;
    await put({ status: "running", error: "" });
  } else if (kind === "make") {
    const said = str(b.said, 2000);
    const hist = (Array.isArray(b.history) ? b.history : []).filter((m: any) => typeof m?.content === "string").slice(-4).map((m: any) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content.slice(0, 700)}`).join("\n");
    user = `${hist ? `CONVERSATION BEFORE (context only):\n${hist}\n\n` : ""}TASK:\n${task}${said && said !== task ? `\n\nUSER'S OWN WORDS:\n${said}` : ""}`;
    const { data, error } = await T().insert({ email, task, title: str(b.title, 80), status: "running" }).select("*").single();
    if (error || !data) { console.log("code insert", error?.message); return json({ error: "Бағдарлама құрылмады. Қайта көр." }, 503); }
    row = data;
    T().select("id").eq("email", email).order("updated_at", { ascending: false }).range(KEEP, KEEP + 50)
      .then(({ data: old }: any) => (old?.length ? T().delete().in("id", old.map((x: any) => x.id)).then(() => {}) : null), () => {});
  } else {
    user = `PROGRAM (${row.lang}):\n\`\`\`${row.lang}\n${row.code}\n\`\`\`\n\n${kind === "edit" ? "CHANGE REQUEST:\n" + ask : "ERRORS:\n" + err}`;
    await put({ status: "running", error: "" });
  }
  const sys = RULES + (kind === "edit" ? "\n\n" + CHANGE : kind === "fix" ? "\n\n" + REPAIR : "");
  const work = write(kind, [{ role: "system", content: sys }, { role: "user", content: user }])
    .then((r) => put({ status: "done", error: "", code: r.code.slice(0, MAX), // Түзету «алдыңғы нұсқаға» тимейді: онда соңғы істеп тұрған бағдарлама тұр
      prev: kind === "fix" ? row.prev : row.code || null, lang: r.lang, model: r.model, ver: row.ver + 1, ...(kind === "make" && r.title ? { title: r.title } : {}) }))
    .catch((e) => {
      console.log("code fail", kind, String((e as Error).message || e).slice(0, 300), ((e as AggregateError).errors || []).map((x: Error) => x.message).join(" || ").slice(0, 400));
      // Өзгерту шықпаса, бұрынғы код орнында қалады
      return put({ status: row.code ? "done" : "error", error: "Код жазатын ЖИ қызметтері қазір бос емес. Бір-екі минуттан соң қайта көр." }).catch(() => {});
    });
  if (typeof EdgeRuntime !== "undefined" && EdgeRuntime) EdgeRuntime.waitUntil(work); else await work;
  return json({ id: row.id, status: "running", ver: row.ver });
}
if (Deno.env.get("GROOWIN_TEST") !== "1") Deno.serve(handle);
