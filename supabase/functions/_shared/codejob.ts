// Код тапсырмасының сипаттамасы: code функциясы да, қосымша жабық тұрғанда maestro да осымен құрады

/** Адам өзі атаған тіл. Атамаса не «пайтон емес», «пайтонсыз», «html-де» десе — HTML: іске қосылатын осы ғана */
export function language(said: string): string {
  const t = said.toLowerCase();
  if (/html|хтмл/.test(t)) return "html";
  const m = t.replace(/(?:python|питон|пайтон|c\+\+|java|kotlin|arduino|ардуино)[а-яәіңғүұқөһё-]*(?:сыз|сіз|\s+(?:емес|демей|керек емес|қажет емес|не надо))/g, " ")
    .match(/python|питон|пайтон|c\+\+|си плюс|arduino|ардуино|\bjava\b(?!script)|\bsql\b|kotlin|котлин|c#|pascal|паскаль/)?.[0];
  return !m ? "html" : /p[iy]t|пи|пай/.test(m) ? "python" : /\+|си /.test(m) ? "cpp" : /ard|ард/.test(m) ? "arduino" : /kot|кот/.test(m) ? "kotlin" : /pas|пас/.test(m) ? "pascal" : m;
}

export function prompt(task: string, said: string, history: unknown, lang: string): string {
  const hist = (Array.isArray(history) ? history : []).filter((m: any) => typeof m?.content === "string").slice(-4).map((m: any) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content.slice(0, 700)}`).join("\n");
  return `${hist ? `CONVERSATION BEFORE (context only):\n${hist}\n\n` : ""}TASK:\n${task}${said && said !== task ? `\n\nUSER'S OWN WORDS:\n${said}` : ""}\n\nLANGUAGE: ${lang}`;
}
