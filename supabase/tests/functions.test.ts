// Екі функцияның сұраудан жауапқа дейінгі жолы: Supabase, Groowin аккаунты, ЖИ мен Tavily жалған
import { assert, assertEquals } from "jsr:@std/assert@1";
for (const [k, v] of Object.entries({ GROOWIN_TEST: "1", SUPABASE_URL: "http://db.test", SUPABASE_SERVICE_ROLE_KEY: "x", GEMINI_API_KEY: "g1", GEMINI_API_KEY_2: "g2", GROQ_API_KEY: "q", TAVILY_API_KEY: "t", MAESTRO_ACK_MS: "20" })) Deno.env.set(k, v);
const maestro = (await import("../functions/maestro/index.ts"));
const research = (await import("../functions/research/index.ts"));
const DEV = "device-1234567890abcd", JOB = "11111111-2222-4333-8444-555555555555";
let bare: any = null;
let rep: any = null, hits = 3, codeAct: any = null; const codes: any[] = []; const fcm: any[] = [];
let job: any = null, llmDown = false, gemDown = false; const groq: any[] = [];
const real = globalThis.fetch;
const J = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
const say = (o: unknown) => J({ choices: [{ message: { content: typeof o === "string" ? o : JSON.stringify(o) }, finish_reason: "stop" }] });
globalThis.fetch = (async (input: any, init?: any) => {
  const url = String(input?.url ?? input), method = init?.method ?? input?.method ?? "GET";
  const body = init?.body && !url.includes("oauth2") ? JSON.parse(String(init.body)) : null;
  if (url.includes("jsr.io") || url.startsWith("file:")) return real(input, init);
  if (url.includes("/auth/v1/user")) return String(init.headers.Authorization).includes("good") ? J({ email: "t@t.t", identities: [] }) : J({}, 401);
  if (url.includes("/rest/v1/hub_access")) return J([{ email: "t@t.t", role: "user" }]);
  if (url.includes("/rpc/maestro_hit")) return J(body.p_k.startsWith("m:d:") ? hits : 3);
  if (url.includes("/rpc/reply_claim")) { if (rep?.status !== "wait") return J([]); rep.status = "running"; rep.tries++; return J([{ ...rep }]); }
  if (url.includes("/rest/v1/maestro_replies")) {
    if (method === "POST") { rep = { tries: 0, ...body }; return new Response(null, { status: 201 }); }
    if (method === "HEAD") return new Response(null, { status: 200, headers: { "content-range": "*/0" } });
    if (method === "PATCH") { if (rep) Object.assign(rep, body); return new Headers(init.headers).get("prefer")?.includes("representation") ? J(rep ? [{ id: rep.id }] : []) : new Response(null, { status: 204 }); }
    const ok = rep && (!url.includes("status=") || url.includes(rep.status));
    if (method === "DELETE") { if (url.includes("created_at=lt")) return new Response(null, { status: 204 }); const x = ok ? [rep] : []; if (ok) rep = null; return J(x); }
    return J(ok ? [rep] : []);
  }
  if (url.includes("/rest/v1/maestro_code")) { if (method === "DELETE") { codes.pop(); return new Response(null, { status: 204 }); } codes.push(body); return J({ id: JOB }, 201); }
  if (url.includes("push_devices")) return J([{ id: "d1-aaaaaaaa", token: "tok" }]);
  if (url.includes("push_notes")) { fcm.push({ later: body }); return new Response(null, { status: 201 }); }
  if (url.includes("oauth2.googleapis.com")) return J({ access_token: "at" });
  if (url.includes("fcm.googleapis.com")) { fcm.push(body); return J({ name: "x" }); }
  if (url.includes("/rest/v1/maestro_jobs")) {
    if (method === "POST") { job = { id: JOB, status: "running", question: body.question, result: null, created_at: new Date().toISOString() }; return J({ id: JOB }, 201); }
    if (method === "PATCH") { Object.assign(job, body); return new Response(null, { status: 204 }); }
    if (method === "DELETE") return new Response(null, { status: 204 });
    return J(job ? [job] : []);
  }
  if (url.includes("tavily.com/search")) return J({ results: [{ title: "Ресми сайт", url: "https://it-lyceum.edu.kz/", content: "г. Уральск, улица Ескалиева, дом 107. Тел: 8 7112 50-12-34", score: 0.9 }, { title: "Threads", url: "https://www.threads.net/x", content: "Кіру керек болатын бет мәтіні", score: 0.9 }] });
  if (url.includes("tavily.com/extract")) return J({ results: [] });
  if (/generativelanguage|groq|openrouter/.test(url)) {
    if (llmDown || (gemDown && !/groq/.test(url))) return J({ error: "high demand" }, 503);
    if (/groq/.test(url)) groq.push(body);
    const s = body.messages[0].content;
    if (s.includes("Маэстросың: Groowin")) return say("Мекенжайы: Ескалиева, 107 [1]. Оқушысы 1450 [1].".replace(body.messages.length > 2 ? " Оқушысы 1450 [1]." : "~", ""));
    if (s.includes("жоспарлаушы")) return say({ topic: "Оралдағы IT лицей", queries: ["IT лицей Уральск", "site:instagram.com лицей"], kz: true });
    if (s.includes("PICK") || s.includes('"read"')) return say({ read: [1], queries: [] });
    if (s.includes("дерек жинаушы")) return say({ facts: [{ f: "Мекенжайы: Ескалиева, 107", s: [1] }, { f: "Оқушы саны 1450", s: [1] }] });
    if (s.includes("fact checker")) return say({ drop: [], conflicts: [], confidence: "high" });
    if (bare) return say(bare);
    if (codeAct) return say({ reply: "Жазамын", actions: [codeAct] });
    return say({ reply: "Сәлем!\\nФормула \\\\(E=mc^2\\\\)", actions: [], next: ["Тағы"] });
  }
  throw new Error("күтпеген сұрау: " + url);
}) as typeof fetch;
const req = (b: unknown, tok = "good") => new Request("http://f/", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + DEV, "x-hub-token": tok }, body: JSON.stringify(b) });
const o = { sanitizeOps: false, sanitizeResources: false };

Deno.test({ ...o, name: "чат: жауап, квота; кірмеген адамға 401", fn: async () => {
  const r = await maestro.handle(req({ messages: [{ role: "user", content: "сәлем" }] }));
  const d = await r.json();
  assertEquals([r.status, d.next[0], typeof d.quota.left], [200, "Тағы", "number"]);
  assert(d.reply.startsWith("Сәлем!"), d.reply);
  assertEquals((await maestro.handle(req({ messages: [{ role: "user", content: "a" }] }, "bad"))).status, 401);
} });
Deno.test({ ...o, name: "чат: модель тек әрекеттің өзін берсе, ол код болып көрінбейді", fn: async () => {
  bare = { do: "tool", name: "web_search", args: { query: "Олимп Орал баға" } };
  const d = await (await maestro.handle(req({ messages: [{ role: "user", content: "бағасын қара" }] }))).json();
  const x = bare; bare = null;
  assertEquals([d.actions, d.reply.includes("{")], [[x], false]);
} });
Deno.test({ ...o, name: "чат: ЖИ түгел құласа, себебі мен квота қайтады, келесі сұрау қайта істейді", fn: async () => {
  llmDown = true;
  const r = await maestro.handle(req({ messages: [{ role: "user", content: "сәлем" }] }));
  const d = await r.json();
  assertEquals([r.status, typeof d.quota.left], [503, "number"]);
  assert(d.detail.length >= 3 && d.error.includes("лимитің емес"));
  llmDown = false;
  assertEquals((await maestro.handle(req({ messages: [{ role: "user", content: "сәлем" }] }))).status, 200);
} });
Deno.test({ ...o, name: "чат: Gemini құласа, Groq қысқа сұраумен жауап береді", fn: async () => {
  gemDown = true; groq.length = 0;
  const r = await maestro.handle(req({ messages: [{ role: "user", content: "ескі ".repeat(400) }, { role: "assistant", content: "x" }, { role: "user", content: "Розанова кітабы бар ма" }], context: "Бүгін: сенбі\n\nЖОБАЛАР (id):\n" + "жоба ".repeat(3000) + "\n\nЕСІМДЕ:\n1. Физика мұғалімі" }));
  gemDown = false;
  assertEquals(r.status, 200);
  const b = groq[0], n = b.messages.reduce((k: number, m: any) => k + m.content.length, 0);
  assert(n / 2.2 + b.max_tokens < 8000, String(n));
  assert(b.messages[0].content.includes("Физика мұғалімі") && !b.messages[0].content.includes("жоба жоба") && b.messages.at(-1).content.includes("Розанова"));
} });
Deno.test({ ...o, name: "өтіп кеткен уақытқа ескерту қойылмайды, мәтіні де түзеледі", fn: () => {
  const now = Date.parse("2026-12-28T10:18:00Z"); // Оралда 15:18
  const f = (a: any, r = "Оны жоспарға қосып, сағат 13:00-де ескертемін.") => maestro.fixTime(r, [a], now);
  const a = f({ do: "remind", title: "Олимп", at: "2026-12-28 13:00", event: "" }, "Ас ішпей бару керек. Сағат 13:00-де ескертемін.");
  assertEquals([a.actions[0].at, a.reply], ["2026-12-29 13:00", "Ас ішпей бару керек. Бүгінгі 13:00 өтіп кетті, сондықтан ескертуді ертең 13:00 уақытына қойдым."]);
  assertEquals(f({ do: "remind", at: "2026-12-28T15:00", event: "15:40" }).actions[0].at, "2026-12-28 15:20");
  for (const at of ["2026-12-28 15:30", "2026-12-29 08:00", "жоқ", undefined]) { const x = { do: "remind", at }; assertEquals(f(x, "Жақсы."), { reply: "Жақсы.", actions: [x] }); }
  assertEquals(f({ do: "plan_add", due: "2026-12-27" }, "Жақсы.").reply, "Жақсы.");
  assertEquals(maestro.nowText(now), "2026-12-28 15:18, дүйсенбі");
} });
Deno.test({ ...o, name: "баға сұрағы танылады, құрал нәтижесінен кейін қайталанбайды", fn: () => {
  const w = (content: string) => maestro.wantsPrice([{ role: "user", content }]);
  for (const x of ["Оған натощак бару керек қо) бағасында қарау керек", "Рентген қанша тұрады?", "Олимп нешеде ашылады", "сколько стоит анализ", "Дәріхананың жұмыс уақыты"]) assert(w(x), x);
  for (const x of ["ҚҰРАЛ НӘТИЖЕСІ web_search: бағасы 3000", "оқушыны бағалау критерийі", "Ертең сабақ бар", "центр қайда"]) assert(!w(x), x);
} });
Deno.test({ ...o, name: "қиын сұрақты тану", fn: () => { assert(maestro.isHard("Мына есепті шеш", 20) && maestro.isHard("Неге аспан көк?", 20) && !maestro.isHard("Рақмет, жарайсың", 20)); } });
Deno.test({ ...o, name: "зерттеу: фондық тапсырма дайын болады, ойдан шыққан сан мен Threads жоқ", fn: async () => {
  const a = await (await research.handle(req({ question: "Оралдағы IT лицей туралы", bg: true }))).json();
  assertEquals(a, { job: JOB });
  const p = await (await research.handle(req({ poll: JOB }, ""))).json();
  assertEquals(p.status, "done");
  assert(p.result.reply.includes("107 [1]") && !p.result.reply.includes("1450"), p.result.reply);
  assertEquals(p.result.sources.map((x: any) => x.url), ["https://it-lyceum.edu.kz/"]);
  assert(!p.result.queries.join().includes("instagram"));
} });
Deno.test({ ...o, name: "зерттеу: тоқтап қалған тапсырма қатеге айналады", fn: async () => {
  job = { id: JOB, status: "running", question: "С", created_at: new Date(Date.now() - 300e3).toISOString() };
  const p = await (await research.handle(req({ poll: JOB }, ""))).json();
  assertEquals([p.status, job.status], ["error", "error"]);
} });
Deno.test({ ...o, name: "зерттеу: ЖИ құласа, қате түсінікті, шикі бет мәтіні шықпайды", fn: async () => {
  llmDown = true;
  const r = await research.runDeep("Оралдағы IT лицей", []);
  llmDown = false;
  assertEquals(r.status, 502);
  assert(String(r.body.error).includes("бос емес"));
} });

Deno.test("Маэстроның қысқа нұсқасы сұраққа сай зертхананы біледі", async () => {
  const { labs, small } = await import("../functions/maestro/index.ts");
  const src = Deno.readTextFileSync(new URL("../../search-index.js", import.meta.url));
  const pages = JSON.parse(src.slice(src.indexOf("[\n")).replace(/,\n\];\s*$/, "\n]")) as { title: string; hint: string; url: string }[];
  const ctx = "Бүгін: дүйсенбі.\n\nPhysicsLab ІШІНДЕГІ БЕТТЕР:\n" + pages.filter((p) => p.url.includes("#")).map((p) => `${p.title} | ${p.hint} | lab:${p.url.split("#")[1]}`).join("\n") + "\n\nЕСІМДЕ: ештеңе";
  const first = (q: string) => (labs(ctx, q)[0] || "").split("lab:")[1];
  for (const [q, id] of [["Ом заңы бойынша зертхана тап", "t8-1-1"], ["архимед күшін көрсетші", "archimedes"], ["маятниктің тербелісін түсіндір", "pendulum"], ["Кирхгоф заңдары", "circuits"], ["еркін түсуді ашшы", "fall"], ["фотоэффекттің зертханасы", "photon"]]) {
    if (first(q) !== id) throw new Error(`${q}: ${labs(ctx, q).join(" // ")}`);
  }
  if (labs(ctx, "сәлем, қалайсың?").length) throw new Error("жай сөзге зертхана шықпауы керек: " + labs(ctx, "сәлем, қалайсың?"));
  const s = small(ctx, [{ role: "user", content: "Архимед күші зертханасын аш" }]);
  if (!s[0].content.includes("lab:archimedes") || s[0].content.length > 5000) throw new Error("қысқа нұсқа: " + s[0].content.length);
});

const RID = "22222222-2222-4333-8444-555555555555", hi = [{ role: "user", content: "сәлем, құпия сөз" }];
const send = async (b: unknown) => await (await maestro.handle(req(b))).json();
Deno.test({ ...o, name: "кезек: жауапты клиент алса, хабарлама бармайды; алмаса, мәтінсіз хабарлама барады", fn: async () => {
  const pair = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
  Deno.env.set("FCM_KEY", JSON.stringify({ type: "service_account", project_id: "p1", client_email: "a@p1", private_key: "-----BEGIN PRIVATE KEY-----\n" + btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey)))) + "\n-----END PRIVATE KEY-----" }));
  const d = await send({ messages: hi, rid: RID });
  assert(d.reply.startsWith("Сәлем!") && d.quota);
  assertEquals((await send({ take: RID })).status, "done");
  await new Promise((r) => setTimeout(r, 60));
  assertEquals([fcm.length, (await send({ take: RID })).status], [0, "gone"]);
  await send({ messages: hi, rid: RID });
  await new Promise((r) => setTimeout(r, 120));
  assertEquals([fcm.length, fcm[0].message.notification.body, fcm[0].message.android.notification.channel_id], [1, "Жауабың дайын", "groowin_alarm"]);
  assert(!JSON.stringify(fcm).includes("құпия"));
} });
Deno.test({ ...o, name: "кезек: ЖИ бос болмаса сервер өзі қайталайды, лимит бітсе таңға қалады", fn: async () => {
  llmDown = true; fcm.length = 0; rep = null;
  const d = await send({ messages: hi, rid: RID });
  assertEquals([d.wait, rep.status, (await send({ take: RID })).status], [true, "wait", "wait"]);
  llmDown = false;
  assertEquals((await send({ op: "tick" })).n, 1);
  assertEquals([rep.status, fcm.length], ["done", 1]);
  const t = await send({ take: RID });
  assert(t.result.reply.startsWith("Сәлем!") && t.messages[0].content === hi[0].content);
  hits = 99999;
  const l = await send({ messages: hi, rid: RID });
  assertEquals([l.wait, l.limit, rep.status], [true, true, "wait"]);
  assertEquals(new Date(new Date(l.at).getTime() + 5 * 3600e3).toISOString().slice(11, 16), "05:02");
  assertEquals((await maestro.handle(req({ messages: hi }))).status, 429);
  hits = 3; rep = null;
} });
Deno.test({ ...o, name: "кезек: қосымша жабық болса, кодты сервер өзі бастайды", fn: async () => {
  codeAct = { do: "code", title: "Доп", task: "доп анимациясы", change: false }; fcm.length = 0; rep = null;
  const ask = [{ role: "user", content: "доп анимациясын жаса" }];
  await send({ messages: ask, rid: RID });
  await new Promise((r) => setTimeout(r, 120));
  assertEquals([codes.length, codes[0].status, codes[0].job.kind, codes[0].job.lang, fcm.length], [1, "wait", "make", "html", 0]);
  assertEquals([rep.result.actions[0].id, rep.result.actions[0].st], [JOB, "run"]);
  // Клиент жауапты бірден алса, сервер араласпайды
  codes.length = 0; rep = null;
  await send({ messages: ask, rid: RID }); await send({ take: RID });
  await new Promise((r) => setTimeout(r, 80));
  assertEquals([codes.length, fcm.length], [0, 0]);
  codeAct = null;
} });
Deno.test("түнде оятпайды", async () => {
  const { when } = await import("../functions/_shared/notify.ts");
  const kz = (s: string) => Date.parse(s + "+05:00");
  assertEquals(when(kz("2026-12-27T20:00"), kz("2026-12-28T02:00")), kz("2026-12-28T08:00"));
  assertEquals(when(kz("2026-12-27T20:00"), kz("2026-12-27T23:30")), kz("2026-12-28T08:00"));
  assertEquals(when(kz("2026-12-28T01:55"), kz("2026-12-28T02:00")), kz("2026-12-28T02:00"));
  assertEquals(when(kz("2026-12-27T10:00"), kz("2026-12-27T14:00")), kz("2026-12-27T14:00"));
});
