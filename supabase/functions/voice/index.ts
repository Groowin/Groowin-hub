// Маэстроның даусы (UNEM жобасы): мәтін → сөйлеу, Gemini TTS. Дайын студиялық дауыс алынады, нақты адамның даусы көшірілмейді.
// {text} → audio/wav (24 кГц, моно). Мәтін сақталмайды.
import { CORS, json, member, over } from "../_shared/access.ts";

const env = (k: string) => Deno.env.get(k) || "";
const LIM_DAY = Number(env("VOICE_LIMIT_DAY") || 90), MAX = 900;
const MODELS = ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"];
const VOICE = env("VOICE_NAME") || "Charon";
const STYLE = env("VOICE_STYLE") || "A composed artificial intelligence speaking quietly inside someone's head: low male voice, calm, precise and even, minimal emotion, dry confidence, measured pace, crisp consonants. Clear native Kazakh pronunciation.";
const cool = new Map<string, number>();

/** PCM-ге WAV басын қосады; дайын WAV болса, тимейді */
export function wav(b: Uint8Array, rate = 24000): Uint8Array {
  if (b.length > 12 && String.fromCharCode(...b.subarray(0, 4)) === "RIFF") return b;
  const h = new DataView(new ArrayBuffer(44)), s = (o: number, t: string) => [...t].forEach((c, i) => h.setUint8(o + i, c.charCodeAt(0)));
  s(0, "RIFF"); h.setUint32(4, 36 + b.length, true); s(8, "WAVEfmt "); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true);
  h.setUint32(24, rate, true); h.setUint32(28, rate * 2, true); h.setUint16(32, 2, true); h.setUint16(34, 16, true); s(36, "data"); h.setUint32(40, b.length, true);
  const out = new Uint8Array(44 + b.length);
  out.set(new Uint8Array(h.buffer)); out.set(b, 44);
  return out;
}

export async function speak(text: string): Promise<Uint8Array | null> {
  const until = Date.now() + 80e3;
  for (const model of MODELS) for (const k of ["GEMINI_API_KEY", "GEMINI_API_KEY_2"]) {
    const id = model + k;
    if (!env(k) || (cool.get(id) ?? 0) > Date.now() || until - Date.now() < 5000) continue;
    const t0 = Date.now();
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": env(k) }, signal: AbortSignal.timeout(Math.min(45e3, until - Date.now())),
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text, speechMetadata: { style: STYLE } }] }],
          generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE } } } },
        }),
      });
      if (!r.ok) {
        const e = (await r.text()).replace(/\s+/g, " ").slice(0, 260);
        if (r.status !== 400) cool.set(id, Date.now() + (r.status === 429 ? (/per.?day|daily/i.test(e) ? 30 * 60e3 : 60e3) : r.status >= 500 ? 15e3 : 15 * 60e3));
        console.log("voice fail", model, k.slice(-2), r.status, e);
        continue;
      }
      const d = await r.json();
      const p = (d.candidates?.[0]?.content?.parts || []).find((x: any) => x?.inlineData?.data)?.inlineData;
      if (!p) { console.log("voice empty", model, JSON.stringify(d).slice(0, 200)); continue; }
      const out = wav(Uint8Array.from(atob(p.data), (c) => c.charCodeAt(0)), Number(/rate=(\d+)/.exec(p.mimeType || "")?.[1]) || 24000);
      console.log("voice ok", model, k.slice(-2), Date.now() - t0, "ms", text.length, "chars", out.length, "bytes");
      return out;
    } catch (e) { cool.set(id, Date.now() + 20e3); console.log("voice err", model, (e as Error).name, Date.now() - t0, "ms"); }
  }
  return null;
}

export async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "POST керек" }, 405);
  let b: any;
  try { b = await req.json(); } catch { return json({ error: "JSON қате" }, 400); }
  const email = await member((req.headers.get("x-hub-token") ?? "").trim());
  if (!email) return json({ error: "Аккаунтқа кір", signin: true }, 401);
  const text = String(b?.text ?? "").replace(/[<>|]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX);
  if (!/\p{L}|\d/u.test(text)) return json({ error: "Мәтін жоқ" }, 400);
  try { if (await over("v:d:" + email, LIM_DAY)) return json({ error: "Бүгінгі дауыс лимиті бітті. Таңғы 05:00-де жаңарады.", limit: true }, 429); }
  catch { return json({ error: "Лимит қызметі қолжетімсіз" }, 503); }
  const a = await speak(text);
  return a ? new Response(a as unknown as BodyInit, { headers: { ...CORS, "Content-Type": "audio/wav" } }) : json({ error: "Дауыс қызметі қазір бос емес. Сәлден соң қайта бас." }, 503);
}
if (Deno.env.get("GROOWIN_TEST") !== "1") Deno.serve(handle);
