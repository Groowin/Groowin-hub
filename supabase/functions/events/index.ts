// «Қалада»: Орал, Алматы, Астана шаралары (UNEM жобасы).
// {op:"list", city} — ашық афиша деректері: атауы, күні, орны, бағасы. Кіру сұралмайды, телефонның таңғы шолуы да осыдан алады.
// {op:"add"|"del"} — қолмен қосу, тек админ (x-hub-token). Қала тізімі 8 сағатта бір жаңарады, жаңармаса ескісі қалады.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { CATS, type Ev, feed, holidays, main, merge, PAGES, sort, today } from "./parse.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, x-client-info, apikey, x-hub-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

const SITE = "https://sxodim.com/";
const CITY: Record<string, string> = { oral: "uralsk", almaty: "almaty", astana: "astana" };
const FRESH = 8 * 3600e3, RETRY = 20 * 60e3;

/* ---------- Админ: Groowin аккаунты hub_access тізімінде admin болу керек ---------- */
const AUTH_URL = "https://bllkkofusnxwuynuvvnn.supabase.co/auth/v1/user";
const AUTH_KEY = "sb_publishable_Snu16I4gPs3EFSrYfjUl0g_6pdvuIRi";
async function admin(token: string): Promise<string | null> {
  if (!token || token.length > 32000) return null;
  const r = await fetch(AUTH_URL, { headers: { apikey: AUTH_KEY, Authorization: "Bearer " + token }, signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (!r || !r.ok) { await r?.body?.cancel(); return null; }
  const u = await r.json();
  const ids = (Array.isArray(u?.identities) ? u.identities : []).filter((i: any) => i?.identity_data?.email_verified !== false).map((i: any) => i?.identity_data?.email ?? i?.email);
  const emails = [...new Set([u?.email, ...ids].map((e) => String(e || "").trim().toLowerCase()).filter((e) => e.includes("@")))];
  if (!emails.length) return null;
  const { data } = await db.from("hub_access").select("email").in("email", emails).eq("role", "admin").limit(1);
  return data?.[0]?.email ?? null;
}

/* ---------- Афишаны жаңарту ---------- */
async function page(path: string): Promise<string | null> {
  const r = await fetch(SITE + path, { headers: { "User-Agent": "GroowinHub/1.0" }, signal: AbortSignal.timeout(20000) });
  // Бос санат 404 қайтарады: ол қате емес, шара жоқ деген сөз
  if (r.status === 404 && path.includes("/")) { await r.body?.cancel(); return null; }
  if (!r.ok) { await r.body?.cancel(); throw new Error(path + " " + r.status); }
  return r.text();
}
export async function load(city: string, get = page, now = Date.now()): Promise<Ev[] | null> {
  const jobs: (() => Promise<Ev[]>)[] = [
    ...PAGES.map(([p, cat]) => async () => { const h = await get(`${CITY[city]}/${p}`); return h ? feed(h, cat, now) : []; }),
    async () => main((await get(CITY[city])) ?? "", now),
  ];
  const out: Ev[][] = jobs.map(() => []);
  let next = 0, bad = 0;
  // Сайтқа салмақ түсірмей: қатар үш сұраудан артық емес
  await Promise.all([1, 2, 3].map(async () => {
    while (next < jobs.length) { const i = next++; try { out[i] = await jobs[i](); } catch (e) { bad++; console.log("events", city, (e as Error).message.slice(0, 120)); } }
  }));
  // Екі беттен артық құласа, жарты тізім шықпасын: ескісі тұра береді
  return bad > 2 ? null : merge(out);
}
async function refresh(city: string, prev: Ev[] | null) {
  const items = await load(city);
  if (!items || (!items.length && (prev?.length ?? 0) > 3)) return console.log("events", city, "жаңармады");
  const { error } = await db.from("city_feed").update({ items, at: new Date().toISOString() }).eq("city", city);
  console.log("events", city, error ? "сақталмады " + error.message : items.length + " шара");
}

async function list(city: string) {
  const read = () => db.from("city_feed").select("items,at").eq("city", city).maybeSingle();
  let { data, error } = await read();
  if (error || !data) throw new Error("city_feed " + (error?.message ?? "бос"));
  if (!data.at || Date.now() - Date.parse(data.at) > FRESH) {
    // Бір уақытта бір ғана жаңарту: tried_at құлып орнына жүреді
    const { data: mine } = await db.from("city_feed").update({ tried_at: new Date().toISOString() }).eq("city", city)
      .or(`tried_at.is.null,tried_at.lt.${new Date(Date.now() - RETRY).toISOString()}`).select("city");
    if (mine?.length) {
      const work = refresh(city, data.items).catch((e) => console.log("events err", (e as Error).message));
      if (data.at && typeof EdgeRuntime !== "undefined" && EdgeRuntime) EdgeRuntime.waitUntil(work);
      else { await work; data = (await read()).data ?? data; }
    }
  }
  const t = today();
  const { data: own } = await db.from("city_events").select("id,cat,title,day,time,place,price").eq("city", city).gte("day", t).order("day").limit(200);
  const mine = (own ?? []).map((x: any) => ({ ...x, id: "m" + x.id, own: true }));
  return { city, at: data!.at, items: sort([...mine, ...holidays(), ...((data!.items as Ev[]) ?? []).filter((e) => e.day >= t)]) };
}

/* ---------- Қолмен қосу ---------- */
const str = (x: unknown, n: number) => String(x ?? "").replace(/[<>\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
export function valid(b: any): Record<string, unknown> | string {
  const e = { city: str(b?.city, 10), cat: str(b?.cat, 12), title: str(b?.title, 160), day: str(b?.day, 10), time: str(b?.time, 5), place: str(b?.place, 140), price: b?.price === "" || b?.price == null ? null : Number(b.price) };
  if (!Object.hasOwn(CITY, e.city)) return "Қаланы таңда";
  if (e.title.length < 3) return "Атауын жаз";
  if (!/^20\d\d-\d\d-\d\d$/.test(e.day) || Number.isNaN(Date.parse(e.day)) || new Date(e.day).toISOString().slice(0, 10) !== e.day) return "Күнін қой";
  if (e.day < today()) return "Бұл күн өтіп кеткен";
  if (e.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(e.time)) return "Сағаты қате";
  if (e.price !== null && !(Number.isInteger(e.price) && e.price >= 0 && e.price < 10_000_000)) return "Бағасы қате";
  if (!CATS.has(e.cat)) e.cat = "other";
  return e;
}

export async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "POST керек" }, 405);
  let b: any;
  try { b = await req.json(); } catch { return json({ error: "JSON қате" }, 400); }
  try {
    if (b?.op === "list") {
      if (!Object.hasOwn(CITY, String(b.city))) return json({ error: "Қала: oral, almaty, astana" }, 400);
      return json(await list(b.city));
    }
    if (b?.op !== "add" && b?.op !== "del") return json({ error: "op қате" }, 400);
    const who = await admin((req.headers.get("x-hub-token") ?? "").trim());
    if (!who) return json({ error: "Шараны тек админ қоса алады" }, 403);
    if (b.op === "del") {
      const id = Number(String(b.id).replace(/^m/, ""));
      if (!Number.isInteger(id)) return json({ error: "id қате" }, 400);
      const { error } = await db.from("city_events").delete().eq("id", id);
      return error ? json({ error: "Өшірілмеді" }, 503) : json({ ok: true });
    }
    const e = valid(b);
    if (typeof e === "string") return json({ error: e }, 400);
    const { data, error } = await db.from("city_events").insert({ ...e, added_by: who }).select("id").single();
    return error ? json({ error: "Сақталмады" }, 503) : json({ ok: true, id: "m" + data.id });
  } catch (e) {
    console.log("events err", (e as Error).message);
    return json({ error: "Шаралар тізімі қазір ашылмады" }, 503);
  }
}
if (Deno.env.get("GROOWIN_TEST") !== "1") Deno.serve(handle);
