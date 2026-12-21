// Терең зерттеу: Маэстроның «іздеп тауып бер» режимі (UNEM жобасы).
// 1) Жоспар: күшті модель (OpenRouter, әдепкі Nemotron Ultra) сұрақты 3-5 іздеу сұрауына бөледі.
// 2) Іздеу: Gemini + Google Search (grounding) әр сұрау бойынша нақты дерек пен сілтеме әкеледі.
// 3) Қорытынды: сол модель табылғанды салыстырып, қазақша есеп жазады, дереккөзге [1] сілтемемен.
// Кілттер Secrets-те: OPENROUTER_API_KEY, GEMINI_API_KEY. Модель: RESEARCH_MODEL, болмаса nvidia/nemotron-3.5-super-vl:free (MAESTRO_MODEL қолданылмайды).
// Кіру Маэстромен бірдей: hub_access тізіміндегі Groowin аккаунты керек.
import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, x-client-info, apikey, x-hub-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;
const LIM_DAY = Number(Deno.env.get("RESEARCH_LIMIT_DEVICE") ?? 20);
// Күшті модель: Маэстроның MAESTRO_URL/KEY/MODEL баптауы (Nemotron), болмаса OpenRouter
const LLM_URL = Deno.env.get("MAESTRO_URL") ?? "https://openrouter.ai/api/v1/chat/completions";
const llmKey = () => Deno.env.get("MAESTRO_KEY") || Deno.env.get("OPENROUTER_API_KEY") || "";
const MODEL = Deno.env.get("RESEARCH_MODEL") ?? "nvidia/nemotron-3.5-super-vl:free";
const GEM_MODEL = Deno.env.get("RESEARCH_SEARCH_MODEL") ?? Deno.env.get("GEMINI_MODEL") ?? "gemini-3.5-flash-lite";
const GEM = (m: string) => `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`;

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const AUTH_URL = "https://bllkkofusnxwuynuvvnn.supabase.co/auth/v1/user";
const AUTH_KEY = "sb_publishable_Snu16I4gPs3EFSrYfjUl0g_6pdvuIRi";
const okTok = new Map<string, { until: number; role: string }>();
async function allowed(token: string): Promise<false | string> {
  if (!token || token.length > 32000) return false;
  const hit = okTok.get(token);
  if (hit && hit.until > Date.now()) return hit.role;
  const r = await fetch(AUTH_URL, { headers: { apikey: AUTH_KEY, Authorization: "Bearer " + token }, signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (!r || !r.ok) return false;
  const u = await r.json();
  // Негізгі пошта + байланған аккаунттардың (Google т.б.) расталған поштасы
  const all = [u?.email, ...(Array.isArray(u?.identities) ? u.identities.filter((i: any) => i?.identity_data?.email_verified !== false).map((i: any) => i?.identity_data?.email ?? i?.email) : [])];
  const emails = [...new Set(all.map((e) => String(e || "").trim().toLowerCase()).filter((e) => e.includes("@")))];
  if (!emails.length) return false;
  const { data } = await admin.from("hub_access").select("email,role").in("email", emails).limit(10);
  if (!data?.length) return false;
  const role = data.some((x: any) => x.role === "admin") ? "admin" : "user";
  okTok.set(token, { until: Date.now() + 10 * 60e3, role });
  if (okTok.size > 500) okTok.delete(okTok.keys().next().value!);
  return role;
}


// Тегін модельдерге минутына 20 сұраныс: лимитке тірелсек, ортақ тоқтау қойып, сәл күтеміз (барлық модельді бос шапқылаудың орнына)
let minuteUntil = 0;
async function minuteWait(h: Headers, body: string) {
  const m = body.match(/X-RateLimit-Reset"\s*:\s*"?(\d{12,})/);
  const reset = m ? Number(m[1]) : Number(h.get("x-ratelimit-reset") || 0);
  const until = reset > Date.now() ? reset : Date.now() + 15e3;
  minuteUntil = Math.max(minuteUntil, until);
  const w = Math.min(minuteUntil - Date.now(), 20e3);
  if (w > 0) await new Promise((r) => setTimeout(r, w + 300));
}

// OpenRouter-де тегін модельдердің тірі тізімі: негізгі модель істен шықса (DEGRADED), келесісіне ауысамыз
let freeCache: { at: number; ids: string[] } = { at: 0, ids: [] };
const badModel = new Map<string, number>();
async function candidates(): Promise<string[]> {
  if (Date.now() - freeCache.at > 30 * 60e3) {
    try {
      const base = LLM_URL.replace(/\/chat\/completions.*$/, "");
      const r = await fetch(base + "/models", { signal: AbortSignal.timeout(8000) });
      if (r.ok) {
        const d = await r.json();
        const ids = (d.data || [])
          .filter((m: any) => String(m.id).endsWith(":free") && /text/.test(String(m.architecture?.modality || "text")) && !/image|audio|video|embed|guard|safety/i.test(String(m.id)))
          .sort((a: any, b: any) => (b.context_length || 0) - (a.context_length || 0))
          .map((m: any) => String(m.id)).slice(0, 12);
        freeCache = { at: Date.now(), ids };
      }
    } catch { /* тізімсіз де жалғасады */ }
  }
  return [MODEL, ...freeCache.ids.filter((x) => x !== MODEL)].filter((m) => (badModel.get(m) ?? 0) < Date.now()).slice(0, 5);
}

// Күшті модель: алдымен OpenRouter (Nemotron Ultra), болмаса Gemini (іздеусіз)
async function think(system: string, user: string, maxTokens: number): Promise<{ text: string; model: string }> {
  const key = llmKey();
  if (!key) console.log("research think: no LLM key (MAESTRO_KEY / OPENROUTER_API_KEY)");
  if (key) {
    for (const model of await candidates()) {
      try {
        const r = await fetch(LLM_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + key, "X-Title": "Groowin Maestro" },
          body: JSON.stringify({ model, temperature: 0.4, max_tokens: maxTokens, reasoning: { effort: "low" }, messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
          signal: AbortSignal.timeout(50000),
        });
        if (r.ok) {
          const d = await r.json();
          const text = String(d.choices?.[0]?.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
          if (text) return { text, model };
          console.log("research think empty", model);
        } else {
          const eb = (await r.text().catch(() => "")).slice(0, 1000);
          console.log("research think fail", model, r.status, eb.slice(0, 160));
          if (r.status === 429 && /per-min/.test(eb)) { await minuteWait(r.headers, eb); continue; }
          if (r.status !== 429 || model === MODEL) badModel.set(model, Date.now() + 5 * 60e3);
        }
      } catch (e) { console.log("research think err", model, (e as Error).name); badModel.set(model, Date.now() + 2 * 60e3); }
    }
  }
  // Басқа провайдерлер (Маэстро кілттері): Groq, Cerebras, Mistral
  for (const p of EXTRA) {
    const k = Deno.env.get(p.key);
    if (!k || (badModel.get(p.name) ?? 0) > Date.now()) continue;
    try {
      const r = await fetch(p.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + k },
        body: JSON.stringify({ model: p.model, temperature: 0.4, max_tokens: Math.min(maxTokens, 8000), messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
        signal: AbortSignal.timeout(45000),
      });
      if (!r.ok) { console.log("research think fail", p.name, r.status, (await r.text().catch(() => "")).slice(0, 120)); badModel.set(p.name, Date.now() + 3 * 60e3); continue; }
      const d = await r.json();
      const text = String(d.choices?.[0]?.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
      if (text) return { text, model: p.name + "/" + p.model };
    } catch (e) { console.log("research think err", p.name, (e as Error).name); badModel.set(p.name, Date.now() + 2 * 60e3); }
  }
  const out = await gemini(system + "\n\n" + user, false, maxTokens);
  return { text: out.text, model: GEM_MODEL };
}
const EXTRA = [
  { name: "groq", url: "https://api.groq.com/openai/v1/chat/completions", key: "GROQ_API_KEY", model: "openai/gpt-oss-120b" },
  { name: "cerebras", url: "https://api.cerebras.ai/v1/chat/completions", key: "CEREBRAS_API_KEY", model: Deno.env.get("CEREBRAS_MODEL") ?? "gpt-oss-120b" },
  { name: "mistral", url: "https://api.mistral.ai/v1/chat/completions", key: "MISTRAL_API_KEY", model: Deno.env.get("MISTRAL_MODEL") ?? "mistral-small-latest" },
];

type Src = { title: string; url: string };
// Іздеу квотасы модель мен кілт бойынша бөлек: бәрін кезекпен байқап, 429 болғанын 10 минутқа тастаймыз
const SEARCH_MODELS = (Deno.env.get("RESEARCH_SEARCH_MODELS") ?? GEM_MODEL)
  .split(",").map((x) => x.trim()).filter(Boolean);
const dead = new Map<string, number>();
async function gemini(prompt: string, search: boolean, maxTokens = 2048): Promise<{ text: string; sources: Src[] }> {
  const keys = ["GEMINI_API_KEY", "GEMINI_API_KEY_2"].map((k) => Deno.env.get(k)).filter(Boolean) as string[];
  if (!keys.length) throw new Error("no gemini key");
  const models = search ? SEARCH_MODELS : [GEM_MODEL];
  for (const model of models) {
    for (let ki = 0; ki < keys.length; ki++) {
      const id = `${model}|${ki}|${search}`;
      if ((dead.get(id) ?? 0) > Date.now()) continue;
      try {
        const r = await fetch(GEM(model) + "?key=" + encodeURIComponent(keys[ki]), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            ...(search ? { tools: [{ google_search: {} }] } : {}),
            generationConfig: { temperature: 0.3, maxOutputTokens: maxTokens },
          }),
          signal: AbortSignal.timeout(60000),
        });
        if (!r.ok) {
          const body = (await r.text().catch(() => "")).replace(/\s+/g, " ");
          console.log("research gemini fail", model, "key" + ki, r.status, body.slice(0, 380));
          if (r.status === 429 || r.status === 404 || r.status === 400 || r.status === 403) dead.set(id, Date.now() + 10 * 60e3);
          continue;
        }
        const d = await r.json();
        const c = d.candidates?.[0];
        const text = (c?.content?.parts || []).map((p: any) => p.text || "").join("").trim();
        const sources = (c?.groundingMetadata?.groundingChunks || []).map((g: any) => ({ title: String(g.web?.title || ""), url: String(g.web?.uri || "") })).filter((x: Src) => /^https:\/\//.test(x.url));
        if (!text) { console.log("research gemini empty", model); continue; }
        if (search) console.log("research search ok", model, "key" + ki, sources.length);
        return { text, sources };
      } catch (e) { console.log("research gemini err", model, (e as Error).name); }
    }
  }
  throw new Error("gemini unavailable");
}

// Резерв: OpenRouter web-плагині (Gemini квотасы бітсе). Кредит керек: әр іздеу бірнеше цент
async function orSearch(prompt: string): Promise<{ text: string; sources: Src[] }> {
  const key = llmKey();
  if (!key) { console.log("research or-search: no LLM key"); throw new Error("no llm key"); }
  for (const model of await candidates()) {
    try {
      const r = await fetch(LLM_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + key, "X-Title": "Groowin Maestro" },
        body: JSON.stringify({ model, max_tokens: 1500, temperature: 0.3, plugins: [{ id: "web", max_results: 6 }], messages: [{ role: "user", content: prompt }] }),
        signal: AbortSignal.timeout(50000),
      });
      if (!r.ok) { console.log("research or-search fail", model, r.status, (await r.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 200)); if (r.status === 429) { await minuteWait(r.headers, ""); break; } if (model === MODEL) badModel.set(model, Date.now() + 5 * 60e3); continue; }
      const d = await r.json();
      const m = d.choices?.[0]?.message;
      const text = String(m?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
      const sources = (m?.annotations || []).filter((a: any) => a?.type === "url_citation").map((a: any) => ({ title: String(a.url_citation?.title || ""), url: String(a.url_citation?.url || "") })).filter((x: Src) => /^https:\/\//.test(x.url));
      if (!text) continue;
      console.log("research or-search ok", model, sources.length);
      return { text, sources };
    } catch (e) { console.log("research or-search err", model, (e as Error).name); }
  }
  throw new Error("or-search: no model worked");
}

// Gemini квотасы бітсе: DuckDuckGo HTML нәтижесі (кілтсіз). Тақырып + үзінді + үздік 2 беттің мәтіні
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const strip = (h: string) => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/\s+/g, " ").trim();
async function ddgSearch(query: string): Promise<{ text: string; sources: Src[] }> {
  const r = await fetch("https://html.duckduckgo.com/html/", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": UA, "Accept-Language": "ru,kk;q=0.8,en;q=0.5" },
    body: "q=" + encodeURIComponent(query) + "&kl=kz-ru",
    signal: AbortSignal.timeout(12000),
  });
  if (!r.ok) { console.log("research ddg fail", r.status); throw new Error("ddg " + r.status); }
  const html = await r.text();
  const items: { title: string; url: string; snip: string }[] = [];
  const heads = [...html.matchAll(/<a[^>]+class="result__a"[^>]*>([\s\S]*?)<\/a>/g)];
  for (let k = 0; k < heads.length && items.length < 8; k++) {
    const h = heads[k];
    const hv = h[0].match(/href="([^"]+)"/);
    if (!hv) continue;
    let u = hv[1].replace(/&amp;/g, "&");
    const g = u.match(/[?&]uddg=([^&]+)/);
    if (g) u = decodeURIComponent(g[1]);
    if (u.startsWith("//")) u = "https:" + u;
    if (!/^https:\/\//.test(u) || /duckduckgo\.com/.test(u)) continue;
    const seg = html.slice(h.index! + h[0].length, heads[k + 1]?.index ?? html.length);
    const sn = seg.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/);
    items.push({ title: strip(h[1]), url: u, snip: strip(sn ? sn[1] : "") });
  }
  if (!items.length) { console.log("research ddg empty", html.length); throw new Error("ddg empty"); }
  const pages = await Promise.all(items.slice(0, 2).map(async (it) => {
    try {
      const pr = await fetch(it.url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(6000) });
      if (!pr.ok || !/text\/html/.test(pr.headers.get("content-type") || "")) return "";
      return strip((await pr.text()).slice(0, 200000)).slice(0, 1800);
    } catch { return ""; }
  }));
  console.log("research ddg ok", items.length);
  const text = items.map((it, i) => `- ${it.title}: ${it.snip}`).join("\n") + pages.map((t, i) => t ? `\n\nБет мәтіні (${items[i].url}):\n${t}` : "").join("");
  return { text, sources: items.map((it) => ({ title: it.title, url: it.url })) };
}

const PLAN = `Сен зерттеуші-агентсің. Қолданушының сұрағын Google-да іздеуге арналған 5-8 нақты іздеу сұрауына бөл.
Сұраулар әртүрлі қырын қамтысын (тізім, пікірлер/рейтинг, баға, мекенжай, ресми сайт, жаңалық). Қазақстан туралы болса, орысша да сұрау қос.
Тақырыпқа сай дереккөздерді таңда да, сұрауға қос:
- орын, кафе, қызмет, дүкен: "2gis отзывы <қала>", "site:instagram.com", "site:threads.net";
- тауар, баға: "kaspi.kz", "olx.kz", "krisha.kz" (үй);
- пікір, тәжірибе: "site:reddit.com", "site:youtube.com", "site:tiktok.com";
- факт, ғылым, оқу: "wikipedia", ресми сайттар (gov.kz, edu), ғылыми мақалалар;
- жаңалық: "tengrinews", "zakon.kz", "kursiv.media".
Сурет көрсету пайдалы болса (зат, құбылыс, жануар, орын, құрылғы, сызба), "image" өрісіне ағылшынша 2-4 сөздік сурет іздеу сұрауын жаз, болмаса "".
ТЕК JSON қайтар: {"queries":["...","..."],"image":"..."}`;

const GAP = `Сен зерттеуші-агентсің. Төменде сұрақ пен әзірге табылған деректер бар. Не жетіспейтінін анықта: қайшылық, тексерілмеген сан, көрінбеген қырлар, басқа дереккөздер (Instagram, 2GIS, Threads, Reddit, ресми сайт). Соған 2-3 жаңа, ӨЗГЕ іздеу сұрауын жаз (бұрынғыны қайталама). Жетеді деп есептесең, бос тізім бер.
ТЕК JSON қайтар: {"queries":["..."]}`;

const WRITE = `Сен Маэстросың: Groowin хабының ақылды зерттеуші-агенті. Төменде қолданушының сұрағы мен интернеттен табылған деректер (нөмірленген дереккөздерімен) бар.
Қазақша, нақты, құрылымды есеп жаз:
- Басында бір-екі сөйлеммен негізгі жауап.
- Сосын тізім: әр нәрсе бір жолда, **атауы** — нақты дерек (рейтинг, пікір саны, баға, мекенжай, не жақсы/не жаман), соңында дереккөз нөмірі [2].
- Деректер бір-біріне қайшы болса, айт. Табылмағанын ойдан шығарма, «табылмады» де.
- Сілтемелерді мәтінге жазба, тек [n] нөмірін қой: тізім төменде өзі шығады.
- Толық және терең жаз: кемінде 6-10 тармақ, әрқайсысында нақты сан, дереккөз. Соңында қысқа салыстырмалы қорытынды («не таңдау керек, неге»).
- Дереккөздерді салыстыр: 2ГИС пен Instagram/Threads/TikTok/Reddit пікірлерін бөлек атап, олар бір-біріне сәйкес пе, жоқ па, айт. Бір ғана дереккөзге сүйенген дерекке «бір дереккөз» деп белгі қой.
- Тізімді рейтингпен немесе пікір санымен реттеп, ең жақсысын бірінші қой.
- Соңында бір жолмен: келесі не істеуге болады.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "POST керек" }, 405);
  const dev = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!/^[A-Za-z0-9-]{16,64}$/.test(dev)) return json({ error: "Құрылғы белгісі қате" }, 401);
  // Фондық тапсырма күйі: құрылғы белгісі + жасырын job id жеткілікті (телефон қосымшасы хабарлама үшін сұрайды)
  if (req.headers.get("content-type")?.includes("json")) {
    const pb = await req.clone().json().catch(() => null);
    if (pb?.poll) {
      const id = String(pb.poll);
      if (!/^[0-9a-f-]{36}$/.test(id)) return json({ error: "job қате" }, 400);
      const { data } = await admin.from("maestro_jobs").select("status,result,question").eq("id", id).eq("device", dev).maybeSingle();
      if (!data) return json({ error: "job табылмады" }, 404);
      return json({ status: data.status, question: data.question, result: data.status === "done" || data.status === "error" ? data.result : null });
    }
  }
  const role = await allowed((req.headers.get("x-hub-token") ?? "").trim());
  if (!role) return json({ error: "Терең зерттеу тек Groowin-ге рұқсаты бар адамдарға ашық. Аккаунтқа кір.", signin: true }, 401);

  let b: any;
  try { b = await req.json(); } catch { return json({ error: "JSON қате" }, 400); }
  const q = String(b?.question || "").trim().slice(0, 1500);
  if (q.length < 3) return json({ error: "Не іздейін? Сұрақты жаз." }, 400);
  const before = Array.isArray(b?.history) ? b.history.slice(-4).map((m: any) => `${m.role === "user" ? "Қолданушы" : "Маэстро"}: ${String(m.content || "").slice(0, 600)}`).join("\n") : "";

  // Жылдам іздеу (quick): Маэстро жаңалық, баға, соңғы оқиғаны білу үшін. Жоспарсыз, бір сұраныс, жеке лимит.
  if (b?.quick) {
    try {
      const { data, error } = await admin.rpc("maestro_hit", { p_k: "s:d:" + dev });
      if (error) throw error;
      if (role !== "admin" && Number(data ?? 0) > 80) return json({ error: "Бүгінгі жылдам іздеу лимиті бітті", limit: true }, 429);
    } catch { return json({ error: "Лимит қызметі қолжетімсіз" }, 503); }
    const ask1 = `Google-да ізде және ең соңғы нақты деректі қысқа жаз (күні, сандар, атаулар). Тек табылғанды жаз, ойдан қоспа. Бүгінгі күн: ${new Date().toISOString().slice(0, 10)}.\nІздеу: ${q}`;
    try {
      const f = await gemini(ask1, true).catch(() => ddgSearch(q)).catch(() => orSearch(ask1));
      return json({ reply: f.text.slice(0, 4000), sources: f.sources.slice(0, 8) });
    } catch { return json({ error: "Интернеттен іздей алмадым" }, 502); }
  }
  try {
    const { data, error } = await admin.rpc("maestro_hit", { p_k: "r:d:" + dev });
    if (error) throw error;
    if (role !== "admin" && Number(data ?? 0) > LIM_DAY) return json({ error: `Бүгінгі терең зерттеу лимиті бітті (${LIM_DAY}). Таңғы 05:00-де қайта толады.`, limit: true }, 429);
  } catch { return json({ error: "Лимит қызметі қолжетімсіз" }, 503); }

  const runDeep = async (): Promise<{ status: number; body: Record<string, unknown> }> => {
  const t0 = Date.now();
  // 1) Жоспар
  let queries: string[] = [];
  let image = "";
  let model = "";
  try {
    const p = await think(PLAN, (before ? "Алдыңғы әңгіме:\n" + before + "\n\n" : "") + "Сұрақ: " + q, 3000);
    model = p.model;
    const m = p.text.match(/\{[\s\S]*\}/);
    const j = m ? JSON.parse(m[0]) : {};
    queries = (Array.isArray(j.queries) ? j.queries : []).filter((x: unknown) => typeof x === "string" && x.trim()).slice(0, 8);
    if (typeof j.image === "string") image = j.image.trim().slice(0, 80);
  } catch (e) { console.log("research plan err", (e as Error).message); }
  if (!queries.length) queries = [q];
  // Әлеуметтік желі мен пікір дереккөздері: модель ұмытса да қосылады (Instagram, Threads, TikTok, Reddit, 2GIS, YouTube)
  const short = q.replace(/\s+/g, " ").slice(0, 120);
  const have = (re: RegExp) => queries.some((x) => re.test(x));
  const social = [
    !have(/instagram/i) ? `site:instagram.com ${short}` : "",
    !have(/threads/i) ? `site:threads.net ${short}` : "",
    !have(/tiktok/i) ? `site:tiktok.com ${short}` : "",
    !have(/reddit/i) ? `site:reddit.com ${short}` : "",
    !have(/2gis|2гис/i) ? `2gis отзывы ${short}` : "",
    !have(/youtube/i) ? `site:youtube.com ${short}` : "",
  ].filter(Boolean);
  for (const x of social) if (queries.length < 9) queries.push(x);

  // 2) Іздеу (параллель)
  const ask = (x: string) => `Google-да ізде және нақты деректерді жаз (атаулар, сандар, рейтинг, пікірлер, баға, мекенжай, күні). Тек табылғанды жаз, ойдан қоспа.\nІздеу: ${x}`;
  const found = await Promise.all(queries.slice(0, 9).map((x) =>
    gemini(ask(x), true).catch(() => ddgSearch(x)).catch(() => orSearch(ask(x)))
      .catch(() => ({ text: "", sources: [] as Src[] }))));
  const sources: Src[] = [];
  const idx = (s: Src) => { let i = sources.findIndex((y) => y.url === s.url); if (i < 0) { sources.push(s); i = sources.length - 1; } return i + 1; };
  const notes = found.map((f, i) => f.text ? `### Іздеу: ${queries[i]}\nДереккөздер: ${f.sources.slice(0, 8).map((s) => `[${idx(s)}] ${s.title}`).join(", ") || "жоқ"}\n${f.text.slice(0, 3500)}` : "").filter(Boolean);
  // 2б) Екінші айналым: Nemotron табылғанды қарап, жетпегенін толықтыратын жаңа сұраулар ұсынады
  if (notes.length && Date.now() - t0 < 80000) {
    try {
      const g = await think(GAP, `Сұрақ: ${q}\n\nӘзір табылғаны (қысқаша):\n${notes.map((n) => n.slice(0, 700)).join("\n---\n")}\n\nЖасалған сұраулар: ${queries.join(" | ")}`, 2500);
      const m2 = g.text.match(/\{[\s\S]*\}/);
      const more: string[] = ((m2 ? JSON.parse(m2[0]) : {}).queries || []).filter((x: unknown) => typeof x === "string" && x.trim() && !queries.includes(x as string)).slice(0, 3);
      if (more.length) {
        const f2 = await Promise.all(more.map((x) => gemini(ask(x), true).catch(() => ddgSearch(x)).catch(() => orSearch(ask(x))).catch(() => ({ text: "", sources: [] as Src[] }))));
        f2.forEach((f, i) => {
          if (!f.text) return;
          found.push(f); queries.push(more[i]);
          notes.push(`### Іздеу: ${more[i]}\nДереккөздер: ${f.sources.slice(0, 8).map((s) => `[${idx(s)}] ${s.title}`).join(", ") || "жоқ"}\n${f.text.slice(0, 3500)}`);
        });
      }
    } catch (e) { console.log("research gap err", (e as Error).message); }
  }
  // Интернет іздеуі жұмыс істемесе де жауапсыз қалдырмаймыз: жалпы білімнен жауап береміз, бірақ ашық айтамыз
  if (!notes.length) {
    console.log("research no results", queries.length);
    try {
      const w = await think("Сен Маэстросың. Қазақша, нақты, қысқа жауап бер. Интернетке қолжетімсіз: тек сенімді білгеніңді жаз, нақты баға, рейтинг, мекенжай, пікір сандарын ойдан шығарма, білмесең «тексеру керек» де.", q, 4000);
      return { status: 200, body: { reply: "⚠ Интернеттен іздей алмадым, сондықтан жауап жалпы білімнен. Нақты деректі (баға, пікір, мекенжай) тексер.\n\n" + w.text, sources: [], queries: [], image, model: w.model } };
    } catch { return { status: 502, body: { error: "Іздеу қызметі әзірге жауап бермейді. Бірнеше минуттан соң қайта көр." } }; }
  }

  // 3) Қорытынды
  let reply = "";
  try {
    const w = await think(WRITE, `Сұрақ: ${q}\n\nТАБЫЛҒАН ДЕРЕКТЕР:\n${notes.join("\n\n")}`, 9000);
    reply = w.text; model = w.model;
  } catch (e) { console.log("research write err", (e as Error).message); }
  if (!reply) reply = found.map((f) => f.text).filter(Boolean).join("\n\n").slice(0, 6000);
  console.log("research ok", model, queries.length, sources.length, Date.now() - t0, "ms");
  return { status: 200, body: { reply, sources: sources.slice(0, 20), queries: queries.slice(0, 8), image, model } };
  };

  if (b?.bg) {
    const { data: job, error: je } = await admin.from("maestro_jobs").insert({ device: dev, question: q }).select("id").single();
    if (je || !job) return json({ error: "Фондық тапсырма құрылмады" }, 503);
    admin.from("maestro_jobs").delete().lt("created_at", new Date(Date.now() - 3 * 864e5).toISOString()).then(() => {}, () => {});
    const work = runDeep().then(async (r) => {
      await admin.from("maestro_jobs").update({ status: r.status === 200 ? "done" : "error", result: r.body, finished_at: new Date().toISOString() }).eq("id", job.id);
    }).catch(async (e) => {
      console.log("research bg err", (e as Error).message);
      await admin.from("maestro_jobs").update({ status: "error", result: { error: "Зерттеу аяқталмады" }, finished_at: new Date().toISOString() }).eq("id", job.id);
    });
    if (typeof EdgeRuntime !== "undefined" && EdgeRuntime) EdgeRuntime.waitUntil(work); else await work;
    return json({ job: job.id });
  }
  const r = await runDeep();
  return json(r.body, r.status);
});
