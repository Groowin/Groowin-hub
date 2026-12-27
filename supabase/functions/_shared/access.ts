// Кіру: Groowin аккаунтының токені жарамды әрі поштасы hub_access тізімінде болу керек.
import { createClient } from "jsr:@supabase/supabase-js@2";

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, x-client-info, apikey, x-hub-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
export const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });
export const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

const AUTH_URL = "https://bllkkofusnxwuynuvvnn.supabase.co/auth/v1/user";
const AUTH_KEY = "sb_publishable_Snu16I4gPs3EFSrYfjUl0g_6pdvuIRi";
const seen = new Map<string, { until: number; email: string }>();

/** Рұқсаты бар адамның hub_access-тегі поштасы не null */
export async function member(token: string): Promise<string | null> {
  if (!token || token.length > 32000) return null;
  const c = seen.get(token);
  if (c && c.until > Date.now()) return c.email;
  const r = await fetch(AUTH_URL, { headers: { apikey: AUTH_KEY, Authorization: "Bearer " + token }, signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (!r || !r.ok) { await r?.body?.cancel(); return null; }
  const u = await r.json();
  const ids = (Array.isArray(u?.identities) ? u.identities : []).filter((i: any) => i?.identity_data?.email_verified !== false).map((i: any) => i?.identity_data?.email ?? i?.email);
  const emails = [...new Set([u?.email, ...ids].map((e) => String(e || "").trim().toLowerCase()).filter((e) => e.includes("@")))];
  if (!emails.length) return null;
  const { data } = await db.from("hub_access").select("email").in("email", emails).order("email").limit(1);
  const email = data?.[0]?.email;
  if (!email) return null;
  seen.set(token, { until: Date.now() + 10 * 60e3, email });
  if (seen.size > 500) seen.delete(seen.keys().next().value!);
  return email;
}

/** Күндік санағыш. Лимиттен асса true */
export async function over(key: string, max: number): Promise<boolean> {
  const { data, error } = await db.rpc("maestro_hit", { p_k: key });
  if (error) throw new Error("quota");
  return Number(data ?? 0) > max;
}
