// Терең зерттеу: Маэстроның «іздеп тауып бер» режимі (UNEM жобасы).
// Жоспарлаушы → іздеу (Tavily, hh.kz, Уикипедия) → оқушы (керек беттерді толық ашады) → дерек жинаушы →
// тексеруші (Nemotron + сандарды дереккөзбен салыстыратын код) → жазушы. Әр қадамның мерзімі бар: сервер 150 секундта тоқтатады.
// Жариялау: index.ts GitHub-тағы нақты коммиттен импортталады (README.md, «Edge функциялар»).
import { createClient } from "jsr:@supabase/supabase-js@2";
import { llm, parseJson } from "../_shared/llm.ts";
import { cleanText, type Doc, type Fact, host, readable, renumber, standalone, strangeNumbers, toFacts, verifyFacts } from "./text.ts";
import { findJobs } from "./jobs.ts";
import { CHECK, FACTS, NOWEB, PICK, PLAN, WRITE } from "./prompts.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, x-client-info, apikey, x-hub-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;
const LIM_DAY = Number(Deno.env.get("RESEARCH_LIMIT_DEVICE") ?? 20);
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

/* ---------- Кіру: Groowin аккаунты hub_access тізімінде болу керек ---------- */
const AUTH_URL = "https://bllkkofusnxwuynuvvnn.supabase.co/auth/v1/user";
const AUTH_KEY = "sb_publishable_Snu16I4gPs3EFSrYfjUl0g_6pdvuIRi";
const okTok = new Map<string, { until: number; role: string }>();
async function allowed(token: string): Promise<false | string> {
  if (!token || token.length > 32000) return false;
  const hit = okTok.get(token);
  if (hit && hit.until > Date.now()) return hit.role;
  const r = await fetch(AUTH_URL, { headers: { apikey: AUTH_KEY, Authorization: "Bearer " + token }, signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (!r || !r.ok) { await r?.body?.cancel(); return false; }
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

/* ---------- Іздеу ---------- */
type Hit = { title: string; url: string; text: string; score: number };
const WALLS = ["instagram.com", "threads.net", "threads.com", "tiktok.com", "facebook.com", "x.com", "twitter.com"];
async function tavily(path: string, body: unknown, ms: number): Promise<any> {
  const key = Deno.env.get("TAVILY_API_KEY");
  if (!key) throw new Error("TAVILY_API_KEY жоқ");
  const r = await fetch("https://api.tavily.com/" + path, {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + key }, body: JSON.stringify(body), signal: AbortSignal.timeout(ms),
  });
  if (!r.ok) throw new Error(`tavily ${path} ${r.status} ${(await r.text().catch(() => "")).slice(0, 140)}`);
  return r.json();
}
// Бір сайттың ішінен іздеу (жұмыс іздеу үшін). Кредит бітсе, бос қайтады: карточкада сайт сілтемесі қалады
async function site(q: string, domain: string) {
  const d = await tavily("search", { query: q.slice(0, 380), search_depth: "basic", max_results: 10, include_domains: [domain] }, 9000);
  return (d.results || []).map((x: any) => ({ title: String(x.title || ""), url: String(x.url || ""), text: String(x.content || "") }));
}
async function web(q: string, kz: boolean): Promise<Hit[]> {
  try {
    const d = await tavily("search", { query: q.slice(0, 380), search_depth: "basic", max_results: 7, exclude_domains: WALLS, ...(kz ? { country: "kazakhstan" } : {}) }, 15000);
    return (d.results || []).map((x: any) => ({ title: String(x.title || ""), url: String(x.url || ""), text: String(x.content || ""), score: Number(x.score) || 0 }));
  } catch (e) {
    console.log("research web fail", (e as Error).message.slice(0, 200));
    return google(q).catch((e2) => { console.log("research google fail", (e2 as Error).message.slice(0, 160)); return []; });
  }
}
// Резерв: Gemini-дің Google іздеуі (Tavily кредиті бітсе)
async function google(q: string): Promise<Hit[]> {
  for (const k of ["GEMINI_API_KEY", "GEMINI_API_KEY_2"]) {
    const key = Deno.env.get(k);
    if (!key) continue;
    const m = Deno.env.get("GEMINI_MODEL") ?? "gemini-3.5-flash-lite";
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${encodeURIComponent(key)}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(20000),
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "Google-да ізде, табылған нақты деректі ғана жаз (атау, сан, мекенжай, күні): " + q }] }], tools: [{ google_search: {} }], generationConfig: { temperature: 0.2, maxOutputTokens: 1500 } }),
    });
    if (!r.ok) { console.log("research google", k.endsWith("_2") ? "#2" : "#1", r.status); await r.body?.cancel(); continue; }
    const c = (await r.json()).candidates?.[0];
    const text = (c?.content?.parts || []).map((p: any) => p.text || "").join("").trim();
    const w = (c?.groundingMetadata?.groundingChunks || []).map((g: any) => g.web).filter((x: any) => /^https:/.test(String(x?.uri)));
    if (text && w.length) return w.slice(0, 5).map((x: any) => ({ title: String(x.title || "Google"), url: String(x.uri), text, score: 0.5 }));
  }
  throw new Error("google: нәтиже жоқ");
}
async function hh(kw: string): Promise<Hit[]> {
  const r = await fetch("https://api.hh.ru/vacancies?area=40&per_page=12&text=" + encodeURIComponent(kw), { headers: { "User-Agent": "GroowinMaestro/1.0", "HH-User-Agent": "GroowinMaestro/1.0" }, signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error("hh " + r.status + " " + (await r.text().catch(() => "")).slice(0, 100));
  const t = (x: unknown) => String(x ?? "").replace(/<[^>]+>/g, "").trim();
  return ((await r.json()).items || []).map((x: any) => ({
    title: `${t(x.name)}, ${t(x.employer?.name)} (hh.kz)`, url: String(x.alternate_url || ""), score: 0.8,
    text: `Вакансия: ${t(x.name)}. Компания: ${t(x.employer?.name)}. Город: ${t(x.area?.name)}. Зарплата: ${x.salary ? [x.salary.from && "от " + x.salary.from, x.salary.to && "до " + x.salary.to, x.salary.currency].filter(Boolean).join(" ") : "не указана"}. ${t(x.snippet?.requirement)} ${t(x.snippet?.responsibility)}`,
  }));
}
async function wiki(topic: string): Promise<Hit[]> {
  const r = await fetch("https://ru.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrlimit=2&prop=extracts&exintro=1&explaintext=1&exlimit=2&gsrsearch=" + encodeURIComponent(topic), { headers: { "User-Agent": "GroowinMaestro/1.0" }, signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error("wiki " + r.status);
  return Object.values((await r.json()).query?.pages || {}).map((x: any) => ({ title: x.title + " (Уикипедия)", url: "https://ru.wikipedia.org/?curid=" + x.pageid, text: String(x.extract || ""), score: 0.7 }));
}
const soft = (name: string, p: Promise<Hit[]>) => p.catch((e) => { console.log("research", name, "err", (e as Error).message.slice(0, 140)); return [] as Hit[]; });

/* ---------- Зерттеу ---------- */
type Body = Record<string, unknown>;
export async function runDeep(q: string, history: { role: string; content: string }[]): Promise<{ status: number; body: Body }> {
  const t0 = Date.now();
  const at = (s: number) => t0 + s * 1000;
  const steps: string[] = [];
  const talk = history.slice(-4).map((m) => `${m.role === "user" ? "Қолданушы" : "Маэстро"}: ${m.content.slice(0, 500)}`).join("\n");

  // 1) Жоспар
  let topic = standalone(q, history), queries: string[] = [], kz = true, jobs = "", wk = "", image = "";
  try {
    const p = await llm({ tier: "fast", tag: "plan", json: true, maxTokens: 1500, until: at(25), each: 15e3, accept: (t) => Array.isArray(parseJson(t)?.queries),
      messages: [{ role: "system", content: PLAN }, { role: "user", content: `Бүгін: ${new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10)}\n${talk ? "Алдыңғы әңгіме:\n" + talk + "\n\n" : ""}Сұрақ: ${q}` }] });
    const j = parseJson(p.text);
    const str = (x: unknown, n: number) => (typeof x === "string" ? x.trim().slice(0, n) : "");
    if (str(j.topic, 600).length >= 5) topic = str(j.topic, 600);
    queries = j.queries.map((x: unknown) => str(x, 200)).filter((x: string) => x && !/instagram|threads|tiktok|facebook/i.test(x)).slice(0, 5);
    kz = j.kz !== false; jobs = str(j.jobs, 60); wk = str(j.wiki, 80); image = str(j.image, 80);
  } catch (e) { console.log("research plan err", (e as Error).message.slice(0, 200)); }
  if (!queries.length) queries = [topic, topic + " отзывы 2ГИС"];

  // 2) Іздеу
  const docs: Doc[] = [];
  const add = (hits: Hit[]) => {
    for (const h of hits) {
      if (!readable(h.url) || h.score < 0.15) continue;
      const text = cleanText(h.text, 1100);
      if (text.length < 25) continue;
      const old = docs.find((d) => d.url === h.url);
      if (old) { if (!old.text.includes(text.slice(0, 80))) old.text = (old.text + "\n" + text).slice(0, 2200); old.score = Math.max(old.score, h.score); continue; }
      docs.push({ n: docs.length + 1, title: h.title.replace(/\s+/g, " ").trim().slice(0, 110) || host(h.url), url: h.url, text, score: h.score });
    }
  };
  const found = await Promise.all([...queries.map((x) => web(x, kz)), jobs ? soft("hh", hh(jobs)) : [], wk ? soft("wiki", wiki(wk)) : []]);
  found.forEach(add);
  queries.forEach((x) => steps.push("Іздеді: " + x));
  if (jobs) steps.push("hh.kz: " + jobs);
  const top = () => [...docs].sort((a, b) => b.score - a.score).slice(0, 14).sort((a, b) => a.n - b.n);
  console.log("research found", docs.length, "docs", Date.now() - t0, "ms");

  if (!docs.length) {
    try {
      const w = await llm({ tier: "smart", tag: "noweb", maxTokens: 1800, until: at(70), messages: [{ role: "system", content: NOWEB }, { role: "user", content: topic }] });
      return { status: 200, body: { reply: "⚠ Интернеттен ештеңе таба алмадым, сондықтан бұл жауап тексерілмеген.\n\n" + w.text, sources: [], queries, steps, image, model: w.model } };
    } catch { return { status: 502, body: { error: "Іздеу де, ЖИ қызметтері де қазір жауап бермейді. Бірнеше минуттан соң қайта көр." } }; }
  }

  // 3) Оқу: ең керек беттерді толық ашамыз, жетпегенін қосымша іздейміз
  try {
    const p = await llm({ tier: "fast", tag: "pick", json: true, maxTokens: 700, until: at(52), each: 12e3, accept: (t) => Array.isArray(parseJson(t)?.read),
      messages: [{ role: "system", content: PICK }, { role: "user", content: `Сұрақ: ${topic}\n\n${top().map((d) => `[${d.n}] ${d.title} (${host(d.url)})\n${d.text.slice(0, 260)}`).join("\n\n")}` }] });
    const j = parseJson(p.text);
    const read = [...new Set<number>(j.read.map(Number))].map((n) => docs.find((d) => d.n === n)).filter(Boolean).slice(0, 4) as Doc[];
    const more: string[] = (Array.isArray(j.queries) ? j.queries : []).filter((x: unknown) => typeof x === "string" && x.trim() && !queries.includes(x as string)).slice(0, 2);
    const [ex, extra] = await Promise.all([
      read.length ? tavily("extract", { urls: read.map((d) => d.url), extract_depth: "basic" }, 18000).catch((e) => { console.log("research extract err", (e as Error).message.slice(0, 140)); return {}; }) : {},
      Promise.all(more.map((x) => web(x, kz))),
    ]);
    for (const x of (ex as any).results || []) {
      const d = docs.find((y) => y.url === x.url);
      const full = cleanText(String(x.raw_content || ""), 3200);
      if (d && full.length > d.text.length) { d.text = full; d.score = 1; steps.push("Оқыды: " + host(d.url)); }
    }
    extra.forEach(add);
    more.forEach((x) => steps.push("Іздеді: " + x));
  } catch (e) { console.log("research pick err", (e as Error).message.slice(0, 200)); }
  const use = top();

  // 4) Дерек жинау
  let facts: Fact[] = [];
  try {
    const p = await llm({ tier: "fast", tag: "facts", json: true, maxTokens: 4000, until: at(84), each: 25e3, accept: (t) => Array.isArray(parseJson(t)?.facts),
      messages: [{ role: "system", content: FACTS }, { role: "user", content: `Сұрақ: ${topic}\n\nҚҰЖАТТАР:\n${use.map((d) => `[${d.n}] ${d.title} (${host(d.url)})\n${d.text}`).join("\n\n")}` }] });
    facts = toFacts(parseJson(p.text).facts);
  } catch (e) { console.log("research facts err", (e as Error).message.slice(0, 200)); }

  // 5) Тексеру: алдымен код сандарды дереккөзбен салыстырады, сосын тексеруші-агент мағынасын қарайды
  const { ok, dropped } = verifyFacts(facts, use);
  let lines = "", confl = "", missing = "", level = "";
  if (ok.length) {
    let ck: any = null;
    try {
      const p = await llm({ tier: "critic", tag: "check", json: true, maxTokens: 2500, until: at(106), each: 18e3, accept: (t) => Array.isArray(parseJson(t)?.drop),
        messages: [{ role: "system", content: CHECK }, { role: "user", content: `Question: ${topic}\n\nFacts:\n${ok.map((x, i) => `${i}. ${x.f} [${x.s.join(", ")}]`).join("\n")}\n\nSources:\n${use.map((d) => `[${d.n}] ${d.title} (${host(d.url)})`).join("\n")}` }] });
      ck = parseJson(p.text);
    } catch (e) { console.log("research check err", (e as Error).message.slice(0, 200)); }
    let drop = new Set<number>((ck?.drop || []).map(Number));
    // Тексеруші бәрін алып тастаса, оған сенбейміз: дерек код тексеруінен өткен
    if (drop.size >= ok.length) drop = new Set();
    const keep = ok.map((x, i) => ({ ...x, i })).filter((x) => !drop.has(x.i));
    lines = keep.map((x) => `- ${x.f} [${x.s.join(", ")}]`).join("\n");
    confl = (Array.isArray(ck?.conflicts) ? ck.conflicts : []).slice(0, 5).map((c: any) => {
      const o = (Array.isArray(c.options) ? c.options : []).map((i: unknown) => ok[Number(i)]?.f).filter(Boolean);
      return o.length > 1 ? `- ${String(c.about || "").slice(0, 80)}: ${o.join(" / ")}. Сенімдірегі: ${ok[Number(c.best)] && c.best !== "" ? ok[Number(c.best)].f : "белгісіз"}. ${String(c.why || "").slice(0, 160)}` : "";
    }).filter(Boolean).join("\n");
    missing = String(ck?.missing || "").slice(0, 200); level = String(ck?.confidence || "");
    steps.push(`Тексерді: ${keep.length} дерек расталды${facts.length - keep.length ? `, ${facts.length - keep.length} күмәнді алынды` : ""}`);
  }
  console.log("research agents facts", facts.length, "numbers-dropped", dropped.length, "kept", lines ? lines.split("\n").length : 0, level || "-");

  // 6) Жазу. Дерек жинаушы істемесе, тазаланған құжаттардан жазамыз
  const material = lines
    ? `ТЕКСЕРІЛГЕН ДЕРЕКТЕР:\n${lines}${confl ? "\n\nҚАЙШЫЛЫҚ:\n" + confl : ""}${missing ? "\n\nТАБЫЛМАҒАНЫ: " + missing : ""}`
    : `ҚҰЖАТТАР:\n${use.map((d) => `[${d.n}] ${d.title}\n${d.text.slice(0, 900)}`).join("\n\n")}`;
  let reply = "", model = "";
  try {
    const base = [{ role: "system", content: WRITE }, { role: "user", content: `Сұрақ: ${topic}\n\n${material}` }];
    let w = await llm({ tier: "smart", tag: "write", maxTokens: 3000, effort: "medium", until: at(132), each: 32e3, messages: base });
    // Деректе жоқ сан шықса, бір рет түзеттіреміз
    const odd = strangeNumbers(w.text, topic + "\n" + material);
    if (odd.length) {
      console.log("research odd numbers", odd.join(","));
      if (Date.now() < at(108)) {
        w = await llm({ tier: "smart", tag: "fix", maxTokens: 3000, until: at(134), each: 22e3, messages: [...base, { role: "assistant", content: w.text }, { role: "user", content: `Мына сандар деректерде жоқ: ${odd.join(", ")}. Оларды алып таста не дұрыс деректегі санмен ауыстыр. Тек түзетілген жауапты толық қайтар.` }] }).catch(() => w);
      }
    }
    reply = w.text; model = w.model;
  } catch (e) { console.log("research write err", (e as Error).message.slice(0, 200)); }
  // Жазушы істемесе, шикі бет емес, тек расталған деректер көрсетіледі
  if (!reply && lines) reply = "ЖИ қызметтері бос болмай, жауапты толық жаза алмадым. Табылып, расталған деректер:\n\n" + lines;
  if (!reply) return { status: 502, body: { error: "Дерек табылды, бірақ ЖИ қызметтері қазір бос емес. Бірнеше минуттан соң қайта көр." } };
  const out = renumber(reply, use);
  console.log("research ok", model, "docs", docs.length, "cited", out.sources.length, Date.now() - t0, "ms");
  return { status: 200, body: { reply: out.reply, sources: out.sources.slice(0, 20), queries, steps, image, model, confidence: level } };
}

export async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "POST керек" }, 405);
  const dev = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!/^[A-Za-z0-9-]{16,64}$/.test(dev)) return json({ error: "Құрылғы белгісі қате" }, 401);
  let b: any;
  try { b = await req.json(); } catch { return json({ error: "JSON қате" }, 400); }

  // Фондық тапсырма күйі: құрылғы белгісі + жасырын job id жеткілікті (телефон қосымшасы хабарлама үшін сұрайды)
  if (b?.poll) {
    const id = String(b.poll);
    if (!/^[0-9a-f-]{36}$/.test(id)) return json({ error: "job қате" }, 400);
    const { data } = await admin.from("maestro_jobs").select("status,result,question,created_at").eq("id", id).eq("device", dev).maybeSingle();
    if (!data) return json({ error: "job табылмады" }, 404);
    // Сервер тоқтап қалса, тапсырма мәңгі «running» болмасын
    if (data.status === "running" && Date.now() - new Date(data.created_at).getTime() > 200e3) {
      const result = { error: "Зерттеу аяқталмай тоқтап қалды. Қайта жіберіп көр." };
      await admin.from("maestro_jobs").update({ status: "error", result, finished_at: new Date().toISOString() }).eq("id", id).eq("status", "running");
      return json({ status: "error", question: data.question, result });
    }
    return json({ status: data.status, question: data.question, result: data.status === "running" ? null : data.result });
  }

  const role = await allowed((req.headers.get("x-hub-token") ?? "").trim());
  if (!role) return json({ error: "Терең зерттеу тек Groowin-ге рұқсаты бар адамдарға ашық. Аккаунтқа кір.", signin: true }, 401);
  const q = String(b?.question || "").trim().slice(0, 1500);
  if (q.length < 3) return json({ error: "Не іздейін? Сұрақты жаз." }, 400);
  const history = (Array.isArray(b?.history) ? b.history : []).filter((m: any) => typeof m?.content === "string").slice(-6).map((m: any) => ({ role: m.role === "user" ? "user" : "assistant", content: m.content.slice(0, 1500) }));

  const quick = !!b?.quick || !!b?.jobs;
  try {
    const { data, error } = await admin.rpc("maestro_hit", { p_k: (quick ? "s:d:" : "r:d:") + dev });
    if (error) throw error;
    if (role !== "admin" && Number(data ?? 0) > (quick ? 80 : LIM_DAY)) return json({ error: quick ? "Бүгінгі жылдам іздеу лимиті бітті" : `Бүгінгі терең зерттеу лимиті бітті (${LIM_DAY}). Таңғы 05:00-де қайта толады.`, limit: true }, 429);
  } catch { return json({ error: "Лимит қызметі қолжетімсіз" }, 503); }

  // Жұмыс іздеу: чаттағы карточкалар осы деректен құралады, ЖИ арқылы өтпейді (сандар өзгермейді)
  if (b?.jobs) {
    const s = (x: unknown) => String(x ?? "").replace(/[<>]/g, "").trim().slice(0, 80);
    return json({ jobs: await findJobs({ q, city: s(b.jobs.city), region: s(b.jobs.region) }, site) });
  }

  // Жылдам іздеу: Маэстро чатқа жаңалық, баға, соңғы оқиғаны білу үшін шақырады. Қорытуды чаттың өзі жасайды
  if (quick) {
    const hits = (await web(q, false)).filter((h) => readable(h.url)).slice(0, 6);
    if (!hits.length) return json({ error: "Интернеттен таба алмадым" }, 502);
    return json({ reply: hits.map((h, i) => `[${i + 1}] ${h.title}\n${cleanText(h.text, 700)}`).join("\n\n").slice(0, 4000), sources: hits.map((h) => ({ title: h.title, url: h.url })) });
  }

  if (b?.bg) {
    const { data: job, error } = await admin.from("maestro_jobs").insert({ device: dev, question: q }).select("id").single();
    if (error || !job) return json({ error: "Фондық тапсырма құрылмады" }, 503);
    admin.from("maestro_jobs").delete().lt("created_at", new Date(Date.now() - 3 * 864e5).toISOString()).then(() => {}, () => {});
    const save = (status: string, result: unknown) => admin.from("maestro_jobs").update({ status, result, finished_at: new Date().toISOString() }).eq("id", job.id);
    const work = runDeep(q, history)
      .then((r) => save(r.status === 200 ? "done" : "error", r.body))
      .catch((e) => { console.log("research bg err", (e as Error).message); return save("error", { error: "Зерттеу кезінде қате шықты. Қайта жіберіп көр." }); });
    if (typeof EdgeRuntime !== "undefined" && EdgeRuntime) EdgeRuntime.waitUntil(work); else await work;
    return json({ job: job.id });
  }
  const r = await runDeep(q, history);
  return json(r.body, r.status);
}
if (Deno.env.get("GROOWIN_TEST") !== "1") Deno.serve(handle);
