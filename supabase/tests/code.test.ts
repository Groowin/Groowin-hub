import { assert, assertEquals } from "jsr:@std/assert@1";
for (const [k, v] of Object.entries({ GROOWIN_TEST: "1", SUPABASE_URL: "http://db.test", SUPABASE_SERVICE_ROLE_KEY: "x", MAESTRO_KEY: "m", GEMINI_API_KEY: "g", CODE_LEAD_MS: "30" })) Deno.env.set(k, v);
const { extract, handle, race } = await import("../functions/code/index.ts");
const J = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
const HTML = "<!doctype html>\n<html><head><title>Маятник</title></head><body>" + "<p>a</p>".repeat(30) + "<script>let a=1</script></body></html>";
const ID = "11111111-1111-4111-8111-111111111111";

async function run(b: unknown, o: { tok?: string; row?: any; ai?: (model: string) => Response | Promise<Response>; hits?: number } = {}) {
  const calls: { m: string; url: string; body: any }[] = [], real = globalThis.fetch;
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = String(input?.url ?? input), m = init?.method ?? "GET";
    let body: any = init?.body ? String(init.body) : ""; try { body = JSON.parse(body); } catch { /* мәтін */ }
    calls.push({ m, url, body });
    if (url.includes("/auth/v1/user")) return String(init.headers.Authorization).includes("good") ? J({ email: "t@t.t", identities: [] }) : J({}, 401);
    if (url.includes("/rest/v1/hub_access")) return J([{ email: "t@t.t" }]);
    if (url.includes("/rpc/maestro_hit")) return J(o.hits ?? 1);
    if (url.includes("/chat/completions")) return await (o.ai ?? (() => J({ choices: [{ message: { content: "TITLE: Маятник\n```html\n" + HTML + "\n```" }, finish_reason: "stop" }] })))(body.model);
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
Deno.test("жасау: кірмеген өтпейді, Nemotron бірінші, ойлауы шектелген, нәтиже сақталады", opt, async () => {
  assertEquals((await run({ op: "make", task: "маятник" }, { tok: "bad" })).status, 401);
  const r = await run({ op: "make", task: "маятник жаса", said: "маятник" });
  assertEquals([r.d.id, r.ai.length, /nemotron/.test(r.ai[0].body.model), r.ai[0].body.reasoning.effort], [ID, 1, true, "low"]);
  assertEquals([r.puts[0].status, r.puts[0].code, r.puts[0].title, r.puts[0].ver], ["done", HTML, "Маятник", 1]);
  assertEquals((await run({ op: "make", task: "маятник" }, { hits: 999 })).status, 429);
});
Deno.test("Nemotron үзіліп не құласа, қосалқысы жазады; бәрі құласа ескі код қалады", opt, async () => {
  const cut = (m: string) => /nemotron/.test(m) ? J({ choices: [{ message: { content: HTML }, finish_reason: "length" }] }) : J({ choices: [{ message: { content: HTML }, finish_reason: "stop" }] });
  const r = await run({ op: "make", task: "маятник" }, { ai: cut });
  assertEquals([r.puts[0].status, r.puts[0].model], ["done", "gemini-3.8-flash"]);
  const f = await run({ op: "fix", id: ID, error: "x is not defined" }, { row: row(), ai: () => J({ error: "x" }, 500) });
  assertEquals([f.puts[0].status, f.puts.at(-1).status, f.puts.at(-1).code], ["running", "done", undefined]);
  assert(f.puts.at(-1).error.length > 5);
});
Deno.test("баяу бірінші топ екіншісін бөгемейді", async () => {
  const mk = (model: string, ms: number) => () => new Promise<any>((r) => setTimeout(() => r({ text: "", model, cut: false }), ms));
  assertEquals((await race(mk("a", 200), mk("b", 10), 20)).model, "b");
  assertEquals((await race(mk("a", 5), mk("b", 1), 50)).model, "a");
  assertEquals((await race(() => Promise.reject(new Error("x")), mk("b", 1), 5000)).model, "b");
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
  const old = await run({ op: "get", id: ID }, { row: row({ status: "running", code: "", updated_at: new Date(Date.now() - 4e5).toISOString() }) });
  assertEquals(old.d.status, "error");
});
