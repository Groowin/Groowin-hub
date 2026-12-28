import { assert, assertEquals } from "jsr:@std/assert@1";
for (const [k, v] of Object.entries({ GROOWIN_TEST: "1", SUPABASE_URL: "http://db.test", SUPABASE_SERVICE_ROLE_KEY: "x", MAESTRO_KEY: "m", GEMINI_API_KEY: "g" })) Deno.env.set(k, v);
const { extract, handle, join, language, planOf } = await import("../functions/code/index.ts");
const J = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
const HTML = "<!doctype html>\n<html><head><title>Маятник</title></head><body>" + "<p>a</p>".repeat(30) + "<script>let a=1</script></body></html>";
const ID = "11111111-1111-4111-8111-111111111111";

// Модель ағынмен (SSE) жауап береді: тесттегі JSON жауапты сол пішімге айналдырамыз
async function sse(r: Response): Promise<Response> {
  if (!r.ok) return r;
  const c = (await r.json()).choices[0], t = c.message.content, n = Math.ceil(t.length / 3) || 1;
  const parts = [0, 1, 2].map((i) => ({ choices: [{ delta: { content: t.slice(i * n, i * n + n) } }] }));
  return new Response([...parts, { choices: [{ delta: {}, finish_reason: c.finish_reason }] }].map((x) => "data: " + JSON.stringify(x) + "\n\n").join("") + "data: [DONE]\n\n");
}
async function run(b: unknown, o: { tok?: string; row?: any; ai?: (model: string) => Response | Promise<Response>; hits?: number; claim?: any[] } = {}) {
  const calls: { m: string; url: string; body: any }[] = [], real = globalThis.fetch;
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = String(input?.url ?? input), m = init?.method ?? "GET";
    let body: any = init?.body ? String(init.body) : ""; try { body = JSON.parse(body); } catch { /* мәтін */ }
    calls.push({ m, url, body });
    if (url.includes("/auth/v1/user")) return String(init.headers.Authorization).includes("good") ? J({ email: "t@t.t", identities: [] }) : J({}, 401);
    if (url.includes("/rest/v1/hub_access")) return J([{ email: "t@t.t" }]);
    if (url.includes("/rpc/maestro_hit")) return J(o.hits ?? 1);
    if (url.includes("/chat/completions")) return await sse(await (o.ai ?? (() => J({ choices: [{ message: { content: "TITLE: Маятник\n```html\n" + HTML + "\n```" }, finish_reason: "stop" }] })))(body.model));
    if (url.includes("/rpc/code_claim")) return J(o.claim ?? []);
    if (url.includes("/rpc/notes_claim") || url.includes("push_devices")) return J([]);
    if (url.includes("maestro_code") && m === "PATCH" && new Headers(init.headers).get("prefer")?.includes("representation")) {
      const x = { ...(o.row ?? o.claim?.[0] ?? { id: ID }), ...body };
      return J(new Headers(init.headers).get("accept")?.includes("pgrst.object") ? x : [x]);
    }
    if (url.includes("maestro_code") && m === "HEAD") return new Response(null, { status: 200, headers: { "content-range": "*/" + (o.hits === 1000 ? 3 : 0) } });
    if (url.includes("maestro_code") && m === "GET") return url.includes("offset") ? J([]) : J(o.row ? [o.row] : []);
    if (url.includes("maestro_code") && m === "POST") return J({ id: ID, ver: 0, code: "", ...body }, 201);
    return new Response(null, { status: 204 });
  }) as typeof fetch;
  try {
    const r = await handle(new Request("http://f/", { method: "POST", headers: { "x-hub-token": o.tok ?? "good" }, body: JSON.stringify(b) }));
    const puts = calls.filter((c) => c.m === "PATCH").map((c) => c.body);
    return { status: r.status, d: await r.json(), calls, puts, ai: calls.filter((c) => c.url.includes("/chat/")) };
  } finally { globalThis.fetch = real; }
}
const opt = { sanitizeOps: false, sanitizeResources: false };
const row = (x = {}) => ({ id: ID, email: "t@t.t", title: "A", task: "t", lang: "html", code: HTML, prev: null, status: "done", error: "", model: "m", ver: 3, updated_at: new Date().toISOString(), ...x });

Deno.test("жауаптан код алынады, үзілгені алынбайды", () => {
  const e = extract("TITLE: Маятник\n```html\n" + HTML + "\n```\nсәттілік");
  assertEquals([e!.title, e!.lang, e!.code], ["Маятник", "html", HTML]);
  assertEquals(extract("```html\n" + HTML.slice(0, 200)), null);
  assertEquals(extract("кешіріңіз"), null);
  assertEquals(extract("```python\nprint('сәлем')\n```")!.lang, "python");
  assert(/<script>\nlet a = 1;/.test(extract("```js\nlet a = 1; a++;\n```")!.code));
});
Deno.test("жасау: кірмеген өтпейді, Gemini бірінші, ол бос болмаса Nemotron (ойлауы өшірілген), нәтиже сақталады", opt, async () => {
  assertEquals((await run({ op: "make", task: "маятник" }, { tok: "bad" })).status, 401);
  const r = await run({ op: "make", task: "маятник жаса", said: "маятник" });
  assertEquals([r.d.id, r.ai.length, r.ai[0].body.model], [ID, 2, "gemini-3.6-flash"]);
  const nem = await run({ op: "make", task: "маятник" }, { ai: (m) => /nemotron/.test(m) ? J({ choices: [{ message: { content: HTML }, finish_reason: "stop" }] }) : J({}, 503) }), nb = nem.ai.find((x) => /nemotron/.test(x.body.model))!.body;
  assertEquals([nb.reasoning.enabled, /nemotron/.test(nem.puts.at(-1).model)], [false, true]);
  const p = r.puts.at(-1);
  assertEquals([p.status, p.code, p.title, p.ver, p.job], ["done", HTML, "Маятник", 1, null]);
  assert(r.ai[0].body.stream && r.ai[0].body.messages[1].content.endsWith("LANGUAGE: html"));
  // Лимит бітсе, сұрау кезекке тұрады; кезек толса ғана бас тартады
  const w = await run({ op: "make", task: "маятник" }, { hits: 999 }), ins = w.calls.find((c) => c.m === "POST" && c.url.includes("maestro_code"))!.body;
  assertEquals([w.status, w.d.status, w.ai.length, ins.status, new Date(ins.next_at).getTime() > Date.now()], [200, "wait", 0, "wait", true]);
  assertEquals((await run({ op: "make", task: "маятник" }, { hits: 1000 })).status, 429);
});
Deno.test("Gemini үзіліп не құласа, қосалқысы жазады; бәрі құласа ескі код қалады", opt, async () => {
  const cut = (m: string) => /gemini/.test(m) ? J({ choices: [{ message: { content: HTML }, finish_reason: "length" }] }) : J({ choices: [{ message: { content: HTML }, finish_reason: "stop" }] });
  const r = await run({ op: "make", task: "маятник" }, { ai: cut });
  assertEquals([r.puts.at(-1).status, /nemotron|glm/.test(r.puts.at(-1).model)], ["done", true]);
  const f = await run({ op: "fix", id: ID, error: "x is not defined" }, { row: row(), ai: () => J({ error: "x" }, 500) });
  // ЖИ түгел бос болмаса, жұмыс кезекке тұрады, код өзгермейді
  assertEquals([f.puts[0].status, f.puts.at(-1).status, f.puts.at(-1).code, f.puts.at(-1).job.kind], ["running", "wait", undefined, "fix"]);
  // Соңғы айналымда да шықпаса, бұрынғы код орнында қалады
  const z = await run({ op: "tick" }, { claim: [row({ status: "running", tries: 15, job: { kind: "edit", user: "x" } })], ai: () => J({ error: "x" }, 500) });
  assertEquals([z.d.n, z.puts.at(-1).status, z.puts.at(-1).code, z.puts.at(-1).job], [1, "done", undefined, null]);
});
Deno.test("өзгерту, сақтау, қайтару, бөгде бағдарлама", opt, async () => {
  const e = await run({ op: "edit", id: ID, ask: "түсін қызыл қыл" }, { row: row() });
  assert(e.ai[0].body.messages[1].content.includes(HTML) && e.ai[0].body.messages[1].content.includes("қызыл"));
  assertEquals([e.puts.at(-1).prev, e.puts.at(-1).ver, e.puts.at(-1).title], [HTML, 4, undefined]);
  assertEquals((await run({ op: "fix", id: ID, error: "x is not defined" }, { row: row({ prev: "ескі" }) })).puts.at(-1).prev, "ескі");
  assertEquals((await run({ op: "edit", id: ID, ask: "түсі" }, { row: row({ status: "running" }) })).status, 409);
  assertEquals((await run({ op: "get", id: ID })).status, 404);
  assertEquals((await run({ op: "get", id: "x" })).status, 400);
  const s = await run({ op: "save", id: ID, code: "<html>жаңа</html>" }, { row: row() });
  assertEquals([s.d.ver, s.puts[0].prev], [4, HTML]);
  const u = await run({ op: "undo", id: ID }, { row: row({ prev: "ескі" }) });
  assertEquals([u.d.code, u.d.undo], ["ескі", true]);
  const c = await run({ op: "cancel", id: ID }, { row: row({ status: "wait", code: "", job: { kind: "make", user: "x" } }) });
  assertEquals([c.puts[0].status, c.puts[0].job, c.d.status], ["error", null, "error"]);
  const g = await run({ op: "get", id: ID }, { row: row({ status: "running", draft: "<ht", plan: "көк фон" }) });
  assertEquals([g.d.status, g.d.draft, g.d.plan, g.d.code], ["running", "<ht", "көк фон", undefined]);
});

Deno.test("өшіру: тек иесінің жазбасы, бөтен не жоқ нөмір 404", opt, async () => {
  const d = await run({ op: "del", id: ID }, { row: row() }), c = d.calls.find((x) => x.m === "DELETE")!;
  assertEquals(d.d, { ok: true });
  assert(c.url.includes("id=eq." + ID) && c.url.includes("email=eq."));
  const no = await run({ op: "del", id: ID }, {});
  assert(!no.calls.some((x) => x.m === "DELETE") && !!no.d.error);
});

Deno.test("үзілген жерінен жалғасады, тіл мен жоспар танылады", opt, async () => {
  assertEquals(join("a = 1;", " b = 2;"), "a = 1; b = 2;");
  assertEquals(join("function draw() { ctx", "```html\nfunction draw() { ctx.fill() }"), "function draw() { ctx.fill() }");
  assertEquals([language("пайтон кодын жаз"), language("javascript ойын"), language("маятник жаса"), language("Arduino скетч"), language("пайтонсыз анимация жаса"), language("пайтон емес, өзің жаса"), language("python-мен емес html-де")], ["python", "html", "html", "arduino", "html", "html", "html"]);
  assertEquals(planOf("TITLE: A\nPLAN:\n- Көк фон\n- Доп **оңға** жүреді\n\n```html\n"), "Көк фон\nДоп оңға жүреді");
  const half = "TITLE: Доп\n```html\n<!doctype html><html><body>" + "<p>үзік</p>".repeat(400), job = { kind: "make", user: "x", lang: "html" };
  const a = await run({ op: "tick" }, { claim: [row({ status: "running", code: "", tries: 1, job })], ai: () => J({ choices: [{ message: { content: half }, finish_reason: "length" }] }) });
  assertEquals([a.puts.at(-1).status, a.puts.at(-1).job.part], ["wait", half]);
  const b = await run({ op: "tick" }, { claim: [row({ status: "running", code: "", tries: 2, job: { ...job, part: half } })], ai: () => J({ choices: [{ message: { content: "<p>соңы</p></body></html>\n```" }, finish_reason: "stop" }] }) });
  assertEquals([b.puts.at(-1).status, b.puts.at(-1).code.endsWith("<p>соңы</p></body></html>"), b.ai[0].body.messages.length], ["done", true, 4]);
  // Python сұралмаса, қабылданбайды
  const py = await run({ op: "make", task: "маятник" }, { ai: () => J({ choices: [{ message: { content: "```python\nprint('сәлем')\n```" }, finish_reason: "stop" }] }) });
  assertEquals(py.puts.at(-1).status, "wait");
});

Deno.test("дизайн жинағы: қолданса ғана қосылады, қайталанбайды, модельге қайта жіберілмейді, тек HTML-де", opt, async () => {
  const { dress, GUIDE, strip } = await import("../functions/_shared/kit.ts");
  const page = HTML.replace("<body>", '<body class="k-app">'), full = dress(page);
  assert(full.length > page.length + 5000 && full.startsWith("<!doctype html>\n<html><head><style data-kit>"));
  assertEquals([strip(full), dress(full), dress(HTML)], [page, full, HTML]);
  assertEquals(full.split("\n").length, page.split("\n").length); // қате жолының нөмірі ауыспайды
  assert(dress("<!doctype html><html><head></head><body><script>K.loop(f)</script></body></html>").includes("data-kit"));
  // Нұсқаудағы үлгі мен кітапхана синтаксисі дұрыс
  const js = [...full.matchAll(/<script data-kit>([\s\S]*?)<\/script>/g)][0][1];
  new Function(js); new Function(GUIDE.match(/<script>([\s\S]*?)<\/script>/)![1]);
  for (const f of new Set([...GUIDE.matchAll(/\bK\.([a-z]+)\(/g)].map((m) => m[1]))) assert(js.includes(`K.${f}=function`), f);

  const ans = (c: string, l = "html") => () => J({ choices: [{ message: { content: "TITLE: Маятник\n```" + l + "\n" + c + "\n```" }, finish_reason: "stop" }] });
  const m = await run({ op: "make", task: "маятник жаса", said: "маятник" }, { ai: ans(page) });
  assertEquals(m.puts.at(-1).code, full);
  assert(m.ai[0].body.messages[0].content.includes("DESIGN KIT"));
  const e = await run({ op: "edit", id: ID, ask: "қызыл қыл" }, { row: row({ code: full }), ai: ans(page) });
  assert(!e.ai[0].body.messages[1].content.includes("data-kit") && e.puts.at(-1).code === full);
  const p = await run({ op: "make", task: "сұрыптау", said: "пайтонда сұрыптау жаз" }, { ai: ans("print('k')\nprint(1)", "python") });
  assert(!p.ai[0].body.messages[0].content.includes("DESIGN KIT") && !p.puts.at(-1).code.includes("data-kit"));
});

Deno.test("тексеру айналымы: түзетілгені алынады, қысқарып кеткені не қатесі алынбайды", opt, async () => {
  const make = (rev: () => Response) => { let n = 0; return run({ op: "make", task: "маятник жаса" }, { ai: () => n++ ? rev() : J({ choices: [{ message: { content: "TITLE: Маятник\n```html\n" + HTML + "\n```" }, finish_reason: "stop" }] }) }); };
  const say = (c: string) => () => J({ choices: [{ message: { content: "```html\n" + c + "\n```" }, finish_reason: "stop" }] });
  const a = await make(say(HTML.replace("let a=1", "let a=2")));
  assert(a.puts.at(-1).code.includes("let a=2") && a.puts.at(-1).title === "Маятник" && a.ai[1].body.messages[0].content.includes("senior reviewer"));
  assertEquals((await make(say(HTML.replace(/<p>a<\/p>/g, "")))).puts.at(-1).code, HTML);
  const c = await make(() => J({ error: "x" }, 500));
  assertEquals([c.puts.at(-1).status, c.puts.at(-1).code], ["done", HTML]);
});

Deno.test("lint: ЖИ нақты жіберген қателерді ұстайды, дұрыс кодқа тиіспейді", opt, async () => {
  const { broken, lint } = await import("../functions/_shared/lint.ts");
  const { GUIDE } = await import("../functions/_shared/kit.ts");
  const ex = GUIDE.match(/```html\n([\s\S]*?)```/)![1], doc = (js: string, body = '<button id="go">Бастау</button>') => HTML.replace("<body>", "<body>" + body).replace("let a=1", js);
  assertEquals([broken(ex), lint(ex), lint(HTML)], ["", [], []]);
  assert(broken(doc("const L={a:[2..9]}")) && /syntax/.test(lint(doc("let let=1;;("))[0]));
  assert(/never started/.test(lint(doc("const loop=K.loop(dt=>{});document.getElementById('go').onclick=()=>{}"))[0]));
  assertEquals(lint(doc("const loop=K.loop(dt=>{});document.getElementById('go').onclick=()=>loop.toggle()")), []);
  assert(/"nope"/.test(lint(doc("const $=id=>document.getElementById(id);$('go').onclick=1;$('nope').onclick=2"))[0]));
  assertEquals(lint(doc("document.body.innerHTML+=[1,2].map(i=>`<b id=\"c-${i}\">`);document.getElementById('c-1')")), []);
  assert(/slider "m"/.test(lint(doc("K.ranges()", '<input type="range" id="m">'))[0]) && /K\.boom/.test(lint(doc("K.boom(1)"))[0]));
  assert(/K\.planets/.test(lint(doc("const p=[{name:'Юпитер',a:2.5}]"))[0]));
  assertEquals(lint(doc("K.planets.forEach(p=>K.orbit(p.a,34,150));const n='Юпитер',o={r:4}")), []);
  assertEquals(lint(doc("m.oninput=()=>1", '<input type="range" id="m">')), []);
  // Синтаксисі бұзық жауап қабылданбайды, қалған қате түзетушіге тізіммен барады
  const bad = doc("const loop=K.loop(dt=>{})"), ok = doc("const loop=K.loop(dt=>{});loop.start()");
  const ans = (c: string) => J({ choices: [{ message: { content: "```html\n" + c + "\n```" }, finish_reason: "stop" }] });
  let n = 0;
  const r = await run({ op: "make", task: "маятник" }, { ai: () => ans([doc("let let=("), bad, ok][Math.min(n++, 2)]) });
  assert(r.ai.some((x) => /BUGS FOUND[\s\S]*never started/.test(x.body.messages[1].content)) && r.puts.at(-1).code.includes("loop.start()"));
});
