// Фондық жұмыс біткенде телефонға хабарлама. Google мен Apple-ге тек жалпы сөз кетеді («Бағдарлама дайын»), сұрақ пен жауаптың мәтіні кетпейді.
import { db } from "./access.ts";
import { parseKey, send } from "./fcm.ts";
import { isWeb, sendWeb } from "./webpush.ts";

const MIN = 60e3, KZ = 5 * 3600e3;
/** Түнде (23:00–08:00, Алматы) көптен күткен жұмыс оятпайды, таңғы 08:00-ге қалады. Жаңа ғана сұраған болса, бірден барады */
export function when(asked: number, now = Date.now()): number {
  const d = new Date(now + KZ), h = d.getUTCHours();
  if ((h >= 8 && h < 23) || now - asked < 20 * MIN) return now;
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + (h >= 23 ? 1 : 0), 8) - KZ;
}

async function deliver(n: { email: string; title: string; body: string; tag: string }): Promise<void> {
  const k = parseKey(Deno.env.get("FCM_KEY"));
  if (typeof k === "string") console.log("notify key", k);
  const { data } = await db.from("push_devices").select("id,token").eq("email", n.email).not("token", "is", null);
  await Promise.all((data || []).map(async (x: { id: string; token: string }) => {
    const web = isWeb(x.token);
    if (!web && typeof k === "string") return;
    // Қосымша жабық болса, хабарламаны Android өзі көрсетеді. Арна мен белгі қосымшада бар (Alarms.kt, ic_stat)
    const r = await (web ? sendWeb(x.token, { t: n.title, b: n.body, g: n.tag.slice(0, 60), go: "#maestro" }) : send(k as Exclude<typeof k, string>, x.token, false, {
      notification: { title: n.title, body: n.body },
      android: { priority: "HIGH", ttl: "86400s", notification: { channel_id: "groowin_alarm", icon: "ic_stat", tag: n.tag.slice(0, 60), default_sound: true } },
    })).catch((e) => (e as Error).message);
    console.log(web ? "notify web" : "notify", x.id.slice(0, 8), r);
    if (r === "dead") await db.from("push_devices").update({ token: null }).eq("id", x.id).eq("token", x.token);
  }));
}

export async function notify(email: string, asked: number, title: string, body: string, tag: string): Promise<void> {
  try {
    const at = when(asked);
    if (at > Date.now()) await db.from("push_notes").insert({ email, at: new Date(at).toISOString(), title, body, tag });
    else await deliver({ email, title, body, tag });
  } catch (e) { console.log("notify err", (e as Error).message); }
}

/** Таңға қалдырылғандары (cron шақырады) */
export async function flush(): Promise<void> {
  const { data } = await db.rpc("notes_claim");
  for (const n of data || []) await deliver(n).catch(() => {});
}

/** Қайталау аралығы: алдымен жиі, кейін сағат сайын. Барлығы жарты тәуліктей */
export const TRIES = 16;
export const pause = (tries: number) => [0.4, 1, 2, 4, 8, 15, 30][tries] ?? 60;
export const later = (tries: number) => new Date(Date.now() + pause(tries) * MIN).toISOString();
/** Күндік лимит таңғы 05:00-де жаңарады */
export function reset(now = Date.now()): string {
  const d = new Date(now + KZ - 5 * 3600e3);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) + 2 * MIN).toISOString();
}
