// Терең зерттеудің таза функциялары: беттің қоқысын тазалау, сандарды дереккөзбен салыстыру, сілтеме нөмірлері
export type Doc = { n: number; title: string; url: string; text: string; score: number; official?: boolean };
export type Fact = { f: string; s: number[] };

// Кірусіз мазмұны көрінбейтін желілер дереккөз болып саналмайды
const WALL = /(^|\.)(instagram|threads|tiktok|facebook|fb|x|twitter)\.(com|net)$/i;
export const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; } };
export const readable = (u: string) => /^https:\/\//.test(u) && !!host(u) && !WALL.test(host(u));

const JUNK = /^(иконка рубрики|маршрут|инфо|отзывы|фото|службы|рядом|поесть|аптеки|продукты|автомойки|карта|контакты|цены|меню|главная|войти|вход|поиск|обратная связь|пк-версия|api 2гис|данные 2гис|вход для бизнеса|лицензионное соглашение.*|политика конфиденциальности.*|.*cookies?.*|реклама в 2гис.*|2gis awards.*|подробнее|читать далее|поделиться|назад|далее|все права защищены.*|skip to content|share|menu|search|instagram|facebook|whatsapp|telegram|youtube)$/i;
/** Бет мәтінінен мәзір, нүктелер, қайталанған жолдарды алып тастау */
export function cleanText(raw: string, max: number): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const l0 of String(raw || "").replace(/[\u200b-\u200f\u2060\ufeff]/g, " ").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\[\.\.\.\]|\[…\]/g, "\n").split(/\n+/)) {
    const l = l0.replace(/^[\s#*>•\-–—|]+/, "").replace(/[.·…_=\-]{4,}/g, " ").replace(/\s+/g, " ").trim();
    if (l.length < 2 || JUNK.test(l) || !/[\p{L}\p{N}]/u.test(l)) continue;
    const k = l.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(l);
  }
  // Қысқа жолдарды (карточка өрістері) бір жолға жинаймыз
  let s = "";
  for (const l of out) s += (s ? (l.length < 40 ? "; " : "\n") : "") + l;
  return s.slice(0, max);
}

// «+7 (7112) 50-12-34» → «+77112501234», «12 500» → «12500»; нүкте мен үтір қалады (4.8)
const digits = (s: string) => s.replace(/(\d)[\s\u00a0()\-–]+(?=\d)/g, "$1");
/** Мәтіндегі маңызды сандар: үй нөмірі, телефон, баға, рейтинг. Бір таңбалы сандар мен тізім нөмірі саналмайды */
export function numbers(s: string): string[] {
  const t = digits(s.replace(/\[\d+(?:\s*[,;]\s*\d+)*\]/g, " "));
  return [...new Set((t.match(/\d+(?:[.,]\d+)?/g) || []).map((x) => x.replace(",", ".")).filter((x) => x.replace(".", "").length >= 2))];
}
export function hasNumber(text: string, n: string): boolean {
  const re = new RegExp(`(^|[^\\d])${n.replace(".", "\\.")}(?!\\d)`);
  const dot = (x: string) => x.replace(/(\d),(\d)/g, "$1.$2");
  const t = dot(digits(text));
  // «дом 107 2 этаж» біріктіргенде «1072» болады, сондықтан бастапқы мәтінді де қараймыз
  if (re.test(t) || re.test(dot(text))) return true;
  // Телефон әртүрлі басталады (+7, 8): соңғы 7 цифры сәйкес келсе жеткілікті
  return n.length >= 10 && t.includes(n.slice(-7));
}

/** Модель фактілері: бір жолға бір дерек, «жоқ», «көрсетілмеген» сияқты бос жолдар алынады */
export function toFacts(list: unknown): Fact[] {
  const out: Fact[] = [];
  for (const x of Array.isArray(list) ? list : []) {
    if (typeof x?.f !== "string") continue;
    const s = [...new Set((Array.isArray(x.s) ? x.s : [x.s]).map(Number).filter(Number.isInteger) as number[])].slice(0, 4);
    for (const l of x.f.split(/\n+/)) {
      const f = l.replace(/^[\s\-•*]+/, "").trim().slice(0, 320);
      if (f.length < 6 || /(^|[\s:–—-])(жоқ|белгісіз|көрсетілмеген|табылмады|берілмеген|нет данных|не указан[оаы]?|n\/a)[\s.)]*$/i.test(f)) continue;
      if (!out.some((y) => y.f.toLowerCase() === f.toLowerCase())) out.push({ f, s });
    }
  }
  return out.slice(0, 30);
}

/** Әр фактінің саны дереккөзде шынымен бар ма. Жоқ болса, басқа құжаттан іздейді, табылмаса факт алынады */
export function verifyFacts(facts: Fact[], docs: Doc[]): { ok: Fact[]; dropped: Fact[] } {
  const by = new Map(docs.map((d) => [d.n, d]));
  const ok: Fact[] = [], dropped: Fact[] = [];
  for (const f of facts) {
    const nums = numbers(f.f);
    const all = (d: Doc) => { const t = d.title + "\n" + d.text; return nums.every((n) => hasNumber(t, n)); };
    const cited = f.s.map((n) => by.get(n)).filter(Boolean) as Doc[];
    if (!cited.length) { dropped.push(f); continue; }
    if (!nums.length) { ok.push({ f: f.f, s: cited.map((d) => d.n) }); continue; }
    const good = cited.filter(all);
    if (good.length) { ok.push({ f: f.f, s: good.map((d) => d.n) }); continue; }
    const joint = cited.map((d) => d.title + "\n" + d.text).join("\n");
    if (nums.every((n) => hasNumber(joint, n))) { ok.push({ f: f.f, s: cited.map((d) => d.n) }); continue; }
    const other = docs.filter(all).slice(0, 2);
    if (other.length) ok.push({ f: f.f, s: other.map((d) => d.n) }); else dropped.push(f);
  }
  return { ok, dropped };
}

/** Жауаптағы, бірақ тексерілген деректе жоқ сандар */
export const strangeNumbers = (reply: string, material: string) => numbers(reply).filter((n) => !hasNumber(material, n));

/** Тек аталған дереккөздер қалады, нөмірлері 1-ден қайта реттеледі */
export function renumber(reply: string, docs: Doc[]): { reply: string; sources: { title: string; url: string }[] } {
  const by = new Map(docs.map((d) => [d.n, d]));
  const order: number[] = [];
  const text = reply.replace(/\s*\[(\d+(?:\s*[,;]\s*\d+)*)\]/g, (_m, g: string) => {
    const ns = [...new Set(g.split(/[,;]/).map((x) => Number(x.trim())).filter((n) => by.has(n)))];
    const k = ns.map((n) => { let i = order.indexOf(n); if (i < 0) { order.push(n); i = order.length - 1; } return i + 1; });
    return k.length ? " [" + k.join(", ") + "]" : "";
  });
  return { reply: text, sources: order.map((n) => ({ title: by.get(n)!.title, url: by.get(n)!.url })) };
}

/** «Тағы ізде», «толығырақ айтшы» сияқты сұрақ алдыңғы сұраққа сүйенеді */
export const isFollowUp = (q: string) => q.length < 60 && /^(тағы|толығырақ|толық|жалғастыр|нақтыла|қысқаша|ал |сонда|оның|ол |онда|еще|ещё|подробнее|а )/i.test(q.trim());
export function standalone(q: string, history: { role: string; content: string }[]): string {
  if (!isFollowUp(q)) return q;
  const prev = [...history].reverse().find((m) => m.role === "user" && !isFollowUp(m.content));
  return prev ? `${prev.content.slice(0, 400)} (${q})` : q;
}
