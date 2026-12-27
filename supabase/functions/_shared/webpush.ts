// iPhone-дағы (үй экранына қосылған хаб) хабарлама: Web Push, RFC 8291 (aes128gcm) және VAPID (RFC 8292).
// Мәтін телефонның өз кілтімен шифрланады, Apple оны оқи алмайды. VAPID жұбын сервер бір рет өзі жасайды (push_vapid).
// Жұпты ауыстыруға болмайды: ауысса, барлық iPhone-ның жазылуы жарамсыз болады.
import { db } from "./access.ts";

const SUB = "https://groowin.github.io/Groowin-hub/";
const te = new TextEncoder();
type Bytes = Uint8Array<ArrayBuffer>;
export const enc = (b: Uint8Array | ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
export const dec = (s: string): Bytes => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const cat = (...l: Uint8Array[]): Bytes => { const o = new Uint8Array(l.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of l) { o.set(x, i); i += x.length; } return o; };

/** push_devices.token-де web жазылуы JSON болып тұрады, FCM токені ешқашан «{» деп басталмайды */
export const isWeb = (token: string) => token.startsWith("{");

/** Браузер берген жазылуды тексереді. Сервер осы адреске өзі сұрау жібереді, сондықтан тек Apple-дің хосты өтеді */
export function subscription(s: any): string | null {
  const p = String(s?.keys?.p256dh || ""), a = String(s?.keys?.auth || "");
  let u: URL;
  try { u = new URL(String(s?.endpoint || "")); } catch { return null; }
  if (u.protocol !== "https:" || u.port || u.username || u.password || !u.hostname.endsWith(".push.apple.com") || u.href.length > 1200) return null;
  if (!/^[\w-]{87}$/.test(p) || !/^[\w-]{22}$/.test(a)) return null;
  return JSON.stringify({ e: u.href, p, a });
}

async function hkdf(salt: Bytes, ikm: Bytes, info: Uint8Array, len: number): Promise<Bytes> {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info: cat(info) }, k, len * 8));
}
const EC = { name: "ECDH", namedCurve: "P-256" };
/** fix — тек RFC мысалымен салыстыратын тест үшін */
export async function encrypt(p256dh: string, auth: string, text: string, fix?: { pair: CryptoKeyPair; salt: Bytes }): Promise<Bytes> {
  const ua = dec(p256dh), salt = fix?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const pair = fix?.pair ?? await crypto.subtle.generateKey(EC, true, ["deriveBits"]) as CryptoKeyPair;
  const as = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const peer = await crypto.subtle.importKey("raw", ua, EC, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: peer }, pair.privateKey, 256));
  const ikm = await hkdf(dec(auth), shared, cat(te.encode("WebPush: info\0"), ua, as), 32);
  const cek = await hkdf(salt, ikm, te.encode("Content-Encoding: aes128gcm\0"), 16);
  const iv = await hkdf(salt, ikm, te.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, cat(te.encode(text), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0, as.length]), as, body);
}

const SIGN = { name: "ECDSA", namedCurve: "P-256" };
let keys: Promise<{ pub: string; key: CryptoKey }> | null = null;
async function load(): Promise<{ pub: string; key: CryptoKey }> {
  const read = async () => (await db.from("push_vapid").select("jwk,pub").eq("id", 1).limit(1)).data?.[0];
  let row = await read();
  if (!row) {
    const p = await crypto.subtle.generateKey(SIGN, true, ["sign", "verify"]) as CryptoKeyPair;
    await db.from("push_vapid").upsert({ id: 1, jwk: await crypto.subtle.exportKey("jwk", p.privateKey), pub: enc(await crypto.subtle.exportKey("raw", p.publicKey)) }, { onConflict: "id", ignoreDuplicates: true });
    row = await read(); // қатар шақырылса да, екеуі бір жұпты алады
  }
  if (!row) throw new Error("vapid жоқ");
  return { pub: row.pub, key: await crypto.subtle.importKey("jwk", row.jwk, SIGN, false, ["sign"]) };
}
export function vapid() {
  keys ??= load().catch((e) => { keys = null; throw e; });
  return keys;
}

const jwts = new Map<string, { t: string; until: number }>();
async function bearer(origin: string): Promise<string> {
  const { pub, key } = await vapid(), had = jwts.get(origin);
  if (had && had.until > Date.now()) return had.t;
  const body = enc(te.encode(JSON.stringify({ typ: "JWT", alg: "ES256" }))) + "." + enc(te.encode(JSON.stringify({ aud: origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SUB })));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, te.encode(body));
  const t = `vapid t=${body}.${enc(sig)}, k=${pub}`;
  jwts.set(origin, { t, until: Date.now() + 6 * 3600e3 });
  return t;
}

/** ok — кетті, dead — жазылу өшкен, қалғаны — уақытша не баптау қатесі */
export async function sendWeb(token: string, msg: Record<string, unknown>): Promise<string> {
  const s = JSON.parse(token) as { e: string; p: string; a: string };
  const r = await fetch(s.e, {
    method: "POST", redirect: "manual", signal: AbortSignal.timeout(8000),
    headers: { Authorization: await bearer(new URL(s.e).origin), "Content-Type": "application/octet-stream", "Content-Encoding": "aes128gcm", TTL: "86400", Urgency: "high" },
    body: await encrypt(s.p, s.a, JSON.stringify(msg)),
  });
  if (r.ok) { await r.body?.cancel(); return "ok"; }
  const t = await r.text().catch(() => "");
  if (r.status === 404 || r.status === 410) return "dead";
  return r.status + " " + ((t.match(/"reason":\s*"(\w+)"/) || [])[1] || "");
}
