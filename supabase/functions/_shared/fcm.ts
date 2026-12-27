// Google (FCM) арқылы телефонға белгі не хабарлама жіберу. FCM_KEY — сервис аккаунтының кілті (Secrets).
/* ---------- Google ---------- */
export type Key = { project_id: string; client_email: string; private_key: string };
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
export async function send(k: Key, token: string, dry = false, msg: Record<string, unknown> = { data: { wake: "1" }, android: { priority: "HIGH", ttl: "86400s", collapse_key: "wake" } }): Promise<string> {
  const r = await fetch(`https://fcm.googleapis.com/v1/projects/${k.project_id}/messages:send`, {
    method: "POST", headers: { Authorization: "Bearer " + await bearer(k), "Content-Type": "application/json" }, signal: AbortSignal.timeout(8000),
    body: JSON.stringify({ ...(dry ? { validate_only: true } : {}), message: { token, ...msg } }),
  });
  if (r.ok) { await r.body?.cancel(); return "ok"; }
  const t = await r.text();
  if (r.status === 401) access = null;
  if (r.status === 404 && /UNREGISTERED|NOT_FOUND/.test(t) || r.status === 400 && /registration token/i.test(t)) return "dead";
  return r.status + " " + ((t.match(/"status":\s*"([A-Z_]+)"/) || [])[1] || "");
}
