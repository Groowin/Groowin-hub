// Екі функцияның сұраудан жауапқа дейінгі жолы: Supabase, Groowin аккаунты, ЖИ мен Tavily жалған
import { assert, assertEquals } from "jsr:@std/assert@1";
for (const [k, v] of Object.entries({ GROOWIN_TEST: "1", SUPABASE_URL: "http://db.test", SUPABASE_SERVICE_ROLE_KEY: "x", GEMINI_API_KEY: "g1", GEMINI_API_KEY_2: "g2", GROQ_API_KEY: "q", TAVILY_API_KEY: "t" })) Deno.env.set(k, v);
const maestro = (await import("../functions/maestro/index.ts"));
const research = (await import("../functions/research/index.ts"));
const DEV = "device-1234567890abcd", JOB = "11111111-2222-4333-8444-555555555555";
let job: any = null, llmDown = false, gemDown = false; const groq: any[] = [];
const real = globalThis.fetch;
const J = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
const say = (o: unknown) => J({ choices: [{ message: { content: typeof o === "string" ? o : JSON.stringify(o) }, finish_reason: "stop" }] });
globalThis.fetch = (async (input: any, init?: any) => {
  const url = String(input?.url ?? input), method = init?.method ?? input?.method ?? "GET";
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  if (url.includes("jsr.io") || url.startsWith("file:")) return real(input, init);
  if (url.includes("/auth/v1/user")) return String(init.headers.Authorization).includes("good") ? J({ email: "t@t.t", identities: [] }) : J({}, 401);
  if (url.includes("/rest/v1/hub_access")) return J([{ email: "t@t.t", role: "user" }]);
  if (url.includes("/rpc/maestro_hit")) return J(3);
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
