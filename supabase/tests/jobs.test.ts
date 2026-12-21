// Жұмыс іздеу: НОБД жауабы, Enbek беті, аймақ кодтары, істемей қалған көз
import { assert, assertEquals } from "jsr:@std/assert@1";
import { findJobs, fromEnbek, kato, school, stem } from "../functions/research/jobs.ts";
const row = (id: number, addr: string, extra = {}) => ({ id, title: "Учитель физики", salaryStart: 115256, salaryEnd: 181546, vacancyEndDate: "2026-12-25T00:00:00.000+05:00", experienceType: ["FULL"], educationLanguage: ["KK"], temporaryJob: false,
  organization: { kkName: "№" + id + " мектеп", ruAddress: addr, kkAddress: addr, contactNumber: "7770000000", contactEmail: "x@y.z" }, specialization: { nameKz: "Физика пәнінің мұғалімі" }, ...extra });
const page = (until: string, extra = "") => `<html>${extra}<script type="application/ld+json">{"@type": "JobPosting","title": "Учитель физики","validThrough": "${until}","hiringOrganization" : {"@type": "Organization","name": "Коммунальное государственное учреждение Школа 9"},"addressLocality": "Западно-Казахстанская область / г. Уральск"}</script><p>Вакансия опубликована 24.11.2026</p><h1>Учитель физики</h1><b>от 150&nbsp;000 до 180 000 тенге</b><i>График работы</i> неполный рабочий день</html>`;

Deno.test("сөз түбірі мен аймақ коды", () => {
  assertEquals([stem("учитель физики"), stem("Учитель английского языка"), stem("учитель"), stem("повар")], ["физик", "английско", "", "повар"]);
  assertEquals([kato("Орал"), kato("Западно-Казахстанская область Уральск"), kato("Алматы"), kato("Алматинская область"), kato("Жамбылская область Тараз"), kato("Марс")], ["270000000", "270000000", "750000000", "190000000", "310000000", ""]);
});
Deno.test("мектеп атауы", () => assertEquals(['"№7 мектебі" КММ', "«№42 «Ақ ниет» гимназиясы» ШЖҚ МКК", "КГУ Школа 9"].map(school), ["№7 мектебі", "№42 «Ақ ниет» гимназиясы", "КГУ Школа 9"]));
Deno.test("Enbek беті: жалақы, мерзім; архив пен ескісі алынбайды", () => {
  const j = fromEnbek(page("24-12-2026"), "u", "Уральск", "2026-12-21")!;
  assertEquals([j.from, j.to, j.until, j.org, j.near, j.part], [150000, 180000, "2026-12-24", "КГУ Школа 9", true, true]);
  assertEquals(fromEnbek(page("20-12-2026"), "u", "", "2026-12-21"), null);
  assertEquals(fromEnbek(page("24-12-2026", "Данная вакансия находится в архиве."), "u", "", "2026-12-21"), null);
});
Deno.test({ name: "үш көз бірге: қала бірінші, байланыс дерегі жоқ, көз құласа қалғаны келеді", sanitizeOps: false, sanitizeResources: false, fn: async () => {
  const real = globalThis.fetch; let down = false;
  globalThis.fetch = (async (u: any, i: any) => {
    const url = String(u), J = (o: unknown) => new Response(JSON.stringify(o));
    if (url.endsWith("/all/filter/sign")) { if (down) return new Response("", { status: 503 }); const f = JSON.parse(i.body).filter; assertEquals([f.search, f.kato], ["физик", "270000000"]);
      return J({ data: [row(1, "Западно-Казахстанская область,Чингирлауский район"), row(2, "Западно-Казахстанская область,город Уральск,улица Самал,72"), row(3, "Западно-Казахстанская область,город Уральск", { vacancyEndDate: "2026-12-01T00:00:00" })] }); }
    if (url.includes("/api/jobs/")) return J({ body: { countHours: 18 } });
    if (url.includes("enbek.kz")) return new Response(page("24-12-2026"));
    throw new Error(url);
  }) as typeof fetch;
  const web = (_q: string, d: string) => Promise.resolve(d === "enbek.kz" ? [{ url: "https://enbek.kz/ru/vacancy/uchitel~1", title: "", text: "" }, { url: "https://enbek.kz/ru/search/vacancy?x=1", title: "", text: "" }]
    : [{ url: "https://uralsk.hh.kz/vacancy/55?from=x", title: "Вакансия Учитель физики в городе Уральск", text: "Уральск" }, { url: "https://hh.kz/vacancy/56", title: "Учитель физики", text: "Атырау" }]);
  try {
    const a = { q: "учитель физики", city: "Орал", region: "Западно-Казахстанская область" };
    const r = await findJobs(a, web, "2026-12-21");
    assertEquals(r.nobd.items.map((x) => [x.url.split("/").pop(), x.hours, x.near]), [["2", 18, true], ["1", 18, false]]);
    assertEquals([r.nobd.total, r.enbek.total, r.hh.items[0].title, r.hh.total], [2, 1, "Учитель физики", 1]);
    assert(!JSON.stringify(r).includes("7770000000") && !JSON.stringify(r).includes("x@y.z"));
    down = true;
    const r2 = await findJobs(a, () => Promise.reject(new Error("кредит бітті")), "2026-12-21");
    assertEquals([r2.nobd.down, r2.enbek.total, r2.hh.total], [true, 0, 0]);
    assert(r2.links.enbek.endsWith("&region_id=27"));
  } finally { globalThis.fetch = real; }
} });
