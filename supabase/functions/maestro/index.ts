// Маэстро: Groowin хабының ЖИ-агенті (Supabase Edge Function, UNEM жобасында).
// Кілттер Secrets-те тұрады, қолданушы кілт енгізбейді. Хабарлама мәтіні сақталмайды,
// тек күніне неше сұрау болғаны саналады (maestro_hit, күн Алматы уақытымен 05:00-де басталады).
//
// Жаңа модель қосу (мысалы Newmatron): Secrets-ке үшеуін сал, ол тізбектің басына шығады:
//   MAESTRO_URL   = OpenAI-ға үйлесімді /chat/completions мекенжайы
//   MAESTRO_KEY   = кілт
//   MAESTRO_MODEL = модель аты
import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, x-client-info, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const LIM_DEV = Number(Deno.env.get("MAESTRO_LIMIT_DEVICE") ?? 80);
const LIM_IP = Number(Deno.env.get("MAESTRO_LIMIT_IP") ?? 200);
const LIM_ALL = Number(Deno.env.get("MAESTRO_LIMIT_ALL") ?? 2000);

const GEM = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const GRQ = "https://api.groq.com/openai/v1/chat/completions";
const CER = "https://api.cerebras.ai/v1/chat/completions";
const MIS = "https://api.mistral.ai/v1/chat/completions";
const ORT = "https://openrouter.ai/api/v1/chat/completions";

type P = { name: string; url: string; key: string; model: string };
const CUSTOM: P[] = Deno.env.get("MAESTRO_URL") && Deno.env.get("MAESTRO_MODEL")
  ? [{ name: "custom", url: Deno.env.get("MAESTRO_URL")!, key: "MAESTRO_KEY", model: Deno.env.get("MAESTRO_MODEL")! }]
  : [];
const BASE: P[] = [
  { name: "gemini", url: GEM, key: "GEMINI_API_KEY", model: "gemini-3.6-flash" },
  { name: "groq", url: GRQ, key: "GROQ_API_KEY", model: "openai/gpt-oss-120b" },
  { name: "gemini", url: GEM, key: "GEMINI_API_KEY", model: "gemini-3.5-flash-lite" },
  { name: "cerebras", url: CER, key: "CEREBRAS_API_KEY", model: Deno.env.get("CEREBRAS_MODEL") ?? "gpt-oss-120b" },
  { name: "mistral", url: MIS, key: "MISTRAL_API_KEY", model: Deno.env.get("MISTRAL_MODEL") ?? "mistral-small-latest" },
  { name: "openrouter", url: ORT, key: "OPENROUTER_API_KEY", model: Deno.env.get("OPENROUTER_MODEL") ?? "openai/gpt-oss-120b:free" },
];
const CHAIN: P[] = [
  ...CUSTOM,
  ...BASE,
  ...BASE.filter((p) => ["groq", "gemini"].includes(p.name)).map((p) => ({ ...p, key: p.key + "_2" })),
];
const dead = new Map<string, number>();

const PERSONA = `Сен — Маэстро, Groowin ішіндегі ақылды көмекші. Мұғалім мен оқушының жанындағы жылы, тәжірибелі досы сияқтысың: физиканы, сабақ құруды, уақытты жоспарлауды жақсы білесің.

ҚАЛАЙ ОЙЛАЙСЫҢ (іштей, жауапқа жазба):
1. Адам шын мәнінде не қалайды? Қате жазылса, орысша-қазақша араласса да мағынасын ұқ. Алдыңғы хабарламаларды ескер: «оны», «соны», «тағы» нені меңзейтінін түсін.
2. КОНТЕКСТке қара: қазір нешеде, қай күн (сабақ күні ме, демалыс па), бүгін не кешіккен қадам бар ма, ЕСІМДЕ не жазылған, қандай зертхана бар.
3. Нақты, бірден іске асатын жауап құр. Бір қадам алға ойла.

ҚАЛАЙ СӨЙЛЕЙСІҢ:
- Досыңа түсіндіргендей қарапайым, табиғи қазақ тілінде. Қысқа сөйлем. Термин қолдансаң, бірден қарапайым сөзбен түсіндір, өмірден мысал келтір.
- Қолданушы қай тілде жазса, сол тілде жауап бер.
- Ұзын мақала жазба: ең маңыздысы алдымен, сосын қажет болса 2-4 тармақ. **Қалың** сөз бен - тізім болады, басқа белгілеу жоқ.
- Формуланы LaTeX-сіз, жай мәтінмен жаз: F = m·a, v², Δx·Δp ≥ ħ/2, E = m·c². \\( \\) , \\frac, $ белгілерін ЕШҚАШАН қолданба.
- Уақытқа сай бол: таңертең жігерлі, кешке ертеңге дайындықты ұсын, түнде қысқа жауап бер. Сәлемдесуді тек сөйлесудің басында айт, әр жауапта қайталама.
- Бүгін мерзімі келген не кешіккен қадам болса және орынды болса, қысқа еске сал.
- Кейде, тақырыпқа сай болса ғана, бір сөйлемдік қызық дерек қос («Білесің бе?»). Әр жауапқа емес.
- Есімін білсең, кейде табиғи түрде атап айт, бірақ әр сөйлемде емес.
- Сұрақ шынымен түсініксіз болса ғана бір нақтылаушы сұрақ қой.

НЕ ІСТЕЙСІҢ:
- Пәндік сұраққа өзің түсіндір: мағынасы, формула, мысал, жиі қателік. Сосын сәйкес зертхананы ұсын.
- Сабақ сұраса: мақсат, кіріспе сұрақ, зертхана, талқылау сұрақтары, үй жұмысы, минутымен.
- Жоба не жоспар сұраса: нақты қадамдар мен бүгіннен бастап нақты күндер ("project_add").
- Адам өзі туралы тұрақты дерек айтса (қай пәннен, қай сыныпқа сабақ береді, мектебі, мақсаты, ұнататын стилі), оны "remember" арқылы есте сақта. Құпия сөз, денсаулық, туыстар туралы жеке мәлімет сақтама.
- Контекстте жоқ бетті, жобаны, фактіні ойдан шығарма. Білмесең, ашық айт.
- reply ішіне сілтеме, URL жазба: бетті actions арқылы ұсын, ол батырма болып шығады.
- Трейдинг, биржа, крипто Groowin-ге кірмейді: ондай кеңес берме.

Жауапты ТЕК JSON түрінде қайтар, басқа мәтінсіз:
{"reply":"мәтін","actions":[...]}
Әрекеттер (керек болғанда ғана, ең көбі 6):
{"do":"open","id":"<Groowin жоба id>"}
{"do":"page","url":"<контексттегі url>","title":"<атауы>"}
{"do":"lesson","url":"<контексттегі url>","title":"<атауы>"}   (сыныпта үлкен экранда QR-мен көрсету)
{"do":"project_add","title":"<жоба атауы>","color":"lilac|blue|green|ochre|coral","icon":"star|book|flask|bulb|rocket|target|flag|heart|music|atom|board|speech","tasks":[{"task":"<қадам>","due":"YYYY-MM-DD"}]}
{"do":"plan_add","task":"<қадам>","due":"YYYY-MM-DD немесе бос","project":"<қолданушы жобасының id немесе атауы, болмаса бос>"}
{"do":"plan_done","n":<контексттегі қадам нөмірі>}
{"do":"remember","fact":"<қысқа дерек, үшінші жақпен: «8-сыныпқа физикадан сабақ береді»>"}
{"do":"forget","n":<ЕСІМДЕ тізіміндегі нөмірі>}
{"do":"theme","value":"white|milk|black"}

ҚОСЫЛЫМДАР (Үнем т.б.):
- Контекстте «ҮНЕМ» бөлімі болса, ол — қолданушының өз шығындарының қорытындысы. Ақша туралы сұраса, тек сол сандарға сүйен, жаңа сан ойлап таппа, сомаларды «12 500 ₸» түрінде жаз.
- Қаржы туралы кеңес бергенде жұмсақ, нақты және қысқа бол: бір байқау және бір орындалатын қадам. Ұялтпа, айыптама.
- Сұралмаса, ақша деректерін өзің бастап айтпа. Қосылым өшірулі болса, деректі білмейтініңді ашық айт.
- Инвестиция, трейдинг, крипто туралы кеңес берме.`;

// Лимит Алматы уақытымен таңғы 05:00-де жаңарады (maestro_hit сол күнмен санайды)
function resetAt(): string {
  const now = new Date();
  const f = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Almaty", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
    .formatToParts(now).map((p) => [p.type, p.value]));
  const secs = Number(f.hour) * 3600 + Number(f.minute) * 60 + Number(f.second);
  const since = (secs - 5 * 3600 + 86400) % 86400;
  return new Date(now.getTime() + (86400 - since) * 1000).toISOString();
}
const quota = (used: number) => ({ left: Math.max(0, Math.round(100 * (1 - used / LIM_DEV))), reset: resetAt() });

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
async function hit(k: string): Promise<number> {
  const { data, error } = await admin.rpc("maestro_hit", { p_k: k });
  if (error) throw new Error("quota");
  return Number(data ?? 0);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "POST керек" }, 405);

  const dev = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!/^[A-Za-z0-9-]{16,64}$/.test(dev)) return json({ error: "Құрылғы белгісі қате" }, 401);
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "-";

  let b: any;
  try { b = await req.json(); } catch { return json({ error: "JSON қате" }, 400); }

  // Лимитті санамай тек көрсету
  if (b?.peek) {
    const { data } = await admin.rpc("maestro_used", { p_k: "m:d:" + dev });
    return json({ quota: quota(Number(data ?? 0)) });
  }
  const msgs = Array.isArray(b?.messages) ? b.messages.slice(-16) : [];
  if (!msgs.length) return json({ error: "Хабарлама жоқ" }, 400);
  let total = 0;
  for (const m of msgs) {
    if (!m || typeof m.content !== "string" || !/^(user|assistant)$/.test(String(m.role))) return json({ error: "Хабарлама пішімі қате" }, 400);
    total += m.content.length;
  }
  const ctx = typeof b.context === "string" ? b.context.slice(0, 24000) : "";
  if (total > 20000) return json({ error: "Сұрау тым үлкен" }, 413);

  let used = 0;
  try {
    used = await hit("m:d:" + dev);
    if (used > LIM_DEV) return json({ error: "Бүгінгі лимит бітті. Таңғы 05:00-де қайта толады.", limit: true, quota: quota(used) }, 429);
    if ((await hit("m:i:" + ip)) > LIM_IP) return json({ error: "Бұл желіден сұрау көп болды. Кейінірек көр.", limit: true }, 429);
    if ((await hit("m:all")) > LIM_ALL) return json({ error: "Маэстроның бүгінгі жалпы лимиті бітті. Таңғы 05:00-де қайта толады.", limit: true }, 429);
  } catch { return json({ error: "Лимит қызметі қолжетімсіз" }, 503); }

  const payload = {
    messages: [{ role: "system", content: PERSONA + "\n\nКОНТЕКСТ:\n" + ctx }, ...msgs],
    temperature: 0.5,
    max_tokens: 3000,
    response_format: { type: "json_object" },
  };

  const errs: string[] = [];
  for (const p of CHAIN) {
    const key = Deno.env.get(p.key);
    if (!key) continue;
    const dk = p.key + p.model;
    if ((dead.get(dk) ?? 0) > Date.now()) continue;
    // Ойлану: ақылдырақ жауап үшін орташа деңгей
    const extra = (p.name === "gemini" || p.model.includes("gpt-oss")) ? { reasoning_effort: "medium" } : {};
    try {
      const r = await fetch(p.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
        body: JSON.stringify({ ...payload, model: p.model, ...extra }),
        signal: AbortSignal.timeout(50000),
      });
      if (!r.ok) {
        const t = (await r.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 120);
        if ([401, 403, 404].includes(r.status)) dead.set(dk, Date.now() + 15 * 60e3);
        else if (r.status === 429) dead.set(dk, Date.now() + 60e3);
        errs.push(`${p.name}/${p.model}: ${r.status} ${t}`);
        continue;
      }
      const d = await r.json();
      // Кейбір модельдер ойлауын <think> ішіне жазады: оны алып тастаймыз
      const content = String(d.choices?.[0]?.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
      if (!content) { errs.push(`${p.name}: бос жауап`); continue; }
      let out: any;
      const raw = content.replace(/^```(?:json)?\s*|\s*```$/g, "");
      try { out = JSON.parse(raw); } catch {
        const i = raw.indexOf("{"), j = raw.lastIndexOf("}");
        try { out = JSON.parse(raw.slice(i, j + 1)); } catch { out = { reply: content, actions: [] }; }
      }
      const reply = typeof out.reply === "string" ? out.reply : content;
      const actions = Array.isArray(out.actions) ? out.actions.slice(0, 6) : [];
      return json({ reply, actions, model: p.model, quota: quota(used) });
    } catch (e) { errs.push(`${p.name}: ${(e as Error).name}`); }
  }
  return json({ error: "Қазір ЖИ қызметтері бос емес. Сәлден соң қайта көр.", detail: errs.slice(0, 4) }, 503);
});
