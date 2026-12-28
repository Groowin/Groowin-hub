// deno test -A --node-modules-dir=none supabase/tests
import { assert, assertEquals } from "jsr:@std/assert@1";
import { cleanText, type Doc, hasNumber, numbers, readable, renumber, standalone, strangeNumbers, toFacts, verifyFacts } from "../functions/research/text.ts";
import { coolFor, llm, parseJson } from "../functions/_shared/llm.ts";

const doc = (n: number, text: string, title = "T" + n): Doc => ({ n, title, url: `https://s${n}.kz/`, text, score: 1 });

Deno.test("2ГИС мәзірі мен нүктелер тазаланады, дерек қалады", () => {
  const raw = "........................\nМаршрут\n\n# Улица Ескалиева, 60\n\nИнфо\n\nОтзывы\n\nИконка рубрики\n\nПоесть\n\nИконка рубрики\n\n​Коттедж​2 этажа\n* ПК-версия\nМы используем cookies подробнее\n5\n12 оценок";
  const t = cleanText(raw, 500);
  assert(!/Иконка|Маршрут|cookies|\.{4}/.test(t), t);
  assert(t.includes("Улица Ескалиева, 60") && t.includes("12 оценок"), t);
});

Deno.test("сандар: телефон, үй нөмірі, рейтинг; сілтеме нөмірі саналмайды", () => {
  assertEquals(numbers("Ескалиева, 107, тел. +7 (7112) 50-12-34, 4,8 балл [12]"), ["107", "77112501234", "4.8"]);
  assert(hasNumber("Тел: 8 7112 501234", "77112501234"));
  assert(!hasNumber("дом 1070", "107") && hasNumber("дом 107 2 этаж", "107") && hasNumber("от 12 500 тг", "12500"));
});

Deno.test("дереккөзде жоқ сан бар факт алынады, қате сілтеме түзетіледі", () => {
  const docs = [doc(1, "улица Ескалиева, дом 107"), doc(2, "Ескалиева 293, рейтинг 4.8")];
  const r = verifyFacts([
    { f: "Мекенжайы: Ескалиева, 107", s: [1] },
    { f: "Рейтингі 4,8", s: [1] }, // сілтемесі қате, дерек 2-де
    { f: "Оқушы саны 1450", s: [1] }, // ойдан шығарылған
    { f: "IT бағыты бар", s: [] }, // дереккөзсіз
  ], docs);
  assertEquals(r.ok, [{ f: "Мекенжайы: Ескалиева, 107", s: [1] }, { f: "Рейтингі 4,8", s: [2] }]);
  assertEquals(r.dropped.length, 2);
  assertEquals(strangeNumbers("Мекенжайы 107, 900 оқушы", "Ескалиева, 107"), ["900"]);
});

Deno.test("«жоқ» деген бос жолдар факт болып саналмайды", () => {
  assertEquals(toFacts([{ f: "Мекенжайы: Ескалиева 107\nТелефоны: жоқ\nРейтинг, баға: жоқ.\nСайты көрсетілмеген", s: [2, 2] }, { f: "Мекенжайы: Ескалиева 107", s: "3" }]), [{ f: "Мекенжайы: Ескалиева 107", s: [2] }]);
});

Deno.test("тек аталған дереккөздер қалады", () => {
  const r = renumber("А [3], Б [1; 3], қате [9].", [doc(1, ""), doc(2, ""), doc(3, "")]);
  assertEquals(r.reply, "А [1], Б [2, 1], қате.");
  assertEquals(r.sources.map((x) => x.url), ["https://s3.kz/", "https://s1.kz/"]);
});

Deno.test("«тағы ізде» алдыңғы сұраққа байланады", () => {
  const h = [{ role: "user", content: "Оралдағы IT лицей" }, { role: "assistant", content: "..." }, { role: "user", content: "Толығырақ айтшы" }];
  assertEquals(standalone("Тағы ізде", h), "Оралдағы IT лицей (Тағы ізде)");
  assertEquals(standalone("Алматыдағы ең жақсы кітапханалар қайсы", h), "Алматыдағы ең жақсы кітапханалар қайсы");
  assert(!readable("https://www.threads.net/@a") && readable("https://2gis.kz/uralsk"));
});

/* ---------- ЖИ қабаты: жалған провайдерлер ---------- */
const real = globalThis.fetch;
type R = { status: number; body: unknown };
async function withLlm(reply: (model: string, key: string, body: any) => R, run: () => Promise<void>) {
  for (const k of ["GEMINI_API_KEY", "GEMINI_API_KEY_2", "GROQ_API_KEY", "OPENROUTER_API_KEY"]) Deno.env.set(k, "k-" + k);
  globalThis.fetch = ((_u: string, o: any) => {
    const b = JSON.parse(o.body); const r = reply(b.model, o.headers.Authorization.replace("Bearer k-", ""), b);
    return Promise.resolve(new Response(JSON.stringify(r.body), { status: r.status }));
  }) as typeof fetch;
  try { await run(); } finally { globalThis.fetch = real; }
}
const ok = (t: string): R => ({ status: 200, body: { choices: [{ message: { content: t } }] } });
const msg = (n = 10) => [{ role: "user", content: "а".repeat(n) }];

Deno.test("Gemini-lite бос болмаса, келесі Gemini үлгісі жауап береді", () =>
  withLlm((m) => (m === "gemini-3.6-flash" ? ok("сәлем") : { status: 503, body: { error: "high demand" } }), async () => {
    const r = await llm({ tier: "chat", tag: "t", messages: msg(), maxTokens: 100 });
    assertEquals([r.text, r.model], ["сәлем", "gemini-3.6-flash"]);
  }));

Deno.test("бос емес бірінші үлгі тағы бір рет сұралады; prefer кезекті ауыстырады", async () => {
  const seen: string[] = [];
  await withLlm((m) => { seen.push(m); return seen.filter((x) => /lite/.test(x)).length > 1 ? ok("екінші реттен") : { status: 503, body: {} }; }, async () => {
    assertEquals((await llm({ tier: "chat", tag: "t", messages: msg(), maxTokens: 100, again: true })).text, "екінші реттен");
  });
  assertEquals(seen.filter((x) => /lite/.test(x)).length, 2);
  await withLlm(() => ok("г"), async () => assertEquals((await llm({ tier: "chat", tag: "t", messages: msg(), maxTokens: 100, prefer: "gemma" })).model, "gemma-4-31b-it"));
});

Deno.test("үлкен сұрау Groq-қа босқа жіберілмейді, бірақ басқасы қалмаса байқалады", async () => {
  const seen: string[] = [];
  await withLlm((m) => { seen.push(m); return m === "openai/gpt-oss-120b" ? ok("соңғы үміт") : { status: 500, body: {} }; }, async () => {
    const r = await llm({ tier: "fast", tag: "t", messages: msg(30000), maxTokens: 3000 });
    assertEquals(r.text, "соңғы үміт");
  });
  assert(seen.indexOf("openai/gpt-oss-120b") > seen.indexOf("gemini-3.8-flash"), seen.join());
});

Deno.test("пішімі қате JSON келесі үлгіге өтеді; бәрі құласа түсінікті қате", async () => {
  await withLlm((m) => (m === "openai/gpt-oss-120b" ? ok('{"facts":[]}') : ok("кешіріңіз")), async () => {
    const r = await llm({ tier: "critic", tag: "t", messages: msg(), maxTokens: 100, accept: (t) => Array.isArray(parseJson(t)?.facts) });
    assertEquals(parseJson(r.text), { facts: [] });
  });
  await withLlm(() => ({ status: 429, body: { error: "quota per day" } }), async () => {
    let e = ""; try { await llm({ tier: "chat", tag: "t", messages: msg(), maxTokens: 100 }); } catch (x) { e = (x as Error).message; }
    assert(e.includes("429"), e);
  });
  // Бәрі «суып» тұрса да, келесі сұрауда қайта байқайды (бұрын чат осы жерде тұрып қалатын)
  await withLlm(() => ok("оралды"), async () => { assertEquals((await llm({ tier: "chat", tag: "t", messages: msg(), maxTokens: 100 })).text, "оралды"); });
});

Deno.test("суыту уақыты", () => {
  assertEquals([coolFor(429, "free-models-per-day"), coolFor(429, "per minute"), coolFor(503, ""), coolFor(413, "")], [1800e3, 60e3, 20e3, 0]);
  assertEquals(parseJson('Міне: {"a":"\\\\(x\\\\)"} болды'), { a: "\\(x\\)" });
});
Deno.test("Groq жоқ құралды шақырып қателессе, бір рет қайталаймыз", async () => {
  let n = 0;
  await withLlm((m) => (/gpt-oss-120b/.test(m) ? (n++ ? ok("болды") : { status: 400, body: { error: { code: "tool_use_failed" } } }) : { status: 503, body: {} }), async () => {
    assertEquals([(await llm({ tier: "chat", tag: "t", messages: msg(), maxTokens: 100 })).text, n], ["болды", 2]);
  });
});
