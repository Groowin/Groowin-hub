// Жұмыс іздеу: НОБД (мұғалімдер конкурсы), Enbek.kz, hh.kz. Кілт керек емес, өтініш жібермейді, тек ашық деректі оқиды.
// НОБД: порталдың кірусіз ашық тізімі. Enbek: robots.txt /search/ бөлімін жабады, сондықтан сілтемені веб-іздеу табады,
// біз тек жеке вакансия бетін ашып, жалақысы мен мерзімін аламыз. hh API-ы жабық (403): тек веб-іздеу мен сілтеме.
// Мектептің жеке телефоны мен поштасын әдейі қайтармаймыз: олар вакансияның өз бетінде тұр.
export type Job = { src: "nobd" | "enbek" | "hh"; title: string; org: string; place: string; from: number | null; to: number | null; hours: number | null; part: boolean; temp: boolean; lang: string; until: string; url: string; near: boolean };
export type Found = { url: string; title: string; text: string };
const UA = { "User-Agent": "GroowinMaestro/1.0" };
const NOBD = "https://hr.nobd.edu.kz/portal/jobs/api/jobs";

const REGIONS: [RegExp, string][] = [
  [/астана/i, "710000000"], [/шымкент/i, "790000000"], [/алматинск|алматы облыс|қонаев|конаев|талгар|каскелен/i, "190000000"], [/алматы/i, "750000000"],
  [/западно-казах|батыс қаз|бқо|зко|уральск|орал|аксай|ақсай/i, "270000000"], [/восточно-казах|шығыс қаз|усть-камен|өскемен|риддер/i, "630000000"],
  [/северо-казах|солтүстік қаз|петропавл/i, "590000000"], [/абай облыс|область абай|абай область|семей/i, "100000000"], [/акмол|ақмола|кокшетау|көкшетау|степногорск/i, "110000000"],
  [/актюб|ақтөбе|актобе/i, "150000000"], [/атырау|кульсары|құлсары/i, "230000000"], [/жамбыл|тараз/i, "310000000"], [/жет[іи]су|талдыкорган|талдықорған/i, "330000000"],
  [/караганд|қарағанды|темиртау|теміртау|балхаш|балқаш/i, "350000000"], [/костанай|қостанай|рудный|лисаковск/i, "390000000"], [/кызылорд|қызылорда|байконур/i, "430000000"],
  [/мангист|маңғыстау|актау|ақтау|жанаозен|жаңаөзен/i, "470000000"], [/павлодар|экибастуз|екібастұз/i, "550000000"], [/туркестан|түркістан|кентау/i, "610000000"], [/ұлытау|улытау|жезказган|жезқазған|сатпаев/i, "620000000"],
];
export const kato = (place: string) => REGIONS.find(([re]) => re.test(place))?.[1] ?? "";

// Дереккөздер орысша жазады: қала қазақша келсе, орысшасымен салыстырамыз
const CITY: Record<string, string> = { "орал": "Уральск", "ақтөбе": "Актобе", "қостанай": "Костанай", "қарағанды": "Караганда", "ақтау": "Актау", "петропавл": "Петропавловск", "көкшетау": "Кокшетау", "өскемен": "Усть-Каменогорск", "түркістан": "Туркестан", "талдықорған": "Талдыкорган", "қызылорда": "Кызылорда", "жезқазған": "Жезказган", "екібастұз": "Экибастуз", "жаңаөзен": "Жанаозен", "ақсай": "Аксай", "қонаев": "Конаев" };
export const cityRu = (c: string) => CITY[c.toLowerCase().replace(/\s*қаласы$/, "").trim()] ?? c;

/** «учитель физики» → «физик»: НОБД атаудың ішінен іздейді, жалғау кедергі болмасын */
export function stem(q: string): string {
  const w = q.toLowerCase().replace(/[^\p{L}\s-]/gu, " ").split(/\s+/).filter((x) => x.length > 2 && !/^(учител|преподавател|педагог|мұғалім|работ|вакан|язык|класс)/.test(x));
  const x = w[0] || "";
  return x.length > 7 ? x.slice(0, -2) : x.length > 5 ? x.slice(0, -1) : x;
}
const num = (x: unknown) => (Number(x) > 0 ? Math.round(Number(x)) : null);
const text = (s: unknown) => String(s ?? "").replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&#0?39;/g, "'").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
// «"№7 … мектебі" КММ» → «№7 … мектебі»: заңды түрі мен сыртқы тырнақша оқуға кедергі
export const school = (s: string) => s.replace(/^["«“]+(.+)["»”]+\s*(КММ|МКК|МКҚК|КМҚК|ШЖҚ\s*\S+)?\.?$/i, "$1").trim();
const LANG: Record<string, string> = { KK: "қазақша", RU: "орысша", EN: "ағылшынша", UZB: "өзбекше", UIG: "ұйғырша" };

export function fromNobd(x: any, city: string): Job {
  const o = x.organization || {}, addr = text(o.ruAddress || o.address);
  const kk = text(o.kkAddress || o.ruAddress || o.address).split(",").map((s) => s.trim()).filter(Boolean);
  return {
    src: "nobd", title: text(x.specialization?.nameKz || x.titleKz || x.title).slice(0, 120), org: school(text(o.kkName || o.ruName || o.name)).slice(0, 140), place: kk.slice(kk.length > 2 ? 1 : 0, 5).join(", ").slice(0, 120),
    from: num(x.salaryStart), to: num(x.salaryEnd), hours: num(x.countHours), part: (x.experienceType || []).includes("PART_TIME"), temp: !!x.temporaryJob,
    lang: (x.educationLanguage || []).map((l: string) => LANG[l]).filter(Boolean).join(", "), until: String(x.vacancyEndDate || "").slice(0, 10),
    url: "https://hr.nobd.edu.kz/#/public/vacancy/" + Number(x.id), near: !!city && addr.toLowerCase().includes(city.toLowerCase()),
  };
}

/** Enbek вакансия беті → Job. Архивтегі не мерзімі өткені null */
export function fromEnbek(html: string, url: string, city: string, today: string): Job | null {
  if (/находится в архиве|мұрағатта|архивте/i.test(html)) return null;
  const ld = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)?.find((s) => s.includes("JobPosting")) || "";
  const g = (k: string) => text(ld.match(new RegExp(`"${k}"\\s*:\\s*"([^"]*)"`))?.[1]);
  const day = (s: string) => s.replace(/^(\d{2})-(\d{2})-(\d{4})$/, "$3-$2-$1");
  const until = day(g("validThrough")), title = g("title");
  if (!title || (/^\d{4}-/.test(until) && until < today)) return null;
  const t = text(html.replace(/<(script|style)[\s\S]*?<\/\1>/g, " "));
  const pub = t.slice(Math.max(0, t.search(/Вакансия опубликована/)));
  const pay = pub.slice(0, 400).match(/(?:от\s+([\d ]{4,}))?\s*(?:до\s+([\d ]{4,}))?\s*(?:тенге|тг)/);
  const n = (s?: string) => (s ? num(s.replace(/\s/g, "")) : null);
  const place = g("addressLocality");
  return {
    src: "enbek", title: title.slice(0, 120), org: text(ld.match(/"hiringOrganization"[\s\S]*?"name"\s*:\s*"([^"]*)"/)?.[1]).replace(/^Коммунальное государственное учреждение/i, "КГУ").slice(0, 140),
    place: place.replace(/\s*\/\s*/g, ", ").slice(0, 120), from: n(pay?.[1]), to: n(pay?.[2]), hours: null, part: /неполн(ый|ая) рабоч/i.test(pub.slice(0, 900)), temp: /Тип занятости временная/.test(pub.slice(0, 900)),
    lang: "", until: /^\d{4}-/.test(until) ? until : "", url, near: !!city && place.toLowerCase().includes(city.toLowerCase()),
  };
}

async function nobd(q: string, place: string, city: string, today: string): Promise<{ items: Job[]; total: number; down?: boolean }> {
  const post = async (search: string) => {
    const r = await fetch(NOBD + "/all/filter/sign", {
      method: "POST", headers: { ...UA, "Content-Type": "application/json" }, signal: AbortSignal.timeout(9000),
      body: JSON.stringify({ filter: { ln: "ru", educationLanguage: [], educationType: [], experienceType: [], onlyNew: true, ...(search ? { search } : {}), ...(kato(place) ? { kato: kato(place) } : {}) }, pagination: { page: 0, size: 100 } }),
    });
    if (!r.ok) throw new Error("nobd " + r.status);
    const d = (await r.json()).data;
    return Array.isArray(d) ? d : [];
  };
  let rows = await post(stem(q) || q);
  if (!rows.length && stem(q)) rows = await post(q);
  // «воспитатель» түбірі «Заместитель … по воспитательной работе» лауазымын да ұстайды: сұралмаса, алмаймыз
  if (!/заместител|директор/i.test(q)) rows = rows.filter((x) => !/^\s*заместител/i.test(String(x.title)));
  const seen = new Set<string>();
  const all = rows.map((x) => ({ id: Number(x.id), j: fromNobd(x, city) })).filter(({ j }) => !j.until || j.until >= today)
    .filter(({ j }) => { const k = j.title + "|" + j.org; return !seen.has(k) && !!seen.add(k); }).sort((a, b) => Number(b.j.near) - Number(a.j.near));
  const top = all.slice(0, 6);
  // Сағат саны тек вакансияның өз бетінде; келмесе, карточкада «көрсетілмеген» болады
  await Promise.all(top.map(async (x) => {
    const r = await fetch(`${NOBD}/${x.id}`, { headers: UA, signal: AbortSignal.timeout(5000) }).catch(() => null);
    const d = r?.ok ? (await r.json().catch(() => null))?.body : null;
    if (d) x.j.hours = num(d.countHours);
  }));
  return { items: top.map((x) => x.j), total: all.length };
}

export async function findJobs(a: { q: string; city: string; region: string }, web: (q: string, domain: string) => Promise<Found[]>, today = new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10)) {
  const q = a.q, city = cityRu(a.city), place = [a.region, city].filter(Boolean).join(" "), s = stem(q);
  const fits = (t: string) => !s || t.toLowerCase().includes(s);
  const safe = <T>(name: string, p: Promise<T>, bad: T) => p.catch((e) => { console.log("jobs", name, "err", (e as Error).message.slice(0, 140)); return bad; });
  const enbek = async () => {
    const urls = [...new Set((await web(`вакансия ${q} ${place}`, "enbek.kz")).map((h) => h.url.split(/[?#]/)[0]).filter((u) => /^https:\/\/(www\.)?enbek\.kz\/(ru|kk)\/vacancy\/[^/]+~\d+$/.test(u)))].slice(0, 6);
    const l = await Promise.all(urls.map(async (u) => {
      const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(7000) }).catch(() => null);
      return r?.ok ? fromEnbek(await r.text(), u, city, today) : null;
    }));
    const code = kato(place);
    return l.filter((j): j is Job => !!j && fits(j.title) && (!code || kato(j.place) === code)).sort((x, y) => Number(y.near) - Number(x.near));
  };
  const hh = async () => (await web(`${q} ${city || place} вакансия`, "hh.kz")).filter((h) => /^https:\/\/([a-z0-9-]+\.)?hh\.kz\/vacancy\/\d+/.test(h.url) && fits(h.title + " " + h.text) && (!city || (h.title + " " + h.text).toLowerCase().includes(city.toLowerCase())))
    .slice(0, 4).map((h): Job => ({ src: "hh", title: text(h.title).replace(/^Вакансия\s+/i, "").split(/ в (?:городе |г\. ?)?(?=[А-ЯЁӘҚҒҮҰІӨҢ])|, работа в /)[0].slice(0, 120), org: "", place: city, from: null, to: null, hours: null, part: false, temp: false, lang: "", until: "", url: h.url.split(/[?#]/)[0], near: true }));
  const none: { items: Job[]; total: number; down?: boolean } = { items: [], total: 0, down: true };
  const [n, e, h] = await Promise.all([safe("nobd", nobd(q, place, city, today), none), safe("enbek", enbek(), [] as Job[]), safe("hh", hh(), [] as Job[])]);
  const sub = /уральск/i.test(city) ? "uralsk." : /атырау/i.test(city) ? "atyrau." : "";
  return {
    q, city, region: a.region, nobd: n, enbek: { items: e, total: e.length }, hh: { items: h, total: h.length },
    links: {
      nobd: "https://hr.nobd.edu.kz/", enbek: "https://enbek.kz/ru/search/vacancy?prof=" + encodeURIComponent(q) + (kato(place) ? "&region_id=" + kato(place).slice(0, 2) : ""),
      hh: `https://${sub}hh.kz/search/vacancy?text=` + encodeURIComponent(sub || !city ? q : `${q} ${city}`),
    },
  };
}
