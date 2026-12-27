import { assert, assertEquals } from "jsr:@std/assert@1";
import { fixMessage, wantsMessage } from "../functions/maestro/index.ts";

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
