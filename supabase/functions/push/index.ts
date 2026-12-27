// Телефонды Google (FCM) арқылы ояту (UNEM жобасы). Телефон дабылын өзі қояды, бірақ жүйе оны фонда ұстап қалуы мүмкін.
// Сондықтан телефон келесі дабылдардың УАҚЫТЫН ғана береді, уақыты келгенде сервер мәтінсіз «оян» белгісін жібереді.
// Не туралы екенін телефон өзі біледі (Wake.kt): ескерту мәтіні мұнда да, Google-ға да бармайды.
// {op:"register"} — x-hub-token, құрылғы кілтін береді. {op:"due", key, token, times} — телефонның өзі.
// iPhone (үй экранындағы хаб) — сол жол, бірақ token орнына web: браузердің жазылуы. {op:"vapid"} — ашық кілт, {op:"drop", key} — құрылғыны өшіру.
// {op:"tick"} — pg_cron. Уақыты келгенін ғана жібереді, екі рет шақырса да қайталанбайды, сондықтан кілт сұрамайды.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { parseKey, send } from "../_shared/fcm.ts";
import { isWeb, sendWeb, subscription, vapid } from "../_shared/webpush.ts";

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

export { parseKey };

let checked = false;
async function tick() {
  const { data, error } = await db.rpc("push_claim");
  if (error) { console.log("push claim fail", error.message); return; }
  const list: { device: string; token: string; tries: number }[] = data || [];
  const k = parseKey(Deno.env.get("FCM_KEY"));
  if (typeof k === "string") console.log("push key fail", k); // iPhone-ға бұл кілт керек емес
  if (!list.length) {
    // Бос шақыруда кілт пен FCM қосулы ма, соны бір рет тексереміз: жалған токенге «dead» келсе, бәрі дұрыс
    if (!checked && typeof k !== "string") { checked = true; console.log("push key check", k.project_id, await send(k, "tekseru", true).catch((e) => (e as Error).message)); }
    return;
  }
  await Promise.all(list.map(async (x) => {
    const web = isWeb(x.token);
    const r = await (web ? sendWeb(x.token, { wake: 1 }) : typeof k === "string" ? Promise.resolve("key") : send(k, x.token)).catch((e) => (e as Error).message);
    console.log(web ? "push web" : "push", x.device.slice(0, 8), r);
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

  if (b?.op === "vapid") {
    try { return json({ ok: true, key: (await vapid()).pub }); } catch (e) { console.log("vapid fail", (e as Error).message); return json({ error: "Кілт дайын емес" }, 503); }
  }

  if (b?.op === "drop") {
    if (!/^[0-9a-f]{64}$/.test(String(b.key))) return json({ error: "Кілт қате" }, 401);
    const { error } = await db.from("push_devices").delete().eq("key_hash", await hash(b.key));
    return error ? json({ error: "Өшпеді" }, 500) : json({ ok: true });
  }

  if (b?.op === "due") {
    if (!/^[0-9a-f]{64}$/.test(String(b.key))) return json({ error: "Кілт қате" }, 401);
    const { data: dev } = await db.from("push_devices").select("id").eq("key_hash", await hash(b.key)).limit(1);
    const id = dev?.[0]?.id;
    if (!id) return json({ error: "Құрылғы жоқ" }, 401);
    const web = b.web ? subscription(b.web) : null, token = web ?? String(b.token || ""), now = Date.now();
    if (!(web || (!b.web && /^[\w:.-]{20,4096}$/.test(token))) || !Array.isArray(b.times)) return json({ error: "Дерек қате" }, 400);
    const times = [...new Set((b.times as unknown[]).map(Number).filter((t) => t > now - 120e3 && t < now + 400 * DAY))].sort((x, y) => x - y).slice(0, 100);
    // Қайта тіркелген телефонның ескі жазбасы қалса, белгі екі рет барар еді
    await db.from("push_devices").delete().eq("token", token).neq("id", id);
    const { error } = await db.from("push_devices").update({ token, updated_at: new Date(now).toISOString() }).eq("id", id);
    const { error: e2 } = error ? { error } : await db.rpc("push_set", { p_device: id, p_times: times.map((t) => new Date(t).toISOString()) });
    if (e2) return json({ error: "Сақталмады" }, 500);
    // Жаңа қосылған iPhone: бүкіл жолдың істейтінін бірінші хабарламаның өзі көрсетеді
    const sent = web && b.hello === true ? await sendWeb(web, { t: "Groowin", b: "Хабарландыру қосылды", g: "hello", go: "" }).catch((e) => (e as Error).message) : undefined;
    if (sent) console.log("push hello", id.slice(0, 8), sent);
    return json({ ok: true, n: times.length, ...(sent ? { sent } : {}) });
  }
  return json({ error: "Белгісіз әрекет" }, 400);
}
if (!Deno.env.get("GROOWIN_TEST")) Deno.serve(handle);
