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
 * Тізім SharedPreferences-те сақталады, телефон қайта қосылса BOOT_COMPLETED арқылы қайта қойылады.
 * Дәл уақыт: Android 13+ USE_EXACT_ALARM, 12-де SCHEDULE_EXACT_ALARM; рұқсат болмаса бірнеше минут кешігуі мүмкін.
 */
object Alarms {
    private const val PREFS = "groowin"
    private const val KEY = "alarms"
    private const val CH = "groowin_alarm"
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

    /** {id, title, text, at: "YYYY-MM-DD HH:MM" немесе миллисекунд} → {ok, id, at, exact, notif} */
    fun set(ctx: Context, json: String): String {
        val o = try { JSONObject(json) } catch (e: Exception) { return err("JSON қате") }
        val at = when (val v = o.opt("at")) {
            is Number -> v.toLong()
            is String -> try { SimpleDateFormat("yyyy-MM-dd H:mm", Locale.US).parse(v.trim())!!.time } catch (e: Exception) { return err("Уақыт пішімі қате: $v") }
            else -> return err("Уақыт жоқ")
        }
        if (at < System.currentTimeMillis() - 60_000) return err("Бұл уақыт өтіп кеткен")
        val id = o.optString("id").ifEmpty { "a" + System.currentTimeMillis() }
        val item = JSONObject().put("id", id).put("title", o.optString("title").take(120).ifEmpty { "Ескерткіш" })
            .put("text", o.optString("text").take(400)).put("at", at)
        val list = read(ctx)
        val out = JSONArray()
        for (i in 0 until list.length()) { val x = list.optJSONObject(i) ?: continue; if (x.optString("id") != id && x.optLong("at") > System.currentTimeMillis() - 86_400_000L) out.put(x) }
        out.put(item)
        write(ctx, out)
        schedule(ctx, item)
        return JSONObject().put("ok", true).put("id", id).put("at", at).put("exact", exactOk(ctx)).put("notif", notifOk(ctx)).toString()
    }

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

    private fun pending(ctx: Context, id: String) = PendingIntent.getBroadcast(
        ctx, id.hashCode(),
        Intent(ACTION, Uri.parse("groowin-alarm://$id"), ctx, AlarmReceiver::class.java).putExtra("id", id),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    )

    private fun schedule(ctx: Context, x: JSONObject) {
        val am = ctx.getSystemService(AlarmManager::class.java) ?: return
        val at = x.optLong("at")
        val pi = pending(ctx, x.optString("id"))
        try {
            if (exactOk(ctx)) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
        } catch (e: SecurityException) { am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi) }
    }

    private fun unschedule(ctx: Context, x: JSONObject) {
        ctx.getSystemService(AlarmManager::class.java)?.cancel(pending(ctx, x.optString("id")))
    }

    fun scheduleAll(ctx: Context) {
        val list = read(ctx)
        val now = System.currentTimeMillis()
        for (i in 0 until list.length()) { val x = list.optJSONObject(i) ?: continue; if (x.optLong("at") > now - 60_000) schedule(ctx, x) }
    }

    fun fire(ctx: Context, id: String) {
        val list = read(ctx)
        var item: JSONObject? = null
        for (i in 0 until list.length()) { val x = list.optJSONObject(i) ?: continue; if (x.optString("id") == id) item = x }
        val x = item ?: return
        val nm = ctx.getSystemService(NotificationManager::class.java) ?: return
        if (nm.getNotificationChannel(CH) == null) {
            val ch = NotificationChannel(CH, "Маэстро ескерткіштері", NotificationManager.IMPORTANCE_HIGH)
            ch.enableVibration(true)
            nm.createNotificationChannel(ch)
        }
        val open = PendingIntent.getActivity(
            ctx, id.hashCode() + 1,
            Intent(Intent.ACTION_VIEW, Uri.parse("https://groowin.github.io/Groowin-hub/#maestro"), ctx, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val text = x.optString("text").ifEmpty { SimpleDateFormat("HH:mm", Locale.US).format(x.optLong("at")) }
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

/** Ескерткіш уақыты келгенде және телефон қайта қосылғанда */
class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, i: Intent) {
        try {
            if (i.action == Alarms.ACTION) Alarms.fire(ctx, i.getStringExtra("id") ?: return)
            else Alarms.scheduleAll(ctx)
        } catch (e: Exception) {}
    }
}
