// Ортақ ЖИ қабаты: Маэстро чаты мен терең зерттеу осы арқылы сұрайды.
// Бір үлгі не кілт істемесе, келесісіне өтеді. Әр Gemini үлгісінің квотасы бөлек, сондықтан бірнешеуі тізбекте тұрады.
export type Msg = { role: string; content: string };
export type Tier = "chat" | "smart" | "fast" | "critic" | "code" | "review";
export type LlmOut = { text: string; model: string; cut: boolean };
type M = { name: string; url: string; key: string; model: string; tpm?: number; effort?: boolean; json?: boolean; think?: "off" | "low" };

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
// Gemma: Gemini үлгілері бос болмаса, толық нұсқауды сол көтереді (Groq-қа тек қысқасы сыяды). Жоқ не бос болмаса, бірден келесісіне өтеді
const GMA: M = { name: "gemma", url: GEM, key: "GEMINI_API_KEY", model: env("GEMMA_MODEL") || "gemma-4-31b-it" };
const GMO: M = { name: "gemma-or", url: ORT, key: env("OPENROUTER_API_KEY") ? "OPENROUTER_API_KEY" : "MAESTRO_KEY", model: "google/gemma-4-31b-it:free", json: true };
const gemmas = env("OPENROUTER_API_KEY") || !env("MAESTRO_URL") || env("MAESTRO_URL").includes("openrouter.ai") ? [GMA, GMO] : [GMA];
// Nemotron: терең зерттеуде тексеруші-агент, код режимінде Gemini лимиті біткендегі қосалқы. Жай чатқа кірмейді (қазақша жазуы әлсіз)
const NEM: M = env("MAESTRO_KEY")
  ? { name: "nemotron", url: env("MAESTRO_URL") || ORT, key: "MAESTRO_KEY", model: env("RESEARCH_MODEL") || "nvidia/nemotron-3.5-super-vl:free" }
  : { name: "nemotron", url: ORT, key: "OPENROUTER_API_KEY", model: env("RESEARCH_MODEL") || "nvidia/nemotron-3.5-super-vl:free" };

// Код: OpenRouter арқылы болса, ойлауын өшіреміз. Аз ғана ойлауға («low») рұқсат бергенде де 100 с бойы ойлап, бірде-бір жол жазбай үзілген
const NEMC: M = { ...NEM, think: NEM.url === ORT ? "off" : undefined };
const NEMU: M = { ...NEMC, name: "nemotron-ultra", model: "nvidia/nemotron-3-ultra-550b-a55b:free" };
const GLM: M = { ...NEMC, name: "glm", model: "z-ai/glm-5.3:free", think: "low" };

// 3.8 тегін деңгейде жиі бос емес (24 сағатта бірде-бір жауап бермеді), сондықтан lite-тен кейін тұр
const TIERS: Record<Tier, M[]> = {
  chat: [LITE, F36, F38, ...gemmas, G120, CER, MIS, ORF],
  smart: [F36, LITE, F38, ...gemmas, G120, CER, MIS, ORF],
  fast: [LITE, G120, F36, G20, CER, MIS, F38, ORF],
  critic: [NEM, G120, F38, F36, LITE, CER, MIS],
  code: [F36, LITE, F38, NEMC, ...(NEMC.think ? [GLM, NEMU] : []), G120],
  review: [LITE, F36, NEMC], // жазылған кодты тексеріп, түзетеді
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

/** Ағынмен (SSE) оқу: мәтін келе жатқанда onText шақырылады, үнсіз қалса үзіледі */
async function stream(r: Response, beat: () => void, onText: (t: string) => void): Promise<{ text: string; finish: string }> {
  let buf = "", text = "", finish = "";
  const dec = new TextDecoder();
  for await (const chunk of r.body!) {
    buf += dec.decode(chunk, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop()!;
    for (const l of lines) {
      if (!l.startsWith("data:") || l.includes("[DONE]")) continue;
      let d: any;
      try { d = JSON.parse(l.slice(5)); } catch { continue; }
      if (d.error) throw new Error("ағын: " + String(d.error.message || d.error.code || "").slice(0, 120));
      const c = d.choices?.[0];
      if (!c) continue;
      if (c.delta?.content) { text += c.delta.content; onText(text); }
      if (c.delta?.content || c.delta?.reasoning) beat();
      if (c.finish_reason) finish = c.finish_reason;
    }
  }
  if (!finish) throw new Error("ағын үзілді");
  return { text, finish };
}

export async function llm(o: { prefer?: string; again?: boolean; tier: Tier; tag: string; messages: Msg[]; small?: Msg[]; maxTokens: number; json?: boolean; temperature?: number; effort?: "low" | "medium"; until?: number; each?: number; whole?: boolean; onText?: (t: string) => void; first?: number; idle?: number; signal?: AbortSignal; accept?: (t: string) => boolean }): Promise<LlmOut> {
  const until = o.until ?? Date.now() + 110e3;
  const left = () => until - Date.now();
  const size = (l: Msg[]) => estTokens(l.reduce((n, m) => n + m.content.length, 0));
  const est = size(o.messages), estSmall = o.small ? size(o.small) : Infinity;
  if (!told) {
    told = true;
    console.log("llm keys", ["GEMINI_API_KEY", "GEMINI_API_KEY_2", "GROQ_API_KEY", "GROQ_API_KEY_2", "CEREBRAS_API_KEY", "MISTRAL_API_KEY", "OPENROUTER_API_KEY", "TAVILY_API_KEY", "MAESTRO_KEY"].map((k) => k.replace("_API_KEY", "") + (env(k) ? "+" : "-")).join(" "));
  }
  type T = { m: M; k: string; id: string; max: number; msgs: Msg[]; again?: boolean; plain?: boolean };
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
  const line = [...now, ...later.slice(0, 14)];
  // Тексеру үшін: осы үлгі бірінші сұралады (тек кезек жазбасынан келеді, клиент бере алмайды)
  if (o.prefer) line.sort((a, b) => Number(b.m.name === o.prefer) - Number(a.m.name === o.prefer));
  for (const t of line) {
    if (o.signal?.aborted) { errs.push("тоқтатылды"); break; }
    if (left() < 4000) { errs.push("уақыт бітті"); break; }
    const t0 = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined, got = 0;
    try {
      const ac = new AbortController();
      const arm = (ms: number) => { clearTimeout(timer); timer = setTimeout(() => ac.abort(new DOMException("үнсіз", "TimeoutError")), ms); };
      if (o.onText) arm(o.first ?? 45e3);
      const r = await fetch(t.m.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + env(t.k) },
        body: JSON.stringify({
          model: t.m.model, messages: t.msgs, temperature: o.temperature ?? 0.4, max_tokens: t.max,
          ...(o.onText ? { stream: true } : {}),
          ...(t.m.effort ? { reasoning_effort: o.effort ?? "low" } : {}),
          ...(t.m.think ? { reasoning: t.m.think === "off" ? { enabled: false } : { effort: "low" } } : {}),
          ...(o.json && t.m.json && !t.plain ? { response_format: { type: "json_object" } } : {}),
        }),
        signal: AbortSignal.any([AbortSignal.timeout(Math.max(3000, Math.min(o.each ?? 40e3, left() - 1000))), ac.signal, ...(o.signal ? [o.signal] : [])]),
      });
      if (!r.ok) {
        const b = (await r.text().catch(() => "")).replace(/\s+/g, " ");
        // Groq кейде жоқ құралды шақырып қателеседі: дәл сол сұрау екінші ретте әдетте өтеді
        if (r.status === 400 && /tool_use_failed/.test(b) && !t.again) line.splice(line.indexOf(t) + 1, 0, { ...t, again: true });
        // «Бос емес» көбіне бірнеше секундтық: чатта бірінші үлгіні тағы бір рет сұрап көреміз
        if (r.status === 503 && o.again && t === line[0]) line.splice(2, 0, { ...t, again: true });
        const c = coolFor(r.status, b);
        if (c) cool.set(t.id, Date.now() + c);
        errs.push(`${t.id} ${r.status}`);
        console.log("llm fail", o.tag, t.id, r.status, (/quotaId\W+([\w-]+)/.exec(b)?.[1] ?? ""), b.slice(0, 220));
        continue;
      }
      let raw: string, finish: string;
      if (o.onText && !/^application\/json/.test(r.headers.get("content-type") || "")) {
        const s = await stream(r, () => arm(o.idle ?? 25e3), (x) => { got = x.length; o.onText!(x); });
        raw = s.text; finish = s.finish;
      } else {
        const d = await r.json();
        raw = String(d.choices?.[0]?.message?.content ?? ""); finish = d.choices?.[0]?.finish_reason ?? "";
      }
      const text = raw.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
      const bad = !text ? "бос жауап" : o.whole && finish === "length" ? "үзілген" : o.accept && !o.accept(text) ? "пішімі қате" : "";
      if (bad) { errs.push(`${t.id} ${bad}`); console.log("llm bad", o.tag, t.id, bad, text.slice(0, 120)); continue; }
      cool.delete(t.id);
      console.log("llm ok", o.tag, t.id, Date.now() - t0, "ms", text.length);
      return { text, model: t.m.model, cut: finish === "length" };
    } catch (e) {
      if (o.signal?.aborted) { errs.push("тоқтатылды"); break; }
      // Groq JSON құрай алмаса, қызмет сау: сол сұрауды JSON талабынсыз қайталаймыз
      if (/Failed to generate JSON/i.test((e as Error).message) && !t.plain) line.splice(line.indexOf(t) + 1, 0, { ...t, plain: true });
      else cool.set(t.id, Date.now() + 45e3);
      errs.push(`${t.id} ${(e as Error).name}`);
      console.log("llm err", o.tag, t.id, (e as Error).name, Date.now() - t0, "ms", ...(o.onText ? [got, (e as Error).message.slice(0, 120)] : []));
    } finally { clearTimeout(timer); }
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
