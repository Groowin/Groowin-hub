import { assertEquals } from "jsr:@std/assert@1";
for (const [k, v] of Object.entries({ GROOWIN_TEST: "1", SUPABASE_URL: "http://db.test", SUPABASE_SERVICE_ROLE_KEY: "x", GEMINI_API_KEY: "g", GEMINI_API_KEY_2: "h" })) Deno.env.set(k, v);
const { handle, wav } = await import("../functions/voice/index.ts");
const J = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
async function run(b: unknown, tok: string, ai: (n: number) => Response, hits = 1) {
  const real = globalThis.fetch, ask: any[] = [];
  globalThis.fetch = (async (i: any, init?: any) => {
    const url = String(i?.url ?? i);
    if (url.includes("/auth/v1/user")) return String(init.headers.Authorization).includes("good") ? J({ email: "t@t.t" }) : J({}, 401);
    if (url.includes("hub_access")) return J([{ email: "t@t.t" }]);
    if (url.includes("maestro_hit")) return J(hits);
    ask.push({ url, body: JSON.parse(init.body) });
    return ai(ask.length);
  }) as typeof fetch;
  try { const r = await handle(new Request("http://f/", { method: "POST", headers: { "x-hub-token": tok }, body: JSON.stringify(b) })); return { status: r.status, type: r.headers.get("content-type"), body: new Uint8Array(await r.arrayBuffer()), ask }; }
  finally { globalThis.fetch = real; }
}
const opt = { sanitizeOps: false, sanitizeResources: false };
Deno.test("WAV басы қосылады, дайыны өзгермейді", () => {
  const w = wav(new Uint8Array(100));
  assertEquals([w.length, new DataView(w.buffer).getUint32(24, true), new DataView(w.buffer).getUint32(40, true)], [144, 24000, 100]);
  assertEquals(wav(w), w);
});
Deno.test("дауыс: рұқсат, лимит, қосалқы кілт, стиль мәтінге араласпайды", opt, async () => {
  const good = J.bind(null, { candidates: [{ content: { parts: [{ inlineData: { mimeType: "audio/l16;rate=24000", data: btoa("\0\0\0\0") } }] } }] });
  assertEquals((await run({ text: "Сәлем" }, "bad", () => good())).status, 401);
  assertEquals((await run({ text: "Сәлем" }, "good", () => good(), 500)).status, 429);
  assertEquals((await run({ text: " ** " }, "good", () => good())).status, 400);
  const r = await run({ text: "Сәлем, <b>Алмас</b>" }, "good", (n) => (n === 1 ? J({ error: "x" }, 503) : good()));
  assertEquals([r.status, r.type, r.body.length, r.ask.length], [200, "audio/wav", 48, 2]);
  const p = r.ask[1].body.contents[0].parts[0];
  assertEquals([p.text, typeof p.speechMetadata.style], ["Сәлем, b Алмас /b", "string"]);
});
