// Код режимі: ЖИ жазған HTML бағдарламаны іске қоспай-ақ тексереді. Жиі кездесетін қателерді ережемен ұстайды.
// broken — мүлде жүрмейді (синтаксис), ондай жауап қабылданбайды. lint — түзетуші айналымға берілетін тізім.
import { strip } from "./kit.ts";

const scripts = (html: string) => [...html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/gi)].filter((m) => !/type\s*=\s*["']?(?!text\/javascript|application\/javascript)/i.test(m[1])).map((m) => m[2]);

export function broken(code: string): string {
  for (const js of scripts(strip(code))) {
    try { new Function(js); } catch (e) { if (e instanceof SyntaxError) return e.message; } // орта eval-ға рұқсат бермесе, тексерусіз өтеді
  }
  return "";
}

export function lint(code: string): string[] {
  const html = strip(code), js = scripts(html).join("\n"), out: string[] = [];
  const bad = broken(html);
  if (bad) out.push("JavaScript syntax error: " + bad);
  // Элемент нөмірлері: JS ішінде құрылатындары да саналады
  const ids = new Set([...html.matchAll(/\bid\s*=\s*\\?["'`]([\w-]+)/g)].map((m) => m[1]));
  const dollar = /\$\s*=\s*\(?\s*\w+\s*\)?\s*=>\s*document\.getElementById|function\s+\$\s*\(\s*\w+\s*\)\s*\{\s*return\s+document\.getElementById/.test(js);
  const refs = [...js.matchAll(/(?:getElementById|K\.stage|K\.graph)\(\s*["'`]([\w-]+)["'`]/g), ...(dollar ? js.matchAll(/\$\(\s*["'`]([\w-]+)["'`]\s*\)/g) : [])].map((m) => m[1]);
  // `id="cell-${i}"` сияқты құрастырылатын нөмірлер болса, жоғы анық емес
  if (!/\bid\s*=\s*\\?["'`][\w-]*\$\{|\.id\s*=\s*[^=\s"'`]/.test(js)) for (const r of new Set(refs)) if (!ids.has(r)) out.push(`Element with id "${r}" is used in the script but does not exist in the page.`);
  for (const m of js.matchAll(/(?:const|let|var)\s+([\w$]+)\s*=\s*K\.loop\(/g)) {
    const n = m[1].replace(/\$/g, "\\$");
    if (!new RegExp(`\\b${n}\\s*\\.\\s*(?:start|toggle)\\b`).test(js)) out.push(`The animation loop "${m[1]}" is never started: call ${m[1]}.start() (or .toggle()) in the start button handler.`);
  }
  const has = new Set(["color", "alpha", "num", "stage", "loop", "text", "arrow", "ball", "box", "car", "shadow", "ground", "ruler", "graph", "burst", "sound", "ranges", "scene", "marks", "orbit"]);
  for (const f of new Set([...js.matchAll(/\bK\.(\w+)\s*\(/g)].map((m) => m[1]))) if (!has.has(f)) out.push(`K.${f} does not exist in the kit.`);
  if (/Юпитер|Jupiter|Нептун|Сатурн/.test(js) && /\b(?:a|dist|au|r|orbit)\s*:\s*\d/i.test(js) && !/K\.planets/.test(js)) out.push("Planet data is typed by hand and is often wrong: use K.planets (real a in AU, T in years, km, color) and K.orbit(p.a, rMin, rMax) for the drawing.");
  const loose = /querySelectorAll|\.(?:elements|children)\b|FormData|addEventListener\(\s*["'](?:input|change)["']/.test(js);
  for (const m of html.matchAll(/<input\b[^>]*type\s*=\s*["']?range[^>]*>/gi)) {
    const id = /\bid\s*=\s*["']?([\w-]+)/.exec(m[0])?.[1];
    if (!loose && id && !new RegExp(`["'\`#]${id}["'\`]`).test(js) && !new RegExp(`(?<![-\\w.])${id}\\.(?:value|oninput)`).test(js)) out.push(`The slider "${id}" is not connected to anything.`);
  }
  if (/\.k-(?:btn|panel|range|app|over|stats|seg)\s*\{/.test(html)) out.push("The page's own CSS redefines kit classes (.k-...): delete those rules and rely on the kit, keep only new classes.");
  return out.slice(0, 10);
}
