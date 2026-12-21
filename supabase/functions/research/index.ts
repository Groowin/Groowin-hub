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
// Бір провайдердің бірнеше кілті: НАМЕ, НАМЕ_2 (біреуі лимитке тірелсе, екіншісі жұмыс істейді)
const keyNames = (b: string) => [b, b + "_2", b + "2"].map((k) => Deno.env.get(k)).filter(Boolean) as string[];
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

// Күшті модель: алдымен Nemotron (MODEL), сәтсіз/баяу болса Groq/Cerebras/Mistral, содан басқа тегін модельдер, соңында Gemini.
// until: жалпы мерзім (мс). Ол өтсе, ұзақ күтпей лақтырады, сонда зерттеу тұрып қалмайды.
async function think(system: string, user: string, maxTokens: number, until = Infinity, tmo = 25000, fast = false): Promise<{ text: string; model: string }> {
  const left = () => until - Date.now();
  const cap = (x: number) => Math.max(3000, Math.min(x, left() - 1500));
  const msgs = [{ role: "system", content: system }, { role: "user", content: user }];
  const key = llmKey();
  if (!key) console.log("research think: no LLM key (MAESTRO_KEY / OPENROUTER_API_KEY)");
  const orTry = async (model: string, t: number): Promise<{ text: string; model: string } | null> => {
    try {
      const r = await fetch(LLM_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + key, "X-Title": "Groowin Maestro" },
        body: JSON.stringify({ model, temperature: 0.4, max_tokens: maxTokens, reasoning: { effort: "low" }, messages: msgs }),
        signal: AbortSignal.timeout(t),
      });
      if (r.ok) {
        const d = await r.json();
        const text = String(d.choices?.[0]?.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
        if (text) return { text, model };
        console.log("research think empty", model);
      } else {
        const eb = (await r.text().catch(() => "")).slice(0, 1000);
        console.log("research think fail", model, r.status, eb.slice(0, 160));
        if (r.status === 429 && /per-min/.test(eb)) { await minuteWait(r.headers, eb); return null; }
        if (r.status !== 429 || model === MODEL) badModel.set(model, Date.now() + 5 * 60e3);
      }
    } catch (e) { console.log("research think err", model, (e as Error).name); badModel.set(model, Date.now() + 2 * 60e3); }
    return null;
  };
  const cands = key ? await candidates() : [];
  // 1) Негізгі модель (Nemotron)
  if (!fast && cands[0] && left() > 6000) { const o = await orTry(cands[0], cap(tmo)); if (o) return o; }
  // 2) Жылдам провайдерлер (Маэстро кілттері)
  for (const p of EXTRA.flatMap((e) => keyNames(e.key).map((k, i) => ({ ...e, k, id: e.name + i })))) {
    if (left() < 6000) break;
    if ((badModel.get(p.id) ?? 0) > Date.now()) continue;
    try {
      const r = await fetch(p.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + p.k },
        body: JSON.stringify({ model: p.model, temperature: 0.4, max_tokens: Math.min(maxTokens, 8000), messages: msgs }),
        signal: AbortSignal.timeout(cap(35000)),
      });
      if (!r.ok) { console.log("research think fail", p.id, r.status, (await r.text().catch(() => "")).slice(0, 120)); badModel.set(p.id, Date.now() + 3 * 60e3); continue; }
      const d = await r.json();
      const text = String(d.choices?.[0]?.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
      if (text) return { text, model: p.name + "/" + p.model };
    } catch (e) { console.log("research think err", p.id, (e as Error).name); badModel.set(p.id, Date.now() + 2 * 60e3); }
  }
  // 3) Басқа тегін модельдер: екіден артық байқамаймыз
  for (const model of cands.slice(1, 3)) {
    if (left() < 8000) break;
    const o = await orTry(model, cap(15000)); if (o) return o;
  }
  // 4) Gemini (іздеусіз)
  if (left() < 8000) throw new Error("deadline");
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
  const keys = keyNames("GEMINI_API_KEY");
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

// Ашық бет оқуға болмайтын желілер: кірусіз мазмұн көрінбейді, сондықтан «дереккөз» болып саналмайды
const WALL = /(^|\.)(instagram\.com|threads\.net|threads\.com|tiktok\.com|facebook\.com|fb\.com|x\.com|twitter\.com)$/i;
const okSrc = (s: Src) => { try { return !WALL.test(new URL(s.url).hostname); } catch { return false; } };

// Іздеу API-лері (кілт болса): Tavily немесе Brave. Gemini квотасына тәуелсіз, нақты мәтін қайтарады
async function apiSearch(query: string): Promise<{ text: string; sources: Src[] }> {
  const tav = Deno.env.get("TAVILY_API_KEY");
  const brave = Deno.env.get("BRAVE_API_KEY");
  if (tav) {
    const r = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + tav },
      body: JSON.stringify({ query, search_depth: "basic", max_results: 8, include_answer: false }),
      signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) { console.log("research tavily fail", r.status, (await r.text().catch(() => "")).slice(0, 120)); throw new Error("tavily " + r.status); }
    const d = await r.json();
    const res = (d.results || []).filter((x: any) => /^https:\/\//.test(String(x.url)) && okSrc({ title: "", url: String(x.url) }));
    if (!res.length) throw new Error("tavily empty");
    console.log("research tavily ok", res.length);
    return { text: res.map((x: any) => `- ${x.title}: ${String(x.content || "").slice(0, 700)}`).join("\n"), sources: res.map((x: any) => ({ title: String(x.title || ""), url: String(x.url) })) };
  }
  if (brave) {
    const r = await fetch("https://api.search.brave.com/res/v1/web/search?count=10&country=KZ&q=" + encodeURIComponent(query), {
      headers: { Accept: "application/json", "X-Subscription-Token": brave },
      signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) { console.log("research brave fail", r.status, (await r.text().catch(() => "")).slice(0, 120)); throw new Error("brave " + r.status); }
    const d = await r.json();
    const res = (d.web?.results || []).filter((x: any) => /^https:\/\//.test(String(x.url)) && okSrc({ title: "", url: String(x.url) }));
    if (!res.length) throw new Error("brave empty");
    console.log("research brave ok", res.length);
    const strip2 = (h: string) => String(h || "").replace(/<[^>]+>/g, "");
    return { text: res.map((x: any) => `- ${strip2(x.title)}: ${strip2(x.description)} ${(x.extra_snippets || []).map(strip2).join(" ")}`.slice(0, 900)).join("\n"), sources: res.map((x: any) => ({ title: strip2(x.title), url: String(x.url) })) };
  }
  throw new Error("no search api key");
}

// Тікелей құралдар (кілтсіз, ашық API). Қате болса ештеңе қайтармайды, зерттеу жалғасады.
type Tool = { text: string; sources: Src[] };
const clean = (x: unknown) => String(x ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
async function hhTool(kw: string): Promise<Tool | null> {
  const t = kw.replace(/[^\p{L}\p{N}\s+#.-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 100);
  if (t.length < 2) return null;
  const r = await fetch("https://api.hh.ru/vacancies?area=40&per_page=15&text=" + encodeURIComponent(t), { headers: { "User-Agent": "GroowinMaestro/1.0", "HH-User-Agent": "GroowinMaestro/1.0" }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) { console.log("research hh fail", r.status, (await r.text().catch(() => "")).slice(0, 120)); return null; }
  const d = await r.json();
  const items = (d.items || []).filter((x: any) => /^https:\/\//.test(String(x.alternate_url))).slice(0, 15);
  if (!items.length) { console.log("research hh empty"); return null; }
  const sal = (s: any) => (s ? [s.from ? "от " + s.from : "", s.to ? "до " + s.to : "", s.currency || ""].filter(Boolean).join(" ") : "зарплата не указана");
  console.log("research hh ok", items.length);
  return {
    text: items.map((x: any) => `- ${clean(x.name)} | ${clean(x.employer?.name)} | ${clean(x.area?.name)} | ${sal(x.salary)} | ${clean(x.snippet?.requirement).slice(0, 220)}`).join("\n"),
    sources: items.map((x: any) => ({ title: clean(x.name) + " — " + clean(x.employer?.name) + " (hh)", url: String(x.alternate_url) })),
  };
}
async function osmTool(place: string): Promise<Tool | null> {
  const t = place.replace(/\s+/g, " ").trim().slice(0, 120);
  if (t.length < 3) return null;
  const r = await fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&extratags=1&limit=5&countrycodes=kz&accept-language=ru&q=" + encodeURIComponent(t), { headers: { "User-Agent": "GroowinMaestro/1.0" }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) { console.log("research osm fail", r.status); return null; }
  const items: any[] = await r.json();
  if (!Array.isArray(items) || !items.length) { console.log("research osm empty"); return null; }
  console.log("research osm ok", items.length);
  return {
    text: items.map((x) => { const e = x.extratags || {}; return `- ${clean(x.name || x.display_name)} (${x.type}) | ${clean(x.display_name)} | тел: ${e.phone || e["contact:phone"] || "жоқ"} | сайт: ${e.website || e["contact:website"] || "жоқ"} | жұмыс уақыты: ${e.opening_hours || "жоқ"}`; }).join("\n"),
    sources: items.map((x) => ({ title: clean(x.name || x.display_name).slice(0, 80) + " (OpenStreetMap)", url: `https://www.openstreetmap.org/${x.osm_type}/${x.osm_id}` })),
  };
}
async function wikiTool(topic: string): Promise<Tool | null> {
  const t = topic.replace(/\s+/g, " ").trim().slice(0, 100);
  if (t.length < 2) return null;
  const r = await fetch("https://ru.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrlimit=2&prop=extracts&exintro=1&explaintext=1&exlimit=2&origin=*&gsrsearch=" + encodeURIComponent(t), { signal: AbortSignal.timeout(10000) });
  if (!r.ok) { console.log("research wiki fail", r.status); return null; }
  const d = await r.json();
  const pages: any[] = Object.values(d.query?.pages || {});
  if (!pages.length) return null;
  console.log("research wiki ok", pages.length);
  return {
    text: pages.map((x) => `- ${clean(x.title)}: ${clean(x.extract).slice(0, 1200)}`).join("\n"),
    sources: pages.map((x) => ({ title: clean(x.title) + " (Wikipedia)", url: "https://ru.wikipedia.org/?curid=" + x.pageid })),
  };
}

// Бір сұраудың іздеу тізбегі: API (кілт болса) → Gemini (квота үнемделеді) → DDG → OpenRouter. Әрқайсысы сәтсіз болса, бос.
async function search(x: string, ask: (x: string) => string, useGemini: boolean): Promise<{ text: string; sources: Src[] }> {
  const empty = { text: "", sources: [] as Src[] };
  return apiSearch(x)
    .catch(() => (useGemini ? gemini(ask(x), true) : Promise.reject(new Error("skip"))))
    .catch(() => ddgSearch(x))
    .catch(() => (Deno.env.get("OPENROUTER_WEB") === "1" ? orSearch(ask(x)) : Promise.reject(new Error("skip"))))
    .catch(() => empty);
}

const PLAN = `Сен зерттеуші-агентсің. Қолданушының сұрағын Google-да іздеуге арналған 4-6 нақты іздеу сұрауына бөл.
АЛДЫМЕН сұрақтың түрін анықта (мекеме/орын, жұмыс, баға, факт, жаңалық, пікір) және сол түрде ең ықтимал дұрыс дерек беретін дереккөзді БІРІНШІ сұрауға қой. Мысалы: мекеме мен мектеп үшін 2gis пен ресми сайт, вакансия үшін hh.kz пен Telegram, баға үшін kaspi/olx, факт үшін Wikipedia мен ресми сайт.
Сұраулар әртүрлі қырын қамтысын (тізім, пікірлер/рейтинг, баға, мекенжай, ресми сайт, жаңалық). Қазақстан туралы болса, орысша да сұрау қос.
Тақырыпқа сай дереккөздерді сұрауға қос:
- орын, кафе, қызмет, мектеп, дүкен: "2gis" (қала атымен), ресми сайт, "отзывы";
- жұмыс, вакансия: "hh.kz", "site:t.me" (ашық Telegram арналары);
- тауар, баға: "kaspi.kz", "olx.kz", "krisha.kz" (үй);
- пікір, тәжірибе: "site:reddit.com", "site:youtube.com";
- факт, ғылым, оқу: "wikipedia", ресми сайттар (gov.kz, edu), ғылыми мақалалар;
- жаңалық: "tengrinews", "zakon.kz", "kursiv.media".
Instagram, Threads, TikTok ашық бет емес (кіруді сұрайды), оларға "site:" сұрауын жазба.
Қосымша ашық құралдар (тек керек болса, әйтпесе ""):
- "jobs": жұмыс/вакансия сұрағы болса, hh.kz-те іздеуге орысша 1-3 сөз (мысалы "учитель физики Уральск"), болмаса "";
- "place": нақты орын/мекеме болса, оның атауы мен қаласы (мысалы "IT лицей Уральск"), болмаса "";
- "wiki": жалпы тақырып/ұғым болса, Wikipedia-да іздейтін сөз, болмаса "".
Сурет көрсету пайдалы болса (зат, құбылыс, жануар, орын, құрылғы, сызба), "image" өрісіне ағылшынша 2-4 сөздік сурет іздеу сұрауын жаз, болмаса "".
ТЕК JSON қайтар: {"queries":["...","..."],"image":"...","jobs":"","place":"","wiki":""}`;

const GAP = `Сен зерттеуші-агентсің. Төменде сұрақ пен әзірге табылған деректер бар. Не жетіспейтінін анықта: қайшылық, тексерілмеген сан, көрінбеген қырлар, басқа ашық дереккөздер (2GIS, Reddit, ресми сайт, hh.kz, Telegram арналары). Соған 2-3 жаңа, ӨЗГЕ іздеу сұрауын жаз (бұрынғыны қайталама). Жетеді деп есептесең, бос тізім бер.
ТЕК JSON қайтар: {"queries":["..."]}`;

const FACTS = `Сен дерек жинаушы-агентсің. Төменде қолданушы сұрағы мен іздеу нәтижелері бар (нөмірленген дереккөздермен). Тек сұраққа ҚАТЫСТЫ нақты деректерді алып шық: атауы, мекенжай, телефон, жұмыс уақыты, рейтинг, пікір саны, баға, жалақы, күні, сан. Мәзір, жарнама, «Иконка», «Отзывы» сияқты бет қалдығы, басқа тақырып, басқа мекеме туралы дерек, ескірген дерек: ТАСТА. Әр дерекке қай дереккөзден екенін нөмірімен жаз. Бір затты әртүрлі дереккөз әртүрлі айтса (мысалы әртүрлі мекенжай), екеуін де жеке дерек етіп жаз, біріктірме.
ТЕК JSON: {"facts":[{"f":"дерек бір сөйлеммен","s":[1,3],"t":"мекенжай|телефон|уақыт|рейтинг|баға|жалақы|сипаттама|басқа"}]}. 40 дерекке дейін.`;

const CHECK = `Сен тексеруші-агентсің. Төменде сұрақ және жинаушы шығарған деректер тізімі (индекспен). Міндетің:
1) Әр дерек сұраққа сай ма, дұрыс мекемеге/затқа қатысты ма, тексер. Бөтен мекемеге қатысты, ескірген, күмәнді деректі "drop" тізіміне қос.
2) Бір нәрсе бойынша дерек қайшы болса (әртүрлі мекенжай, телефон, баға), қайсысы шынайы екенін шеш: мекеменің ресми сайты > 2ГИС > басқа сайт; бірнеше дереккөз растаса, сол басым. Шеше алмасаң, қайшылықты ашық көрсет.
3) Тек бір дереккөзге сүйенген маңызды деректі "single" деп белгіле.
ТЕК JSON: {"keep":[индекс],"drop":[индекс],"single":[индекс],"conflicts":[{"about":"не туралы","options":["А (дереккөз)","Б (дереккөз)"],"best":"ең сенімдісі немесе белгісіз","why":"неге"}],"confidence":"жоғары|орташа|төмен"}`;

const WRITE = `Сен Маэстросың: Groowin хабының ақылды көмекшісі. Төменде қолданушының сұрағы мен интернеттен табылып, басқа агент тексерген деректер (нөмірленген дереккөздерімен) бар. Деректер тізімінде жоқ нәрсені жазба. Қайшылық болса, табиғи түрде айт.
Адаммен сөйлескендей жаз: еркін, жылы, сенімді, ақылды досындай. Есеп, анкета, робот үлгісі болмасын. Өзіңді таныстырма, бірден жауаптан баста.
- Алдымен 1-2 сөйлеммен нақты жауабын айт, сосын қажетін ғана тізіп бер. Қалай тұрса солай: қысқа сұраққа қысқа жауап.
- Тізім болса, әр нәрсе бір жолда: **атауы** — нақты дерек (рейтинг, пікір саны, баға, жалақы, мекенжай, телефон), соңында дереккөз нөмірі [2]. Ең ықтималы мен ең жақсысын бірінші қой.
- Дереккөз нөмірін ТЕК сол дерек шынымен жазылған жерге қой. «Табылмады» деген нәрсеге нөмір қоюға болмайды, оларды бір-бірлеп тізбе.
- Дерек жетпесе, мұны адамша ашық айт («мұны нақты таба алмадым, себебі…») да, не істеуге болатынын ұсын (2ГИС, ресми сайт, звондау). Ойдан сан, атау, пікір шығарма.
- Деректер қайшы болса, айт. Бір ғана дереккөзге сүйенген фактіні «бір дереккөз ғана айтады» деп белгіле.
- Сілтемелерді мәтінге жазба, тек [n] қой: тізім төменде өзі шығады.
- Дерек мол болса, толық жаз (6-10 тармақ) және соңында «мен болсам мынаны таңдар едім, өйткені…» деп қысқа ой айт. Соңында бір жолмен келесі қадамды ұсын.`;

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
      const { data } = await admin.from("maestro_jobs").select("status,result,question,created_at").eq("id", id).eq("device", dev).maybeSingle();
      if (!data) return json({ error: "job табылмады" }, 404);
      // Функция тоқтап қалса, тапсырма мәңгі «running» болмасын: 3,5 минуттан соң қате деп белгілейміз
      if (data.status === "running" && Date.now() - new Date(data.created_at).getTime() > 210e3) {
        const res = { error: "Зерттеу ұзаққа созылып тоқтап қалды. Қайта көр." };
        await admin.from("maestro_jobs").update({ status: "error", result: res, finished_at: new Date().toISOString() }).eq("id", id).eq("status", "running");
        return json({ status: "error", question: data.question, result: res });
      }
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
      const f = await apiSearch(q).catch(() => gemini(ask1, true)).catch(() => ddgSearch(q));
      return json({ reply: f.text.slice(0, 4000), sources: f.sources.filter(okSrc).slice(0, 8) });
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
  const targ = { jobs: "", place: "", wiki: "" };
  try {
    const p = await think(PLAN, (before ? "Алдыңғы әңгіме:\n" + before + "\n\n" : "") + "Сұрақ: " + q, 3000, t0 + 28000, 18000);
    model = p.model;
    const m = p.text.match(/\{[\s\S]*\}/);
    const j = m ? JSON.parse(m[0]) : {};
    queries = (Array.isArray(j.queries) ? j.queries : []).filter((x: unknown) => typeof x === "string" && x.trim()).slice(0, 8);
    if (typeof j.image === "string") image = j.image.trim().slice(0, 80);
    for (const k of ["jobs", "place", "wiki"] as const) if (typeof j[k] === "string") targ[k] = j[k].trim().slice(0, 100);
  } catch (e) { console.log("research plan err", (e as Error).message); }
  if (!queries.length) queries = [q];
  // 2) Іздеу (параллель): іздеу сұраулары + ашық құралдар (hh.kz, OpenStreetMap, Wikipedia)
  const ask = (x: string) => `Google-да ізде және нақты деректерді жаз (атаулар, сандар, рейтинг, пікірлер, баға, мекенжай, күні). Тек табылғанды жаз, ойдан қоспа.\nІздеу: ${x}`;
  const qs = queries.slice(0, 7);
  const safe = (n: string, p: Promise<Tool | null> | null) => (p ? p.catch((e) => { console.log("research", n, "err", (e as Error).name); return null; }) : Promise.resolve(null));
  const [found, tl] = await Promise.all([
    Promise.all(qs.map((x, i) => search(x, ask, i < 4))),
    Promise.all([safe("hh", targ.jobs ? hhTool(targ.jobs) : null), safe("osm", targ.place ? osmTool(targ.place) : null), safe("wiki", targ.wiki ? wikiTool(targ.wiki) : null)]),
  ]);
  const labels = qs.slice();
  [["hh.kz вакансиялары", tl[0]], ["OpenStreetMap (мекенжай, байланыс)", tl[1]], ["Wikipedia", tl[2]]].forEach(([n, t]) => {
    if (t && (t as Tool).text) { found.push(t as Tool); labels.push(String(n)); }
  });
  const sources: Src[] = [];
  const idx = (s: Src) => { let i = sources.findIndex((y) => y.url === s.url); if (i < 0) { sources.push(s); i = sources.length - 1; } return i + 1; };
  const note = (label: string, f: { text: string; sources: Src[] }) => `### Іздеу: ${label}\nДереккөздер: ${f.sources.filter(okSrc).slice(0, 8).map((s) => `[${idx(s)}] ${s.title}`).join(", ") || "жоқ"}\n${f.text.slice(0, 3500)}`;
  const notes = found.map((f, i) => (f.text ? note(labels[i], f) : "")).filter(Boolean);
  // 2б) Екінші айналым: модель табылғанды қарап, жетпегенін толықтыратын жаңа сұраулар ұсынады
  if (notes.length && Date.now() - t0 < 40000) {
    try {
      const g = await think(GAP, `Сұрақ: ${q}\n\nӘзір табылғаны (қысқаша):\n${notes.map((n) => n.slice(0, 700)).join("\n---\n")}\n\nЖасалған сұраулар: ${labels.join(" | ")}`, 2500, t0 + 58000, 15000);
      const m2 = g.text.match(/\{[\s\S]*\}/);
      const more: string[] = ((m2 ? JSON.parse(m2[0]) : {}).queries || []).filter((x: unknown) => typeof x === "string" && x.trim() && !labels.includes(x as string)).slice(0, 3);
      if (more.length) {
        const f2 = await Promise.all(more.map((x) => search(x, ask, true)));
        f2.forEach((f, i) => {
          if (!f.text) return;
          found.push(f); labels.push(more[i]);
          notes.push(note(more[i], f));
        });
      }
    } catch (e) { console.log("research gap err", (e as Error).message); }
  }
  queries.length = 0; queries.push(...labels);
  // Интернет іздеуі жұмыс істемесе де жауапсыз қалдырмаймыз: жалпы білімнен жауап береміз, бірақ ашық айтамыз
  if (!notes.length) {
    console.log("research no results", queries.length);
    try {
      const w = await think("Сен Маэстросың. Қазақша, нақты, қысқа жауап бер. Интернетке қолжетімсіз: тек сенімді білгеніңді жаз, нақты баға, рейтинг, мекенжай, пікір сандарын ойдан шығарма, білмесең «тексеру керек» де.", q, 4000, t0 + 125000);
      return { status: 200, body: { reply: "⚠ Іздеу қызметтері жауап бермеді (Google квотасы бітті), сондықтан жауап жалпы білімнен, интернеттен тексерілмеген. Нақты деректі (баға, пікір, мекенжай, жалақы) тексер.\n\n" + w.text, sources: [], queries: [], image, model: w.model } };
    } catch { return { status: 502, body: { error: "Іздеу қызметі әзірге жауап бермейді. Бірнеше минуттан соң қайта көр." } }; }
  }

  // 3) Агенттер тізбегі: дерек жинаушы -> тексеруші -> жазушы
  const jparse = (t: string) => { const m = t.match(/\{[\s\S]*\}/); return m ? JSON.parse(m[0]) : {}; };
  let facts: { f: string; s: number[]; t?: string }[] = [];
  try {
    const x = await think(FACTS, `Сұрақ: ${q}\n\nІЗДЕУ НӘТИЖЕЛЕРІ:\n${notes.map((n) => n.slice(0, 2400)).join("\n\n")}`, 5000, t0 + 88000, 20000, true);
    facts = (jparse(x.text).facts || []).filter((y: any) => y && typeof y.f === "string" && y.f.trim()).slice(0, 40).map((y: any) => ({ f: String(y.f).slice(0, 300), s: (Array.isArray(y.s) ? y.s : []).map(Number).filter((n: number) => n > 0 && n <= sources.length).slice(0, 4), t: y.t }));
  } catch (e) { console.log("research facts err", (e as Error).message); }
  let ck: any = null;
  if (facts.length && Date.now() - t0 < 88000) {
    try {
      const c = await think(CHECK, `Сұрақ: ${q}\n\nДЕРЕКТЕР:\n${facts.map((y, i) => `${i}. ${y.f} ${y.s.map((n) => "[" + n + "]").join("")}`).join("\n")}\n\nДереккөздер:\n${sources.map((x, i) => `[${i + 1}] ${x.title} ${x.url}`).join("\n").slice(0, 3500)}`, 3500, t0 + 108000, 20000, true);
      ck = jparse(c.text);
    } catch (e) { console.log("research check err", (e as Error).message); }
  }
  const idxOk = (n: unknown) => Number.isInteger(n) && (n as number) >= 0 && (n as number) < facts.length;
  const dropSet = new Set<number>((ck?.drop || []).filter(idxOk));
  const keepList = Array.isArray(ck?.keep) && ck.keep.length ? (ck.keep as unknown[]).filter(idxOk) as number[] : facts.map((_, i) => i);
  const keep = keepList.filter((i) => !dropSet.has(i));
  const single = new Set<number>((ck?.single || []).filter(idxOk));
  const factLines = keep.map((i) => `- ${facts[i].f} ${facts[i].s.map((n) => "[" + n + "]").join("")}${single.has(i) ? " (бір дереккөз)" : ""}`);
  const conflictLines = (Array.isArray(ck?.conflicts) ? ck.conflicts : []).slice(0, 6).map((c: any) => `- ${String(c.about || "").slice(0, 80)}: ${(Array.isArray(c.options) ? c.options : []).map(String).join(" | ").slice(0, 300)}. Ең сенімдісі: ${String(c.best || "белгісіз").slice(0, 200)}. ${String(c.why || "").slice(0, 200)}`);
  console.log("research agents", "facts", facts.length, "keep", keep.length, "conflicts", conflictLines.length, ck?.confidence || "-");
  const material = factLines.length
    ? `ТЕКСЕРІЛГЕН ДЕРЕКТЕР:\n${factLines.join("\n")}${conflictLines.length ? "\n\nҚАЙШЫЛЫҚТАР:\n" + conflictLines.join("\n") : ""}${ck?.confidence ? "\n\nСЕНІМДІЛІК: " + ck.confidence : ""}`
    : `ТАБЫЛҒАН ДЕРЕКТЕР (тексерілмеген):\n${notes.join("\n\n").slice(0, 14000)}`;
  let reply = "";
  try {
    const w = await think(WRITE, `Сұрақ: ${q}\n\n${material}`, 7000, t0 + 130000, 45000);
    reply = w.text; model = w.model;
  } catch (e) { console.log("research write err", (e as Error).message); }
  // Жазушы істемесе, шикі бет мәтінін емес, тек тексерілген деректерді көрсетеміз
  if (!reply) reply = factLines.length ? "Жауап жазылмады, бірақ табылған тексерілген деректер:\n" + factLines.join("\n") : "Іздеу нәтижесінен сенімді дерек шығара алмадым. Қайта көріп көр немесе сұрақты нақтылап жаз.";
  // Тек жауапта шынымен аталған дереккөздер қалады, нөмірлері қайта реттеледі
  const cited: number[] = [];
  reply = reply.replace(/\[(\d+(?:\s*[,;]\s*\d+)*)\]/g, (_m, g: string) => {
    const nums = g.split(/[,;]/).map((x) => Number(x.trim())).filter((n) => sources[n - 1]).map((n) => { let j = cited.indexOf(n); if (j < 0) { cited.push(n); j = cited.length - 1; } return j + 1; });
    return nums.length ? "[" + [...new Set(nums)].join(", ") + "]" : "";
  });
  const finalSources = cited.map((n) => sources[n - 1]);
  console.log("research ok", model, queries.length, finalSources.length + "/" + sources.length, Date.now() - t0, "ms");
  return { status: 200, body: { reply, sources: finalSources.slice(0, 20), queries: queries.slice(0, 8), image, model } };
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
