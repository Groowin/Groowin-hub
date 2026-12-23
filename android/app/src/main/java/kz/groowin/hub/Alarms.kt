package kz.groowin.hub

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Locale

/**
 * Маэстро қойған ескерткіштер: нақты уақытта хабарландыру шығады (күнтізбеге тәуелсіз).
 * Тізім SharedPreferences-те сақталады; қайта қою және келмей қалғанын табу — Wake.kt.
 * Дәл уақыт: Android 13+ USE_EXACT_ALARM, 12-де SCHEDULE_EXACT_ALARM; рұқсат болмаса бірнеше минут кешігуі мүмкін.
 */
object Alarms {
    private const val PREFS = "groowin"
    private const val KEY = "alarms"
    const val CH = "groowin_alarm"
    const val ACTION = "kz.groowin.hub.ALARM"

    private fun read(ctx: Context): JSONArray =
        try { JSONArray(ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "[]")) } catch (e: Exception) { JSONArray() }

    private fun write(ctx: Context, a: JSONArray) =
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, a.toString()).apply()

    fun notifOk(ctx: Context): Boolean = ctx.getSystemService(NotificationManager::class.java)?.areNotificationsEnabled() == true

    fun exactOk(ctx: Context): Boolean {
        val am = ctx.getSystemService(AlarmManager::class.java) ?: return false
        return Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()
    }

    /** every: неше күн сайын қайталанады (English: 7), 0 — бір рет. at мәтін болса, белдеу ауысқанда да сол сағатта қалады.
     *  {id, title, text, every, at: "YYYY-MM-DD HH:MM" немесе миллисекунд} → {ok, id, at, exact, notif} */
    fun set(ctx: Context, json: String): String {
        val o = try { JSONObject(json) } catch (e: Exception) { return err("JSON қате") }
        val at = when (val v = o.opt("at")) {
            is Number -> v.toLong()
            is String -> try { local(v) } catch (e: Exception) { return err("Уақыт пішімі қате: $v") }
            else -> return err("Уақыт жоқ")
        }
        if (at < System.currentTimeMillis() - 60_000) return err("Бұл уақыт өтіп кеткен")
        val id = o.optString("id").ifEmpty { "a" + System.currentTimeMillis() }
        val item = JSONObject().put("id", id).put("title", o.optString("title").take(120).ifEmpty { "Ескерткіш" })
            .put("text", o.optString("text").take(400)).put("at", at).put("every", o.optInt("every", 0).coerceIn(0, 31))
        if (o.opt("at") is String) item.put("local", o.optString("at").trim())
        val list = read(ctx)
        val out = JSONArray()
        for (i in 0 until list.length()) { val x = list.optJSONObject(i) ?: continue; if (x.optString("id") != id && x.optLong("at") > System.currentTimeMillis() - 86_400_000L) out.put(x) }
        out.put(item)
        write(ctx, out)
        Due.drop(ctx, "a:$id")
        schedule(ctx, item)
        return JSONObject().put("ok", true).put("id", id).put("at", at).put("exact", exactOk(ctx)).put("notif", notifOk(ctx)).toString()
    }

    private fun local(s: String) = SimpleDateFormat("yyyy-MM-dd H:mm", Locale.US).parse(s.trim())!!.time

    fun cancel(ctx: Context, id: String) {
        val list = read(ctx)
        val out = JSONArray()
        for (i in 0 until list.length()) { val x = list.optJSONObject(i) ?: continue; if (x.optString("id") == id) unschedule(ctx, x) else out.put(x) }
        write(ctx, out)
    }

    /** Алдағы ескерткіштер (Маэстро контексі үшін) */
    fun list(ctx: Context): String {
        val now = System.currentTimeMillis()
        val list = read(ctx)
        val out = JSONArray()
        val f = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US)
        for (i in 0 until list.length()) {
            val x = list.optJSONObject(i) ?: continue
            if (x.optLong("at") > now) out.put(JSONObject().put("id", x.optString("id")).put("title", x.optString("title")).put("at", f.format(x.optLong("at"))))
        }
        return JSONObject().put("alarms", out).put("exact", exactOk(ctx)).put("notif", notifOk(ctx)).toString()
    }

    private fun pending(ctx: Context, id: String, at: Long = 0) = PendingIntent.getBroadcast(
        ctx, id.hashCode(),
        Intent(ACTION, Uri.parse("groowin-alarm://$id"), ctx, AlarmReceiver::class.java).putExtra("id", id).putExtra("at", at),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    )

    private fun schedule(ctx: Context, x: JSONObject) {
        val at = x.optLong("at"); val id = x.optString("id")
        Due.set(ctx, "a:$id", at) { pending(ctx, id, at) }
    }

    private fun unschedule(ctx: Context, x: JSONObject) {
        ctx.getSystemService(AlarmManager::class.java)?.cancel(pending(ctx, x.optString("id")))
        Due.drop(ctx, "a:" + x.optString("id"))
    }

    fun scheduleAll(ctx: Context) {
        val list = read(ctx)
        val now = System.currentTimeMillis()
        val all = (0 until list.length()).mapNotNull { list.optJSONObject(it) }
        for (x in all) {
            if (x.optLong("at") <= now && !roll(x, now)) continue
            // Белдеу ауысса, «18:00» сол жердің 18:00-і болып қалады
            if (x.has("local")) try { x.put("at", local(x.getString("local"))) } catch (e: Exception) {}
            if (x.optLong("at") > now) schedule(ctx, x)
        }
        write(ctx, JSONArray(all))
    }

    /** English ескертуін ескі нұсқа every-сіз қойған: оны да апта сайын жалғастырамыз */
    private fun every(x: JSONObject) = x.optInt("every", 0).takeIf { it > 0 } ?: if (Regex("^en-\\d$").matches(x.optString("id"))) 7 else 0

    /** Қайталанатын ескерткішті келесі уақытына жылжыту */
    private fun roll(x: JSONObject, now: Long): Boolean {
        val every = every(x)
        if (every <= 0) return false
        val c = java.util.Calendar.getInstance().apply { timeInMillis = x.optLong("at"); while (timeInMillis <= now) add(java.util.Calendar.DAY_OF_YEAR, every) }
        x.put("at", c.timeInMillis)
        if (x.has("local")) x.put("local", SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).format(c.timeInMillis))
        return true
    }

    fun fire(ctx: Context, id: String, due: Long = 0, quiet: Boolean = false) {
        val list = read(ctx)
        var item: JSONObject? = null
        for (i in 0 until list.length()) { val x = list.optJSONObject(i) ?: continue; if (x.optString("id") == id) item = x }
        val x = item ?: return
        val at = if (due > 0) due else x.optLong("at")
        val text = x.optString("text").ifEmpty { SimpleDateFormat("HH:mm", Locale.US).format(at) }
        val note = Inbox.id("a:$id", at)
        Inbox.put(ctx, note, at, x.optString("title"), text, if (Regex("^en-\\d$").matches(id)) "english/" else "")
        // Тізім бұрынырақ жылжытылған болуы да мүмкін (scheduleAll), сондықтан қайталанатынды әрқашан қоямыз
        if (every(x) > 0) { if (x.optLong("at") <= System.currentTimeMillis()) roll(x, System.currentTimeMillis()); write(ctx, list); schedule(ctx, x) }
        val nm = ctx.getSystemService(NotificationManager::class.java) ?: return
        if (quiet) return
        if (nm.getNotificationChannel(CH) == null) {
            val ch = NotificationChannel(CH, "Маэстро ескерткіштері", NotificationManager.IMPORTANCE_HIGH)
            ch.enableVibration(true)
            nm.createNotificationChannel(ch)
        }
        val open = PendingIntent.getActivity(
            ctx, id.hashCode() + 1, Inbox.open(ctx, note),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val n = Notification.Builder(ctx, CH)
            .setSmallIcon(R.drawable.ic_stat)
            .setContentTitle("⏰ " + x.optString("title"))
            .setContentText(text)
            .setStyle(Notification.BigTextStyle().bigText(text))
            .setCategory(Notification.CATEGORY_REMINDER)
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
        nm.notify(id.hashCode(), n)
    }

    private fun err(t: String) = JSONObject().put("ok", false).put("error", t).toString()
}

/** Ескерткіш уақыты келгенде. Қайта қоятын — WakeReceiver */
class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, i: Intent) {
        try {
            val id = i.getStringExtra("id") ?: return
            val at = i.getLongExtra("at", 0)
            if (i.action == Alarms.ACTION && Wake.arrived(ctx, "a:$id", at)) Alarms.fire(ctx, id, at)
        } catch (e: Exception) {}
    }
}
