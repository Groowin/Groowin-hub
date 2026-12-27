import { assert, assertEquals } from "jsr:@std/assert@1";
import { fixCode, fixMessage, tellsEvent, wantsCode, wantsMessage } from "../functions/maestro/index.ts";

const u = (content: string) => [{ role: "user", content }];
Deno.test("хабарлама сұрауы танылады", () => {
  for (const q of ["вацапқа ата-аналарға ертеңгі жиналыс туралы жаз", "Ватсапқа собщение дайындап бер", "WhatsApp-қа директорға хабарлама жазып берші", "напиши сообщение родителям в ватсап", "собщение жаз әріптесіме"]) assert(wantsMessage(u(q)), q);
  for (const q of ["маған сағат 5-те хабарлама жібер", "gmail-ға хабарлама жаз", "бүгін қандай жоспар бар", "Ньютон заңын түсіндір", "неге хабарлама келмейді"]) assert(!wantsMessage(u(q)), q);
  assert(wantsMessage([{ role: "assistant", content: "Дайын.\n[ЖҮЙЕ ЖАЗБАСЫ: хабарлама дайындалды]" }, { role: "user", content: "Қысқарт" }]));
});
Deno.test("карточка модель ұмытса да шығады", () => {
  const t = "Құрметті ата-аналар! Ертең сағат 18:00-де жиналыс болады.";
  assertEquals(fixMessage(`Мынау:\n«${t}»`, [], true), { reply: "Мынау:", actions: [{ do: "message", to: "", text: t }] });
  assertEquals(fixMessage(`> ${t}\n> Күтеміз.`, [], true).actions[0].text, `${t}\nКүтеміз.`);
  assertEquals(fixMessage("Дайын", [{ do: "whatsapp", to: "Анам", message: t }], false).actions, [{ do: "message", to: "Анам", text: t }]);
  assertEquals(fixMessage("Дайын", [{ do: "tool", name: "message", args: { text: t } }], true).actions, [{ do: "message", to: "", text: t }]);
  assertEquals(fixMessage("Не туралы жазайын?", [], true), { reply: "Не туралы жазайын?", actions: [] });
  assertEquals(fixMessage(`«${t}»`, [{ do: "open", id: "platform" }], false).actions.length, 1);
});

Deno.test("алдағы оқиға: айтса танылады, сұрақ пен ескерткіш танылмайды", () => {
  const t = (c: string) => tellsEvent([{ role: "user", content: c }]);
  for (const x of ["Ертең 8Б-да ашық сабақ болады, 10:00-де басталады", "жұма күні директормен жиналыс", "Завтра экзамен в 9:00", "бүгін 15:30-да дәрігерге барам"]) if (!t(x)) throw new Error("танылмады: " + x);
  for (const x of ["Ертең сабақ нешеде?", "ертең сағат 9-да сабақты еске сал", "Ом заңын түсіндір", "ертең ҚМЖ жазып бітірем"]) if (t(x)) throw new Error("артық: " + x);
});

Deno.test("код сұрауы танылады, оқу бағдарламасы мен түсіндіру емес", () => {
  for (const x of ["маятник симуляциясын жаса", "Жылан ойынын жазып бер", "3D күн жүйесін модельдеп жаса", "питонда факториал коды жаз", "сделай калькулятор", "html сайт жасап берші", "толқын анимациясын құрастыр"]) assert(wantsCode(u(x)), x);
  for (const x of ["8-сыныпқа оқу бағдарламасын жаз", "код деген не", "ҚМЖ жазып бер, ойын қос", "маятник анимациясын көрсет", "бүгін ойын бар ма", "ертең жиналыс бар", "жоспар жаса", "ертең 5-те ойын бар, жазып қой", "ойын болады, еске сал", "жазда ойын көп", "ойын ойнап отырмын, не жасайын", "домофон коды 45, жазып ал", "Minecraft ойынын кім жасаған", "бұл сайтты кім жасады", "Python тілінде жазылған бағдарламалар"]) assert(!wantsCode(u(x)), x);
});
Deno.test("код әрекеті: ұмытылса қосылады, reply-дағы код алынады, керек еместе тимейді", () => {
  const r = fixCode("Міне:\n```js\nlet a=1\n```", [{ do: "draw", items: [] }], true, "ойын жаса");
  assertEquals(r, { reply: "Жазып жатырмын. Терезені жаба берсең де болады: дайын болғанда хабарлаймын.", actions: [{ do: "code", title: "", task: "ойын жаса", change: false }] });
  assertEquals(fixCode("Мысал: ```a```", [], false, "x"), { reply: "Мысал: ```a```", actions: [] });
  assertEquals(fixCode("Жазамын", [{ do: "code", task: "түсі қызыл", change: true }], false, "x").actions, [{ do: "code", title: "", task: "түсі қызыл", change: true }]);
  assertEquals(fixCode("Ok", [{ do: "code" }], false, "x").actions, []);
});
