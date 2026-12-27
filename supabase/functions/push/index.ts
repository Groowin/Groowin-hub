// Телефонды Google (FCM) арқылы ояту (UNEM жобасы). Телефон дабылын өзі қояды, бірақ жүйе оны фонда ұстап қалуы мүмкін.
// Сондықтан телефон келесі дабылдардың УАҚЫТЫН ғана береді, уақыты келгенде сервер мәтінсіз «оян» белгісін жібереді.
// Не туралы екенін телефон өзі біледі (Wake.kt): ескерту мәтіні мұнда да, Google-ға да бармайды.
// {op:"register"} — x-hub-token, құрылғы кілтін береді. {op:"due", key, token, times} — телефонның өзі.
// {op:"tick"} — pg_cron. Уақыты келгенін ғана жібереді, екі рет шақырса да қайталанбайды, сондықтан кілт сұрамайды.
import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, x-client-info, apikey, x-hub-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const DAY = 86400e3, MAX_DEVICES = 8;

const AUTH_URL = "https://bllkkofusnxwuynuvvnn.supabase.co/auth/v1/user";
const AUTH_KEY = "sb_publishable_Snu16I4gPs3EFSrYfjUl0g_6pdvuIRi";
async function member(token: string): Promise<string | null> {
  if (!token || token.length > 32000) return null;
  const r = await fetch(AUTH_URL, { headers: { apikey: AUTH_KEY, Authorization: "Bearer " + token }, signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (!r || !r.ok) { await r?.body?.cancel(); return null; }
  const u = await r.json();
  const ids = (Array.isArray(u?.identities) ? u.identities : []).filter((i: any) => i?.identity_data?.email_verified !== false).map((i: any) => i?.identity_data?.email ?? i?.email);
  const emails = [...new Set([u?.email, ...ids].map((e) => String(e || "").trim().toLowerCase()).filter((e) => e.includes("@")))];
  if (!emails.length) return null;
  const { data } = await db.from("hub_access").select("email").in("email", emails).limit(1);
  return data?.[0]?.email ?? null;
}

const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b as ArrayBuffer)].map((x) => x.toString(16).padStart(2, "0")).join("");
const hash = async (s: string) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));

/* ---------- Google ---------- */
type Key = { project_id: string; client_email: string; private_key: string };
export function parseKey(raw: string | undefined): Key | string {
  if (!raw) return "FCM_KEY жоқ";
  let k: any;
  try { k = JSON.parse(raw.trim()); } catch { return "FCM_KEY JSON емес"; }
  if (k?.type !== "service_account" || !k.project_id || !k.client_email || !/BEGIN PRIVATE KEY/.test(k.private_key || "")) return "FCM_KEY сервис аккаунтының кілті емес";
  return k;
}
const b64 = (s: string | Uint8Array) => btoa(typeof s === "string" ? s : String.fromCharCode(...s)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
let access: { t: string; until: number } | null = null;
async function bearer(k: Key): Promise<string> {
  if (access && access.until > Date.now()) return access.t;
  const now = Math.floor(Date.now() / 1000);
  const body = b64(JSON.stringify({ alg: "RS256", typ: "JWT" })) + "." + b64(JSON.stringify({
    iss: k.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600,
  }));
  const der = Uint8Array.from(atob(k.private_key.replace(/-----[^-]+-----|\s/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(body)));
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: body + "." + b64(sig) }).toString(),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.access_token) throw new Error("oauth " + r.status + " " + String(d.error || ""));
  access = { t: d.access_token, until: Date.now() + 50 * 60e3 };
  return access.t;
}
/** ok — кетті, dead — токен өлі, қалғаны — уақытша не баптау қатесі */
async function send(k: Key, token: string, dry = false): Promise<string> {
  const r = await fetch(`https://fcm.googleapis.com/v1/projects/${k.project_id}/messages:send`, {
    method: "POST", headers: { Authorization: "Bearer " + await bearer(k), "Content-Type": "application/json" }, signal: AbortSignal.timeout(8000),
    body: JSON.stringify({ ...(dry ? { validate_only: true } : {}), message: { token, data: { wake: "1" }, android: { priority: "HIGH", ttl: "86400s", collapse_key: "wake" } } }),
  });
  if (r.ok) { await r.body?.cancel(); return "ok"; }
  const t = await r.text();
  if (r.status === 401) access = null;
  if (r.status === 404 && /UNREGISTERED|NOT_FOUND/.test(t) || r.status === 400 && /registration token/i.test(t)) return "dead";
  return r.status + " " + ((t.match(/"status":\s*"([A-Z_]+)"/) || [])[1] || "");
}

let checked = false;
async function tick() {
  const { data, error } = await db.rpc("push_claim");
  if (error) { console.log("push claim fail", error.message); return; }
  const list: { device: string; token: string; tries: number }[] = data || [];
  const k = parseKey(Deno.env.get("FCM_KEY"));
  if (typeof k === "string") { console.log("push key fail", k); return; }
  if (!list.length) {
    // Бос шақыруда кілт пен FCM қосулы ма, соны бір рет тексереміз: жалған токенге «dead» келсе, бәрі дұрыс
    if (!checked) { checked = true; console.log("push key check", k.project_id, await send(k, "tekseru", true).catch((e) => (e as Error).message)); }
    return;
  }
  await Promise.all(list.map(async (x) => {
    const r = await send(k, x.token).catch((e) => (e as Error).message);
    console.log("push", x.device.slice(0, 8), r);
    if (r === "ok") await db.from("push_devices").update({ last_sent: new Date().toISOString() }).eq("id", x.device);
    else if (r === "dead") await db.from("push_devices").update({ token: null }).eq("id", x.device).eq("token", x.token);
    else if (x.tries < 3) await db.from("push_due").upsert({ device: x.device, at: new Date(Date.now() + 20e3).toISOString(), tries: x.tries + 1 });
  }));
}

export async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "POST керек" }, 405);
  let b: any;
  try { b = await req.json(); } catch { return json({ error: "JSON қате" }, 400); }

  if (b?.op === "tick") { await tick(); return json({ ok: true }); }

  if (b?.op === "register") {
    const email = await member((req.headers.get("x-hub-token") || "").trim());
    if (!email) return json({ error: "Кіру керек" }, 401);
    const key = hex(crypto.getRandomValues(new Uint8Array(32)));
    const { error } = await db.from("push_devices").insert({ key_hash: await hash(key), email });
    if (error) return json({ error: "Сақталмады" }, 500);
    const { data: old } = await db.from("push_devices").select("id").eq("email", email).order("updated_at", { ascending: false }).range(MAX_DEVICES, MAX_DEVICES + 50);
    if (old?.length) await db.from("push_devices").delete().in("id", old.map((x: any) => x.id));
    return json({ ok: true, key });
  }

  if (b?.op === "due") {
    if (!/^[0-9a-f]{64}$/.test(String(b.key))) return json({ error: "Кілт қате" }, 401);
    const { data: dev } = await db.from("push_devices").select("id").eq("key_hash", await hash(b.key)).limit(1);
    const id = dev?.[0]?.id;
    if (!id) return json({ error: "Құрылғы жоқ" }, 401);
    const token = String(b.token || ""), now = Date.now();
    if (!/^[\w:.-]{20,4096}$/.test(token) || !Array.isArray(b.times)) return json({ error: "Дерек қате" }, 400);
    const times = [...new Set((b.times as unknown[]).map(Number).filter((t) => t > now - 120e3 && t < now + 400 * DAY))].sort((x, y) => x - y).slice(0, 100);
    // Қайта тіркелген телефонның ескі жазбасы қалса, белгі екі рет барар еді
    await db.from("push_devices").delete().eq("token", token).neq("id", id);
    const { error } = await db.from("push_devices").update({ token, updated_at: new Date(now).toISOString() }).eq("id", id);
    const { error: e2 } = error ? { error } : await db.rpc("push_set", { p_device: id, p_times: times.map((t) => new Date(t).toISOString()) });
    return e2 ? json({ error: "Сақталмады" }, 500) : json({ ok: true, n: times.length });
  }
  return json({ error: "Белгісіз әрекет" }, 400);
}
if (!Deno.env.get("GROOWIN_TEST")) Deno.serve(handle);
