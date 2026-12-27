// Ортақ ЖИ қабаты: Маэстро чаты мен терең зерттеу осы арқылы сұрайды.
// Бір үлгі не кілт істемесе, келесісіне өтеді. Әр Gemini үлгісінің квотасы бөлек, сондықтан бірнешеуі тізбекте тұрады.
export type Msg = { role: string; content: string };
export type Tier = "chat" | "smart" | "fast" | "critic" | "code" | "coder2";
export type LlmOut = { text: string; model: string; cut: boolean };
type M = { name: string; url: string; key: string; model: string; tpm?: number; effort?: boolean; json?: boolean; think?: boolean };

const env = (k: string) => Deno.env.get(k) || "";
const GEM = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const GRQ = "https://api.groq.com/openai/v1/chat/completions";
const ORT = "https://openrouter.ai/api/v1/chat/completions";

const LITE: M = { name: "gemini-lite", url: GEM, key: "GEMINI_API_KEY", model: env("GEMINI_MODEL") || "gemini-3.5-flash-lite", effort: true, json: true };
const F36: M = { name: "gemini-3.6", url: GEM, key: "GEMINI_API_KEY", model: "gemini-3.6-flash", effort: true, json: true };
const F38: M = { name: "gemini-3.8", url: GEM, key: "GEMINI_API_KEY", model: "gemini-3.8-flash", effort: true, json: true };
// Groq тегін деңгейі минутына ~8000 токен: үлкен сұрау бәрібір қайтарылады, сондықтан оны ең соңына қалдырамыз
const G120: M = { name: "groq-120b", url: GRQ, key: "GROQ_API_KEY", model: "openai/gpt-oss-120b", tpm: 8000, effort: true, json: true };
const G20: M = { name: "groq-20b", url: GRQ, key: "GROQ_API_KEY", model: "openai/gpt-oss-20b", tpm: 8000, effort: true, json: true };
const CER: M = { name: "cerebras", url: "https://api.cerebras.ai/v1/chat/completions", key: "CEREBRAS_API_KEY", model: env("CEREBRAS_MODEL") || "gpt-oss-120b", effort: true, json: true };
const MIS: M = { name: "mistral", url: "https://api.mistral.ai/v1/chat/completions", key: "MISTRAL_API_KEY", model: env("MISTRAL_MODEL") || "mistral-small-latest", json: true };
const ORF: M = { name: "openrouter", url: ORT, key: "OPENROUTER_API_KEY", model: env("OPENROUTER_MODEL") || "openai/gpt-oss-120b:free" };
// Nemotron: терең зерттеуде тексеруші-агент, код режимінде бірінші жазушы. Жай чатқа кірмейді (қазақша жазуы әлсіз)
const NEM: M = env("MAESTRO_KEY")
  ? { name: "nemotron", url: env("MAESTRO_URL") || ORT, key: "MAESTRO_KEY", model: env("RESEARCH_MODEL") || "nvidia/nemotron-3.5-super-vl:free" }
  : { name: "nemotron", url: ORT, key: "OPENROUTER_API_KEY", model: env("RESEARCH_MODEL") || "nvidia/nemotron-3.5-super-vl:free" };

// Код: OpenRouter арқылы болса, ойлауын шектейміз, әйтпесе бүкіл лимитті ойға жұмсап, бос жауап қайтарады
const NEMC: M = { ...NEM, think: NEM.url === ORT };
const NEMU: M = { ...NEMC, name: "nemotron-ultra", model: "nvidia/nemotron-3-ultra-550b-a55b:free" };
const GLM: M = { ...NEMC, name: "glm", model: "z-ai/glm-5.3:free" };

const TIERS: Record<Tier, M[]> = {
  chat: [LITE, F36, F38, G120, CER, MIS, ORF],
  smart: [F38, F36, LITE, G120, CER, MIS, ORF],
  fast: [LITE, G120, F36, G20, CER, MIS, F38, ORF],
  critic: [NEM, G120, F38, F36, LITE, CER, MIS],
  // Groq мұнда жоқ: минутына 8000 токенге тұтас бағдарлама сыймайды
  code: NEMC.think ? [NEMC, NEMU] : [NEMC],
  coder2: NEMC.think ? [F38, GLM, F36, LITE] : [F38, F36, LITE],
};

const keysOf = (base: string) => [base, base + "_2"].filter((k, i, a) => env(k) && a.findIndex((x) => env(x) === env(k)) === i);
const cool = new Map<string, number>();
let told = false;

// Кирилл мәтінінде 1 токенге шамамен 2,2 таңба (сақтықпен)
export const estTokens = (chars: number) => Math.ceil(chars / 2.2);
export const coolFor = (status: number, body: string) =>
  [401, 403, 404].includes(status) ? 15 * 60e3
    : status === 429 ? (/per.?day|daily/i.test(body) ? 30 * 60e3 : 60e3)
    : status >= 500 ? 20e3 : 0;

export async function llm(o: { tier: Tier; tag: string; messages: Msg[]; small?: Msg[]; maxTokens: number; json?: boolean; temperature?: number; effort?: "low" | "medium"; until?: number; each?: number; whole?: boolean; accept?: (t: string) => boolean }): Promise<LlmOut> {
  const until = o.until ?? Date.now() + 110e3;
  const left = () => until - Date.now();
  const size = (l: Msg[]) => estTokens(l.reduce((n, m) => n + m.content.length, 0));
  const est = size(o.messages), estSmall = o.small ? size(o.small) : Infinity;
  if (!told) {
    told = true;
    console.log("llm keys", ["GEMINI_API_KEY", "GEMINI_API_KEY_2", "GROQ_API_KEY", "GROQ_API_KEY_2", "CEREBRAS_API_KEY", "MISTRAL_API_KEY", "OPENROUTER_API_KEY", "TAVILY_API_KEY", "MAESTRO_KEY"].map((k) => k.replace("_API_KEY", "") + (env(k) ? "+" : "-")).join(" "));
  }
  type T = { m: M; k: string; id: string; max: number; msgs: Msg[] };
  const now: T[] = [], later: T[] = [];
  for (const m of TIERS[o.tier]) {
    keysOf(m.key).forEach((k) => {
      const id = m.name + (k.endsWith("_2") ? "#2" : "");
      // Минуттық лимиті тар үлгіге (Groq) толық сұрау сыймаса, қысқа нұсқасы (small) барады: нашар болса да жауап бар
      let room = m.tpm ? m.tpm - 200 - est : Infinity, msgs = o.messages;
      if (room < Math.min(1500, o.maxTokens) && m.tpm && o.small) { room = m.tpm - 200 - estSmall; msgs = o.small; }
      const t = { m, k, id, msgs, max: Math.min(o.maxTokens, room === Infinity ? 1e9 : Math.max(room, 1000)) };
      if (room < Math.min(1500, o.maxTokens) || (cool.get(id) ?? 0) > Date.now()) later.push(t); else now.push(t);
    });
  }
  const errs: string[] = [];
  // later: суып тұрған не үлкен сұрау сыймайтындар. Басқасы қалмаса, бәрібір байқап көреміз
  for (const t of [...now, ...later.slice(0, 8)]) {
    if (left() < 4000) { errs.push("уақыт бітті"); break; }
    const t0 = Date.now();
    try {
      const r = await fetch(t.m.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + env(t.k) },
        body: JSON.stringify({
          model: t.m.model, messages: t.msgs, temperature: o.temperature ?? 0.4, max_tokens: t.max,
          ...(t.m.effort ? { reasoning_effort: o.effort ?? "low" } : {}),
          ...(t.m.think ? { reasoning: { effort: "low" } } : {}),
          ...(o.json && t.m.json ? { response_format: { type: "json_object" } } : {}),
        }),
        signal: AbortSignal.timeout(Math.max(3000, Math.min(o.each ?? 40e3, left() - 1000))),
      });
      if (!r.ok) {
        const b = (await r.text().catch(() => "")).replace(/\s+/g, " ");
        const c = coolFor(r.status, b);
        if (c) cool.set(t.id, Date.now() + c);
        errs.push(`${t.id} ${r.status}`);
        console.log("llm fail", o.tag, t.id, r.status, b.slice(0, 220));
        continue;
      }
      const d = await r.json();
      const text = String(d.choices?.[0]?.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
      const bad = !text ? "бос жауап" : o.whole && d.choices?.[0]?.finish_reason === "length" ? "үзілген" : o.accept && !o.accept(text) ? "пішімі қате" : "";
      if (bad) { errs.push(`${t.id} ${bad}`); console.log("llm bad", o.tag, t.id, bad, text.slice(0, 120)); continue; }
      cool.delete(t.id);
      console.log("llm ok", o.tag, t.id, Date.now() - t0, "ms", text.length);
      return { text, model: t.m.model, cut: d.choices?.[0]?.finish_reason === "length" };
    } catch (e) {
      cool.set(t.id, Date.now() + 45e3);
      errs.push(`${t.id} ${(e as Error).name}`);
      console.log("llm err", o.tag, t.id, (e as Error).name, Date.now() - t0, "ms");
    }
  }
  console.log("llm all failed", o.tag, "est", est, errs.join(" | ").slice(0, 500));
  throw Object.assign(new Error("llm: " + errs.join(" | ")), { errs });
}

/** Модель JSON-ды мәтін ішіне орап жіберсе де оқимыз */
export function parseJson(t: string): any {
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  for (const s of [t.slice(a, b + 1), t.slice(a, b + 1).replace(/\\(?!["\\/bfnrtu])/g, "\\\\")]) { try { return JSON.parse(s); } catch { /* келесісі */ } }
  return null;
}
