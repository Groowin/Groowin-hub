import { assert, assertEquals } from "jsr:@std/assert@1";
for (const [k, v] of Object.entries({ GROOWIN_TEST: "1", SUPABASE_URL: "http://db.test", SUPABASE_SERVICE_ROLE_KEY: "x" })) Deno.env.set(k, v);
const { handle, parseKey } = await import("../functions/push/index.ts");
const J = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
const pair = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
const pem = "-----BEGIN PRIVATE KEY-----\n" + btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey)))) + "\n-----END PRIVATE KEY-----\n";
const KEY = JSON.stringify({ type: "service_account", project_id: "p1", client_email: "a@p1", private_key: pem });

async function run(b: unknown, o: { tok?: string; claim?: unknown[]; fcm?: () => Response; known?: boolean } = {}) {
  const calls: { m: string; url: string; body: any }[] = [], real = globalThis.fetch;
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = String(input?.url ?? input), m = init?.method ?? "GET", raw = init?.body ? String(init.body) : "";
    if (url.includes("jsr.io") || url.startsWith("file:")) return real(input, init);
    let body: any = raw; try { body = JSON.parse(raw); } catch { /* форма */ }
    calls.push({ m, url, body });
    if (url.includes("/auth/v1/user")) return String(init.headers.Authorization).includes("good") ? J({ email: "t@t.t", identities: [] }) : J({}, 401);
    if (url.includes("/rest/v1/hub_access")) return J([{ email: "t@t.t" }]);
    if (url.includes("/rpc/push_claim")) return J(o.claim || []);
    if (url.includes("oauth2.googleapis.com")) {
      const [h, p, s] = new URLSearchParams(raw).get("assertion")!.split(".");
      const sig = Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
      assert(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", pair.publicKey, sig, new TextEncoder().encode(h + "." + p)), "қолтаңба");
      return J({ access_token: "at" });
    }
    if (url.includes("fcm.googleapis.com")) return o.fcm ? o.fcm() : J({ name: "x" });
    if (m === "GET" && url.includes("push_devices")) return J(url.includes("key_hash") && o.known !== false ? [{ id: "d1" }] : []);
    return new Response(null, { status: 204 });
  }) as typeof fetch;
  try {
    const r = await handle(new Request("http://f/", { method: "POST", headers: { "x-hub-token": o.tok ?? "" }, body: JSON.stringify(b) }));
    return { status: r.status, d: await r.json(), calls, fcm: calls.filter((c) => c.url.includes("fcm.g")) };
  } finally { globalThis.fetch = real; }
}
const opt = { sanitizeOps: false, sanitizeResources: false };
const row = [{ device: "d1-aaaaaaaa", token: "tok", tries: 0 }];

Deno.test("тіркеу: кірмегенге кілт берілмейді, базада тек хэш", opt, async () => {
  assertEquals((await run({ op: "register" }, { tok: "bad" })).status, 401);
  const r = await run({ op: "register" }, { tok: "good" });
  assert(/^[0-9a-f]{64}$/.test(r.d.key));
  const ins = r.calls.find((c) => c.m === "POST" && c.url.includes("push_devices"))!;
  assert(ins.body.key_hash !== r.d.key && !JSON.stringify(ins.body).includes(r.d.key));
});
Deno.test("уақыттар: бөтен кілт өтпейді, өткені мен қайталанғаны алынады", opt, async () => {
  const key = "a".repeat(64), token = "abc:DEF_123-456.789xyz", now = Date.now();
  assertEquals((await run({ op: "due", key: "x", token, times: [] })).status, 401);
  assertEquals((await run({ op: "due", key, token, times: [] }, { known: false })).status, 401);
  assertEquals((await run({ op: "due", key, token: "қысқа", times: [] })).status, 400);
  const r = await run({ op: "due", key, token, times: [now + 9e5, now + 6e4, now + 6e4, now - 9e6, "x", null] });
  assertEquals(r.d, { ok: true, n: 2 });
  assertEquals(r.calls.find((c) => c.url.includes("push_set"))!.body.p_times, [new Date(now + 6e4).toISOString(), new Date(now + 9e5).toISOString()]);
});
Deno.test("tick: мәтінсіз, жоғары басымдықпен жібереді", opt, async () => {
  Deno.env.set("FCM_KEY", KEY);
  const r = await run({ op: "tick" }, { claim: row });
  assertEquals(r.d, { ok: true });
  assertEquals(r.fcm.length, 1);
  assertEquals(r.fcm[0].body, { message: { token: "tok", data: { wake: "1" }, android: { priority: "HIGH", ttl: "86400s", collapse_key: "wake" } } });
});
Deno.test("tick: өлі токен өшеді, уақытша қате қайталанады, шегінен аспайды", opt, async () => {
  Deno.env.set("FCM_KEY", KEY);
  const dead = await run({ op: "tick" }, { claim: row, fcm: () => J({ error: { status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } }, 404) });
  assertEquals(dead.calls.find((c) => c.m === "PATCH")!.body, { token: null });
  const down = await run({ op: "tick" }, { claim: row, fcm: () => J({ error: { status: "UNAVAILABLE" } }, 503) });
  assertEquals(down.calls.find((c) => c.url.includes("push_due"))!.body.tries, 1);
  const end = await run({ op: "tick" }, { claim: [{ ...row[0], tries: 3 }], fcm: () => J({}, 503) });
  assert(!end.calls.some((c) => c.url.includes("push_due")));
});
Deno.test("FCM_KEY қате болса, құламайды әрі мазмұнын шығармайды", opt, async () => {
  assertEquals(parseKey(undefined), "FCM_KEY жоқ");
  assertEquals(parseKey("{бұзық"), "FCM_KEY JSON емес");
  assertEquals(parseKey('{"project_info":{}}'), "FCM_KEY сервис аккаунтының кілті емес");
  Deno.env.set("FCM_KEY", "{бұзық");
  assertEquals((await run({ op: "tick" }, { claim: row })).fcm.length, 0);
});
