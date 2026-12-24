// «Қалада»: афиша бетін оқу, күн мен жыл, қайталанған шара, құлаған бет, қолмен қосу
import { assert, assertEquals } from "jsr:@std/assert@1";
Deno.env.set("SUPABASE_URL", Deno.env.get("SUPABASE_URL") ?? "https://x.supabase.co"); Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "x"); Deno.env.set("GROOWIN_TEST", "1");
import { feed, holidays, main, merge, price, title, when } from "../functions/events/parse.ts";
const { handle, load, valid } = await import("../functions/events/index.ts");
const now = Date.parse("2026-12-24T10:00:00Z");
// Сайттың жазық пішімі: әр мән өз индексінде
function page(data: unknown) {
  const a: unknown[] = [];
  const put = (v: any): number => { const i = a.push(null) - 1; a[i] = Array.isArray(v) ? v.map(put) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, put(x)])) : v; return i; };
  const root = a.push(null) - 1, d = put({ data }); a[root] = ["ShallowReactive", d];
  return `<html><script type="application/json" id="__NUXT_DATA__">${JSON.stringify(a)}</script></html>`;
}
const row = (id: number, t: string, date?: string, extra = {}) => ({ id, title: t, date, place: "Зал,  Абая 1, ", priceFrom: "10 000 ₸", ...extra });
const list = (...r: unknown[]) => page({ 'feed:almaty:{"x":1}': { data: r, meta: { total: r.length } } });

Deno.test("күн: жыл ауысуы, сағатсыз, қате", () => {
  assertEquals(when("25 декабря в 18:30", now), { day: "2026-12-25", time: "18:30" });
  assertEquals(when("4 января 2027 в 18:00", now), { day: "2027-01-04", time: "18:00" });
  assertEquals(when("4 января", now), { day: "2027-01-04", time: "" });
  assertEquals(when("14 мая 2027 в 9:05, Дворец", now), { day: "2027-05-14", time: "09:05" });
  assertEquals(when("20 декабря", now)?.day, "2026-12-20");
  assertEquals([when(undefined, now), when("скоро", now), when("31 февраля 2027", now)], [null, null, null]);
});
Deno.test("баға мен атау: афиша сайтының аты қалмайды", () => {
  assertEquals([price("10 000 ₸"), price("Бесплатно"), price(undefined)], [10000, 0, null]);
  assertEquals([title("«Щелкунчик» — спектакль | Давай Сходим"), title("Sxodim Fest"), title("Концерт от «Давай сходим!»")], ["«Щелкунчик» — спектакль", "Fest", "Концерт"]);
});
Deno.test("тізім: өткені, күні жоғы, трейдинг алынбайды", () => {
  const l = feed(list(row(1, "Концерт", "25 декабря в 18:30"), row(2, "Ескі", "20 декабря"), row(3, "Күнсіз"), row(4, "Мастер-класс по трейдингу", "26 декабря")), "concert", now);
  assertEquals(l, [{ id: "s1", cat: "concert", title: "Концерт", day: "2026-12-25", time: "18:30", place: "Зал, Абая 1", price: 10000 }]);
});
Deno.test("басты бет: алыстағы концерт, қайталанғаны бір рет", () => {
  const m = main(page({ "home-blocks:almaty": { blocks: [{ slides: [
    { id: 9, kicker: "Концерты", title: "Үлкен концерт", subtitle: "14 февраля 2027 в 19:00, Дворец спорта, Абая 44", to: "/almaty/event/x" },
    { id: 1, kicker: "Концерты", title: "Концерт", subtitle: "25 декабря в 18:30, Зал", to: "/almaty/event/y" }, { id: 5, title: "Журнал", to: "/almaty/journal/z" }] }, {}] } }), now);
  assertEquals(m.map((x) => [x.id, x.day, x.place]), [["s9", "2027-02-14", "Дворец спорта, Абая 44"], ["s1", "2026-12-25", "Зал"]]);
  const all = merge([m, feed(list(row(1, "Концерт", "25 декабря в 18:30"), row(7, "концерт", "25 декабря в 18:30")), "concert", now)]);
  assertEquals(all.map((x) => [x.id, x.price]), [["s1", 10000], ["s9", null]]);
});
Deno.test("мерекелер жыл ауысуынан өтеді, Конституция күні 15 наурыз", () => {
  assertEquals(holidays(now).map((x) => x.day), ["2027-01-01", "2027-01-07"]);
  assertEquals(holidays(Date.parse("2027-08-20T00:00:00Z"), 30), []);
  assertEquals(holidays(Date.parse("2027-03-10T00:00:00Z"), 8)[0].title, "Конституция күні");
});
Deno.test("құлаған бет: екеуіне дейін шыдайды, артық болса ескісі қалады", async () => {
  const get = (bad: number) => { let n = 0; return (p: string) => { if (p === "almaty") return Promise.resolve(page({ "home-blocks:almaty": { blocks: [] } })); return n++ < bad ? Promise.reject(new Error("503")) : Promise.resolve(list(row(1, "Концерт", "25 декабря"))); }; };
  assertEquals((await load("almaty", get(2), now))?.length, 1);
  assertEquals(await load("almaty", get(3), now), null);
  assertEquals(await load("oral", (p: string) => Promise.resolve(p === "uralsk" ? page({ "home-blocks:uralsk": { blocks: [] } }) : null), now), []);
});
Deno.test("қолмен қосу: тексеру мен рұқсат", async () => {
  const ok = { op: "add", city: "oral", cat: "concert", title: "Алаңдағы концерт", day: "2099-01-05", time: "18:00", place: "Орталық алаң", price: 0 };
  assertEquals((valid(ok) as any).title, "Алаңдағы концерт");
  for (const bad of [{ city: "paris" }, { title: "a" }, { day: "2099-02-31" }, { day: "2020-01-01" }, { time: "25:00" }, { price: -5 }, { city: "constructor" }]) assert(typeof valid({ ...ok, ...bad }) === "string", JSON.stringify(bad));
  const send = (b: unknown) => handle(new Request("http://x", { method: "POST", body: JSON.stringify(b) }));
  assertEquals((await send(ok)).status, 403);
  assertEquals((await send({ op: "del", id: "m1" })).status, 403);
  assertEquals((await send({ op: "list", city: "paris" })).status, 400);
});
