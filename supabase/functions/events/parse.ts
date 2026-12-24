// Афиша беті → шаралар. Бет ішіндегі __NUXT_DATA__: мәндер индекс арқылы сілтенген жазық массив (devalue пішімі).
export type Ev = { id: string; cat: string; title: string; day: string; time: string; place: string; price: number | null };

// Бет санаты → өз санатымыз (тәртібі маңызды: бір шара екі санатта тұрса, алдыңғысы жеңеді)
export const PAGES: [string, string][] = [
  ["concerts", "concert"], ["theatre", "theatre"], ["festivals", "fest"], ["sport", "sport"], ["exhibitions", "expo"], ["kids", "kids"],
  ["standup", "standup"], ["cinema", "cinema"], ["quizzes", "game"], ["parties", "party"], ["master-classes", "class"], ["tours", "tour"],
];
export const CATS = new Set([...PAGES.map((p) => p[1]), "holiday", "other"]);

const MONTH: Record<string, number> = { января: 1, февраля: 2, марта: 3, апреля: 4, мая: 5, июня: 6, июля: 7, августа: 8, сентября: 9, октября: 10, ноября: 11, декабря: 12 };
const two = (n: number) => String(n).padStart(2, "0");
/** Қазақстан уақыты (UTC+5) бойынша бүгін: YYYY-MM-DD */
export const today = (now = Date.now()) => new Date(now + 5 * 3600e3).toISOString().slice(0, 10);

/** «25 декабря в 18:30», «4 января 2027 в 18:00», «24 декабря» → күн мен сағат. Жыл жазылмаса, биылғысы; екі айдан ескі болса, келер жыл */
export function when(s: unknown, now = Date.now()): { day: string; time: string } | null {
  const m = String(s ?? "").toLowerCase().match(/(\d{1,2})\s+([а-я]+)(?:\s+(\d{4}))?(?:\s*(?:в|,)\s*(\d{1,2}):(\d{2}))?/);
  const mon = m && MONTH[m[2]];
  if (!m || !mon) return null;
  const t = today(now), d = +m[1];
  let y = m[3] ? +m[3] : +t.slice(0, 4);
  if (!m[3] && `${y}-${two(mon)}-${two(d)}` < today(now - 60 * 864e5)) y++;
  const day = `${y}-${two(mon)}-${two(d)}`;
  if (new Date(day + "T00:00:00Z").toISOString().slice(0, 10) !== day) return null; // 31 ақпан сияқты
  return { day, time: m[4] && +m[4] < 24 && +m[5] < 60 ? `${two(+m[4])}:${m[5]}` : "" };
}

const clean = (s: unknown, n: number) => String(s ?? "").replace(/[\u200b-\u200f\u2028-\u202e\ufeff]/g, "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
/** Атаудан афиша сайтының аты алынады */
export const title = (s: unknown) => clean(s, 240).replace(/\s*[|–—-]?\s*(?:от\s+|by\s+)?[«"]?(?:давай[\s,]+сходим!?|sxodim(?:\.com)?)[»"]?/gi, "").replace(/\s*[|–—-]\s*$/, "").trim().slice(0, 160);
export function price(s: unknown): number | null {
  const t = String(s ?? "").toLowerCase();
  if (/бесплат|тегін|свободн/.test(t)) return 0;
  const n = Number(t.replace(/[^\d]/g, ""));
  return n > 0 && n < 10_000_000 ? n : null;
}
// Қаржы, трейдинг, инвестиция шаралары хабта шықпайды
const SKIP = /трейд|крипто|инвест|форекс|биткоин|trading|crypto|forex|казино|ставк/i;

function data(html: string): Record<string, any> {
  const m = html.match(/id="__NUXT_DATA__">([\s\S]*?)<\/script>/);
  if (!m) throw new Error("бетте дерек жоқ");
  const a = JSON.parse(m[1]) as any[];
  const seen = new Map<number, any>();
  const get = (i: any): any => {
    if (typeof i !== "number" || i < 0) return null;
    if (seen.has(i)) return seen.get(i);
    const v = a[i];
    if (v === null || typeof v !== "object") return v;
    if (Array.isArray(v)) {
      if (typeof v[0] === "string") return get(v[1]); // ["ShallowReactive", n]
      const o: any[] = []; seen.set(i, o); v.forEach((x) => o.push(get(x))); return o;
    }
    const o: Record<string, any> = {}; seen.set(i, o);
    for (const k in v) o[k] = get(v[k]);
    return o;
  };
  return get(0)?.data ?? {};
}

function make(id: unknown, cat: string, t: unknown, w: ReturnType<typeof when>, place: unknown, p: unknown, now: number): Ev | null {
  const name = title(t);
  if (!Number.isInteger(id) || !w || !name || SKIP.test(name) || w.day < today(now)) return null;
  return { id: "s" + id, cat: /квиз/i.test(name) ? "game" : cat, title: name, day: w.day, time: w.time, place: clean(place, 140).replace(/[\s,]+$/, ""), price: price(p) };
}
/** Санат беті: алғашқы 24 шара */
export function feed(html: string, cat: string, now = Date.now()): Ev[] {
  const d = data(html), key = Object.keys(d).find((k) => k.startsWith("feed:"));
  if (!key || !Array.isArray(d[key]?.data)) throw new Error("тізім пішімі өзгерген");
  return d[key].data.map((x: any) => make(x?.id, cat, x?.title, when(x?.date, now), x?.place, x?.priceFrom, now)).filter(Boolean);
}
const KICK: [RegExp, string][] = [[/концерт/i, "concert"], [/театр|спектакл/i, "theatre"], [/фестив/i, "fest"], [/спорт/i, "sport"], [/выстав/i, "expo"], [/дет/i, "kids"], [/стендап/i, "standup"], [/кино/i, "cinema"], [/квиз|игр/i, "game"], [/вечерин/i, "party"], [/мастер/i, "class"], [/экскурс|тур/i, "tour"]];
/** Қаланың басты беті: алыстағы үлкен концерттер де осында («14 февраля 2027 в 19:00, Дворец спорта …») */
export function main(html: string, now = Date.now()): Ev[] {
  const d = data(html), key = Object.keys(d).find((k) => k.startsWith("home-blocks:"));
  const out: Ev[] = [];
  for (const b of (key && d[key]?.blocks) || []) for (const s of b?.slides || []) {
    if (!/\/event\//.test(String(s?.to))) continue;
    const sub = String(s?.subtitle ?? ""), cat = KICK.find((k) => k[0].test(String(s?.kicker)))?.[1];
    const e = cat && make(s?.id, cat, s?.title, when(sub, now), sub.includes(",") ? sub.slice(sub.indexOf(",") + 1) : "", null, now);
    if (e) out.push(e);
  }
  return out;
}

export const sort = (l: Ev[]) => l.sort((a, b) => (a.day + (a.time || "99")).localeCompare(b.day + (b.time || "99")) || a.title.localeCompare(b.title));
/** Бір шара бір рет: id бойынша, сосын аты-күні-сағаты бірдейі */
export function merge(lists: Ev[][]): Ev[] {
  const ids = new Map<string, Ev>(), names = new Set<string>();
  for (const e of lists.flat()) {
    const n = [e.title.toLowerCase(), e.day, e.time].join("|"), was = ids.get(e.id);
    if (was) { if (was.price === null) was.price = e.price; continue; }
    if (names.has(n)) continue;
    names.add(n); ids.set(e.id, e);
  }
  return sort([...ids.values()]);
}

// Мемлекеттік мерекелер. Конституция күні 2026 жылдан 15 наурыз. Ораза айт пен Құрбан айт жыл сайын жылжиды, сондықтан мұнда жоқ
const HOLIDAYS: Record<string, string> = {
  "01-01": "Жаңа жыл", "01-07": "Рождество", "03-08": "Халықаралық әйелдер күні", "03-15": "Конституция күні", "03-21": "Наурыз мейрамы",
  "05-01": "Қазақстан халқының бірлігі күні", "05-07": "Отан қорғаушы күні", "05-09": "Жеңіс күні", "07-06": "Астана күні", "10-25": "Республика күні", "12-16": "Тәуелсіздік күні",
};
export function holidays(now = Date.now(), days = 60): Ev[] {
  return Array.from({ length: days }, (_, i) => today(now + i * 864e5)).filter((d) => HOLIDAYS[d.slice(5)])
    .map((d) => ({ id: "h" + d, cat: "holiday", title: HOLIDAYS[d.slice(5)], day: d, time: "", place: "", price: null }));
}
