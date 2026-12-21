// Groowin хабының есігі: кімге кіруге рұқсат бар (hub_access) және прогресс синхроны (hub_state).
// Кіру Groowin платформасының Supabase аккаунтымен (Google): токенді сол жобаның /auth/v1/user арқылы тексереміз.
import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, x-client-info, apikey, x-hub-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const AUTH_URL = "https://bllkkofusnxwuynuvvnn.supabase.co/auth/v1/user";
const AUTH_KEY = "sb_publishable_Snu16I4gPs3EFSrYfjUl0g_6pdvuIRi";
// Хабтың өз кілттері + экожүйе өнімдерінің кілттері: app:<өнім>:<кілт> (Groowin SDK арқылы)
const KEYS = /^(groowin-(english|memory|maestro-archive)|app:[a-z0-9-]{2,24}:[a-z0-9_.-]{1,40})$/;
const APP_MAX_KEYS = 120;
const MAX = 400_000;

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const seen = new Map<string, { emails: string[]; until: number }>();

let why = "";
// Аккаунттың негізгі поштасы + оған байланған Google т.б. поштасы (телефонмен тіркелген аккаунтқа Google қосылуы мүмкін)
async function who(token: string): Promise<string[] | null> {
  why = !token ? "no_token" : "";
  if (!token || token.length > 32000) { if (token) why = "too_long"; return null; }
  const c = seen.get(token);
  if (c && c.until > Date.now()) return c.emails;
  const r = await fetch(AUTH_URL, { headers: { apikey: AUTH_KEY, Authorization: "Bearer " + token }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    why = r.status + ":" + ((t.match(/"error_code":"([^"]+)"/) || [])[1] || t.slice(0, 60));
    console.log("hub auth fail", why, "len", token.length);
    return null;
  }
  const u = await r.json();
  const all = [u?.email, ...(Array.isArray(u?.identities) ? u.identities.filter((i: any) => i?.identity_data?.email_verified !== false).map((i: any) => i?.identity_data?.email ?? i?.email) : [])];
  const emails = [...new Set(all.map((e) => String(e || "").trim().toLowerCase()).filter((e) => e.includes("@")))];
  if (!emails.length) return null;
  seen.set(token, { emails, until: Date.now() + 5 * 60e3 });
  if (seen.size > 500) seen.delete(seen.keys().next().value!);
  return emails;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "POST керек" }, 405);
  let b: any;
  try { b = await req.json(); } catch { return json({ error: "JSON қате" }, 400); }

  const emails = await who((req.headers.get("x-hub-token") || "").trim()).catch((e) => { why = "fetch:" + (e as Error).name; return null; });
  if (!emails) return json({ error: "Кіру керек", signin: true, why }, 401);
  const { data: rows } = await db.from("hub_access").select("email, role").in("email", emails);
  const me = emails.map((e) => rows?.find((r) => r.email === e)).find(Boolean);
  if (!me) return json({ allowed: false, email: emails.join(", ") });
  const email = me.email;
  db.from("hub_access").update({ last_seen: new Date().toISOString() }).eq("email", email).then(() => {});
  const admin = me.role === "admin";

  switch (b?.op) {
    case "me":
      return json({ allowed: true, email, role: me.role });

    case "list": {
      if (!admin) return json({ error: "Тек әкімші" }, 403);
      const { data } = await db.from("hub_access").select("email, role, note, added_at, last_seen").order("added_at");
      return json({ list: data || [] });
    }
    case "grant": {
      if (!admin) return json({ error: "Тек әкімші" }, 403);
      const e = String(b.email || "").trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || e.length > 200) return json({ error: "Пошта қате" }, 400);
      const role = b.role === "admin" ? "admin" : "user";
      const { error } = await db.from("hub_access").upsert({ email: e, role, note: String(b.note || "").slice(0, 80) || null, added_by: email });
      return error ? json({ error: error.message }, 500) : json({ ok: true });
    }
    case "revoke": {
      if (!admin) return json({ error: "Тек әкімші" }, 403);
      const e = String(b.email || "").trim().toLowerCase();
      if (e === email) return json({ error: "Өзіңді алып тастай алмайсың" }, 400);
      const { error } = await db.from("hub_access").delete().eq("email", e);
      return error ? json({ error: error.message }, 500) : json({ ok: true });
    }
    case "pull": {
      const { data } = await db.from("hub_state").select("key, data, updated_at").eq("email", email);
      // Өнім кілттерін ғана сұрауға болады (b.app = өнім id): барлығын жүктемейміз
      const app = typeof b.app === "string" && /^[a-z0-9-]{2,24}$/.test(b.app) ? b.app : "";
      return json({ items: app ? (data || []).filter((x) => String(x.key).startsWith("app:" + app + ":") || String(x.key).startsWith("app:hub:")) : data || [] });
    }
    case "push": {
      const items = Array.isArray(b.items) ? b.items.slice(0, 10) : [];
      const rows = [];
      for (const it of items) {
        if (!KEYS.test(String(it?.key)) || JSON.stringify(it.data ?? null).length > MAX) return json({ error: "Дерек қате" }, 400);
        rows.push({ email, key: it.key, data: it.data, updated_at: new Date().toISOString() });
      }
      if (!rows.length) return json({ ok: true });
      // Өнім кілттерінің жалпы санына шек: бір аккаунт базаны толтырып жібермесін
      if (rows.some((r) => r.key.startsWith("app:"))) {
        const { data: ex } = await db.from("hub_state").select("key").eq("email", email).like("key", "app:%");
        const have = new Set((ex || []).map((x) => x.key));
        const fresh = rows.filter((r) => r.key.startsWith("app:") && !have.has(r.key)).length;
        if (have.size + fresh > APP_MAX_KEYS) return json({ error: "Өнім деректерінің шегі асты" }, 400);
      }
      const { error } = await db.from("hub_state").upsert(rows);
      return error ? json({ error: error.message }, 500) : json({ ok: true });
    }
  }
  return json({ error: "Белгісіз әрекет" }, 400);
});
