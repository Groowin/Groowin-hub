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
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Фондық терең зерттеу: сайт тапсырманы серверге жібереді (research, bg:true), job id-ні осында тіркейді.
 * Қосымша жабық болса да, дабыл әр ~3 минут сайын серверден күйін сұрайды. Дайын болса, хабарлама шығады,
 * басқанда хабта #job=<id> ашылып, жауап чатқа түседі. Телефон сөніп тұрса, қосылғанда дабыл қайта қойылады.
 */
object Jobs {
    private const val PREFS = "groowin"
    private const val CH = "groowin_jobs"
    private const val API = "https://okgphzubuldtdzsfqkap.supabase.co/functions/v1/research"
    private const val EVERY = 3 * 60_000L
    private const val MAX_AGE = 8 * 60_000L

    private fun load(ctx: Context): JSONArray =
        try { JSONArray(ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("jobs", "[]")) } catch (_: Exception) { JSONArray() }

    private fun save(ctx: Context, a: JSONArray) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("jobs", a.toString()).apply()
    }

    fun watch(ctx: Context, id: String, dev: String, q: String) {
        if (!Regex("^[0-9a-f-]{36}$").matches(id) || !Regex("^[A-Za-z0-9-]{16,64}$").matches(dev)) return
        val a = load(ctx)
        for (i in 0 until a.length()) if (a.optJSONObject(i)?.optString("id") == id) return
        a.put(JSONObject().put("id", id).put("dev", dev).put("q", q.take(120)).put("at", System.currentTimeMillis()))
        save(ctx, a)
        schedule(ctx)
        progress(ctx, id, q)
    }

    /** Хабарламаны басқанда Маэстрода сол зерттеу ашылады */
    private fun open(ctx: Context, id: String): PendingIntent = PendingIntent.getActivity(
        ctx, id.hashCode(),
        Intent(Intent.ACTION_VIEW, Uri.parse("https://groowin.github.io/Groowin-hub/#job=$id"), ctx, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    )

    /** «Зерттеп жатырмын» хабарламасы: дайын болғанда сол id-мен ауыстырылады */
    private fun progress(ctx: Context, id: String, q: String) {
        val nm = ctx.getSystemService(NotificationManager::class.java) ?: return
        if (!nm.areNotificationsEnabled()) return
        if (nm.getNotificationChannel(CH) == null)
            nm.createNotificationChannel(NotificationChannel(CH, "Фондық зерттеу", NotificationManager.IMPORTANCE_HIGH))
        val n = Notification.Builder(ctx, CH)
            .setSmallIcon(R.drawable.ic_stat)
            .setContentTitle("Маэстро зерттеп жатыр")
            .setContentText(q.ifEmpty { "Интернеттен іздеп, салыстырып жатыр" })
            .setContentIntent(open(ctx, id))
            .setOngoing(true)
            .setProgress(0, 0, true)
            .setOnlyAlertOnce(true)
            .build()
        nm.notify(id.hashCode(), n)
    }

    /** Қосымша ашық, бірақ экран сөніп/жасырын тұрғанда жауап келсе: хабарлама шығарамыз */
    fun done(ctx: Context, id: String, q: String) {
        unwatch(ctx, id)
        notify(ctx, id, "Терең зерттеу дайын", q.ifEmpty { "Жауапты көру үшін бас" })
    }

    fun unwatch(ctx: Context, id: String) {
        try { ctx.getSystemService(NotificationManager::class.java)?.cancel(id.hashCode()) } catch (_: Exception) {}
        val a = load(ctx); val b = JSONArray()
        for (i in 0 until a.length()) { val o = a.optJSONObject(i) ?: continue; if (o.optString("id") != id) b.put(o) }
        save(ctx, b)
    }

    private fun pending(ctx: Context) = PendingIntent.getBroadcast(
        ctx, 9301, Intent(ctx, JobsReceiver::class.java),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    )

    fun schedule(ctx: Context) {
        if (load(ctx).length() == 0) return
        val am = ctx.getSystemService(AlarmManager::class.java) ?: return
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, System.currentTimeMillis() + EVERY, pending(ctx))
    }

    /** Бір айналым: әр тапсырманың күйін сұрап, біткенін хабарлаймыз */
    fun check(ctx: Context) {
        val a = load(ctx); val keep = JSONArray()
        for (i in 0 until a.length()) {
            val o = a.optJSONObject(i) ?: continue
            val id = o.optString("id"); val q = o.optString("q")
            if (System.currentTimeMillis() - o.optLong("at") > MAX_AGE) {
                // Тым ұзаққа созылды: «зерттеп жатыр» хабарламасы мәңгі тұрып қалмасын
                try { ctx.getSystemService(NotificationManager::class.java)?.cancel(id.hashCode()) } catch (_: Exception) {}
                notify(ctx, id, "Зерттеу аяқталмады", "Қайта көріп көр: $q")
                continue
            }
            val st = try { poll(id, o.optString("dev")) } catch (_: Exception) { null }
            when (st) {
                "done" -> notify(ctx, id, "Терең зерттеу дайын", q.ifEmpty { "Жауапты көру үшін бас" })
                "error" -> notify(ctx, id, "Зерттеу аяқталмады", "Қайта көріп көр: $q")
                else -> keep.put(o)
            }
        }
        save(ctx, keep)
        schedule(ctx)
    }

    private fun poll(id: String, dev: String): String? {
        val con = URL(API).openConnection() as HttpURLConnection
        con.requestMethod = "POST"
        con.connectTimeout = 8000; con.readTimeout = 10000
        con.setRequestProperty("Content-Type", "application/json")
        con.setRequestProperty("Authorization", "Bearer $dev")
        con.doOutput = true
        con.outputStream.use { it.write("""{"poll":"$id"}""".toByteArray()) }
        if (con.responseCode == 404) return "error"
        if (con.responseCode != 200) return null
        return JSONObject(con.inputStream.bufferedReader().use { it.readText() }).optString("status")
    }

    private fun notify(ctx: Context, id: String, title: String, text: String) {
        Inbox.put(ctx, Inbox.id("job:$id", 0), System.currentTimeMillis(), title, text, "#job=$id")
        val nm = ctx.getSystemService(NotificationManager::class.java) ?: return
        if (!nm.areNotificationsEnabled()) return
        if (nm.getNotificationChannel(CH) == null)
            nm.createNotificationChannel(NotificationChannel(CH, "Фондық зерттеу", NotificationManager.IMPORTANCE_HIGH))
        val n = Notification.Builder(ctx, CH)
            .setSmallIcon(R.drawable.ic_stat)
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(open(ctx, id))
            .setAutoCancel(true)
            .build()
        nm.notify(id.hashCode(), n)
    }
}

class JobsReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, i: Intent) {
        val pr = goAsync()
        Thread {
            try { Jobs.check(ctx) } catch (_: Exception) {}
            pr.finish()
        }.start()
    }
}
