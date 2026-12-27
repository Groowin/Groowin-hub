import { assert, assertEquals } from "jsr:@std/assert@1";
for (const [k, v] of Object.entries({ GROOWIN_TEST: "1", SUPABASE_URL: "http://db.test", SUPABASE_SERVICE_ROLE_KEY: "x" })) Deno.env.set(k, v);
const { handle } = await import("../functions/push/index.ts");
const { notify } = await import("../functions/_shared/notify.ts");
const { dec, enc, encrypt, subscription } = await import("../functions/_shared/webpush.ts");
const J = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
const opt = { sanitizeOps: false, sanitizeResources: false };
// RFC 8291, 5-бөлім мен A қосымшасы
const R = {
  asPub: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8", asPriv: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  uaPub: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", uaPriv: "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94",
  auth: "BTBZMqHH6r4Tts7J_aSIgg", salt: "DGv6ra1nlYgDCS1FRnbzlw",
  out: "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};
const EC = { name: "ECDH", namedCurve: "P-256" };
const jwk = (pub: string, d?: string) => { const b = dec(pub); return { kty: "EC", crv: "P-256", x: enc(b.slice(1, 33)), y: enc(b.slice(33)), ...(d ? { d } : {}) }; };
const SUB = { endpoint: "https://web.push.apple.com/QAbc-1_2", keys: { p256dh: R.uaPub, auth: R.auth } };
const TOKEN = subscription(SUB)!;

/** Телефон жағы: келген денені өз кілтімен ашады */
async function open(body: Uint8Array): Promise<any> {
  const b = new Uint8Array(body), salt = b.slice(0, 16), as = b.slice(21, 86), te = new TextEncoder();
  const priv = await crypto.subtle.importKey("jwk", jwk(R.uaPub, R.uaPriv), EC, false, ["deriveBits"]);
  const sh = await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", as, EC, false, []) }, priv, 256);
  const kd = async (s: Uint8Array, i: ArrayBuffer | Uint8Array, info: Uint8Array, n: number) => new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: s as any, info: info as any }, await crypto.subtle.importKey("raw", i as any, "HKDF", false, ["deriveBits"]), n * 8));
  const ikm = await kd(dec(R.auth), sh, new Uint8Array([...te.encode("WebPush: info\0"), ...dec(R.uaPub), ...as]), 32);
  const k = await crypto.subtle.importKey("raw", await kd(salt, ikm, te.encode("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["decrypt"]);
  const t = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: await kd(salt, ikm, te.encode("Content-Encoding: nonce\0"), 12) }, k, b.slice(86)));
  assertEquals(t[t.length - 1], 2);
  return JSON.parse(new TextDecoder().decode(t.slice(0, -1)));
}

let vapidRow: any = null;
async function run(fn: () => Promise<any>, o: { claim?: unknown[]; apple?: () => Response; devices?: unknown[] } = {}) {
  const calls: { m: string; url: string; body: any; h: Headers }[] = [], real = globalThis.fetch;
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = String(input?.url ?? input), m = init?.method ?? "GET";
    if (url.includes("jsr.io") || url.startsWith("file:")) return real(input, init);
    let body: any = init?.body; if (typeof body === "string") try { body = JSON.parse(body); } catch { /* */ }
    calls.push({ m, url, body, h: new Headers(init?.headers) });
    if (url.startsWith("https://web.push.apple.com")) return o.apple ? o.apple() : new Response(null, { status: 201 });
    if (url.includes("/rpc/push_claim")) return J(o.claim || []);
    if (url.includes("push_vapid")) { if (m === "POST") { vapidRow ??= Array.isArray(body) ? body[0] : body; return new Response(null, { status: 201 }); } return J(vapidRow ? [vapidRow] : []); }
    if (m === "GET" && url.includes("push_devices")) return J(o.devices || (url.includes("key_hash") ? [{ id: "d1-aaaaaaaa" }] : []));
    return new Response(null, { status: 204 });
  }) as typeof fetch;
  try { const r = await fn(); return { r, calls, apple: calls.filter((c) => c.url.startsWith("https://web.push.apple.com")) }; } finally { globalThis.fetch = real; }
}
const post = (b: unknown) => async () => { const r = await handle(new Request("http://f/", { method: "POST", body: JSON.stringify(b) })); return { s: r.status, d: await r.json() }; };

Deno.test("шифрлау RFC 8291 мысалымен дәл келеді", opt, async () => {
  const pair = { privateKey: await crypto.subtle.importKey("jwk", jwk(R.asPub, R.asPriv), EC, true, ["deriveBits"]), publicKey: await crypto.subtle.importKey("raw", dec(R.asPub), EC, true, []) } as CryptoKeyPair;
  assertEquals(enc(await encrypt(R.uaPub, R.auth, "When I grow up, I want to be a watermelon", { pair, salt: dec(R.salt) })), R.out);
});
Deno.test("жазылу: тек Apple-дің https адресі өтеді", () => {
  assert(TOKEN.startsWith("{"));
  for (const e of ["http://web.push.apple.com/x", "https://push.apple.com.evil.kz/x", "https://evilpush.apple.com.kz/", "https://xpush.apple.com/", "https://web.push.apple.com:8443/x", "https://a@web.push.apple.com/x", "https://169.254.169.254/", "file:///etc/passwd", ""]) assertEquals(subscription({ ...SUB, endpoint: e }), null, e);
  assertEquals(subscription({ ...SUB, keys: { p256dh: "x", auth: R.auth } }), null);
});
Deno.test("vapid: жұп бір рет жасалады, жеке кілт жауапқа шықпайды", opt, async () => {
  const a = await run(post({ op: "vapid" })), b = await run(post({ op: "vapid" }));
  assertEquals(a.r.d.key.length, 87);
  assertEquals(a.r.d, b.r.d);
  assert(vapidRow.jwk.d && !JSON.stringify(a.r.d).includes(vapidRow.jwk.d));
});
Deno.test("due: iPhone жазылуы сақталады, алғашқы хабарлама шифрланып, қолтаңбасымен кетеді", opt, async () => {
  const key = "a".repeat(64), at = Date.now() + 6e5;
  assertEquals((await run(post({ op: "due", key, web: { ...SUB, endpoint: "https://evil.kz/" }, times: [] }))).r.s, 400);
  const x = await run(post({ op: "due", key, web: SUB, times: [at], hello: true }));
  assertEquals(x.r.d, { ok: true, n: 1, sent: "ok" });
  assertEquals(x.calls.find((c) => c.m === "PATCH")!.body.token, TOKEN);
  const c = x.apple[0];
  assertEquals((await open(c.body)).b, "Хабарландыру қосылды");
  assertEquals([c.h.get("ttl"), c.h.get("content-encoding"), c.h.get("urgency")], ["86400", "aes128gcm", "high"]);
  const [, h, p, s, k] = c.h.get("authorization")!.match(/^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/)!;
  const claims = JSON.parse(new TextDecoder().decode(dec(p)));
  assertEquals(claims.aud, "https://web.push.apple.com");
  assert(claims.exp * 1000 < Date.now() + 24 * 3600e3 && /^https:/.test(claims.sub) && !claims.sub.includes("@"));
  const pub = await crypto.subtle.importKey("raw", dec(k), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  assert(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pub, dec(s), new TextEncoder().encode(h + "." + p)));
  assertEquals((await run(post({ op: "due", key, web: SUB, times: [] }))).apple.length, 0);
});
Deno.test("tick: FCM кілті бұзық болса да, iPhone-ға мәтінсіз белгі кетеді, Android жоғалмайды", opt, async () => {
  Deno.env.set("FCM_KEY", "{бұзық");
  const x = await run(post({ op: "tick" }), { claim: [{ device: "web-aaaaaaa", token: TOKEN, tries: 0 }, { device: "and-aaaaaaa", token: "tok", tries: 0 }] });
  assertEquals(x.apple.length, 1);
  assertEquals(await open(x.apple[0].body), { wake: 1 });
  const again = x.calls.filter((c) => c.url.includes("push_due")).map((c) => c.body.device);
  assertEquals(again, ["and-aaaaaaa"]);
});
Deno.test("tick: өшкен жазылу тазарады, уақытша қате қайталанады", opt, async () => {
  const claim = [{ device: "web-aaaaaaa", token: TOKEN, tries: 0 }];
  const dead = await run(post({ op: "tick" }), { claim, apple: () => J({ reason: "Unregistered" }, 410) });
  assertEquals(dead.calls.find((c) => c.m === "PATCH")!.body, { token: null });
  const down = await run(post({ op: "tick" }), { claim, apple: () => J({ reason: "TooManyRequests" }, 429) });
  assertEquals(down.calls.find((c) => c.url.includes("push_due"))!.body.tries, 1);
});
Deno.test("«дайын» хабарламасы iPhone-ға да барады", opt, async () => {
  const x = await run(() => notify("t@t.t", Date.now(), "Маэстро", "Жауабың дайын", "reply-1"), { devices: [{ id: "web-aaaaaaa", token: TOKEN }] });
  assertEquals(await open(x.apple[0].body), { t: "Маэстро", b: "Жауабың дайын", g: "reply-1", go: "#maestro" });
});
Deno.test("drop: тек өз кілтімен өшеді", opt, async () => {
  assertEquals((await run(post({ op: "drop", key: "x" }))).r.s, 401);
  const x = await run(post({ op: "drop", key: "b".repeat(64) }));
  assert(x.calls.some((c) => c.m === "DELETE" && c.url.includes("key_hash=eq.")));
});
