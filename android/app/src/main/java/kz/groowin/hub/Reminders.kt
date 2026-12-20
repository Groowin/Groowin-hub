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
import java.util.Calendar

/**
 * Еске салғыш: «Жобаларым»-дағы мерзімі келген қадамдар туралы күн сайын таңғы 08:00-де хабарлама.
 * Хаб беті тізімді береді (plans.js → GroowinApp.setReminders), біз оны сақтап, келесі 08:00-ге
 * бір дабыл қоямыз. Дабыл келгенде бүгінгі және кешіккен қадамдарды санап, хабарлама шығарамыз
 * да келесі күнге қайта қоямыз. Телефон қайта қосылса, BOOT_COMPLETED арқылы қайта қойылады.
 * Дәл уақыт рұқсаты керек емес: Android хабарламаны бірнеше минут кешіктіруі мүмкін.
 */
object Reminders {
    private const val PREFS = "groowin"
    private const val CH = "groowin_plan"
    private const val HOUR = 8

    /** [{ task, due: "YYYY-MM-DD", project }] — тек орындалмаған, мерзімі бар қадамдар */
    fun set(ctx: Context, json: String) {
        try { JSONArray(json) } catch (e: Exception) { return }
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("plan", json).apply()
        schedule(ctx)
        HubWidget.refresh(ctx)
    }

    fun schedule(ctx: Context) {
        val am = ctx.getSystemService(AlarmManager::class.java) ?: return
        val c = Calendar.getInstance().apply {
            set(Calendar.HOUR_OF_DAY, HOUR); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
            if (timeInMillis <= System.currentTimeMillis()) add(Calendar.DAY_OF_YEAR, 1)
        }
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, c.timeInMillis, pending(ctx))
    }

    private fun pending(ctx: Context) = PendingIntent.getBroadcast(
        ctx, 9001, Intent(ctx, ReminderReceiver::class.java),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    )

    private fun today(): String {
        val c = Calendar.getInstance()
        return "%04d-%02d-%02d".format(c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH))
    }

    fun fire(ctx: Context) {
        val sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val t = today()
        if (sp.getString("plan_told", "") == t) return // бір күнде бір рет
        val list = try { JSONArray(sp.getString("plan", "[]")) } catch (e: Exception) { JSONArray() }
        val now = mutableListOf<String>()
        var late = 0
        for (i in 0 until list.length()) {
            val o = list.optJSONObject(i) ?: continue
            val due = o.optString("due")
            if (due == t) now.add(o.optString("task")) else if (due.isNotEmpty() && due < t) late++
        }
        if (now.isEmpty() && late == 0) return
        sp.edit().putString("plan_told", t).apply()

        val title = when {
            now.size == 1 -> "Бүгін: ${now[0]}"
            now.size > 1 -> "Бүгін ${now.size} қадам бар"
            else -> "$late қадамның мерзімі өтті"
        }
        val text = buildString {
            if (now.size > 1) append(now.take(3).joinToString(" · "))
            if (late > 0 && now.isNotEmpty()) { if (isNotEmpty()) append(". "); append("Кешіккені: $late") }
            if (isEmpty()) append("Маэстро қайта жоспарлап береді")
        }
        notify(ctx, title, text)
    }

    private fun notify(ctx: Context, title: String, text: String) {
        val nm = ctx.getSystemService(NotificationManager::class.java) ?: return
        if (!nm.areNotificationsEnabled()) return
        if (nm.getNotificationChannel(CH) == null)
            nm.createNotificationChannel(NotificationChannel(CH, "Жоспар еске салғышы", NotificationManager.IMPORTANCE_DEFAULT))
        val open = PendingIntent.getActivity(
            ctx, 9002,
            Intent(Intent.ACTION_VIEW, Uri.parse("https://groowin.github.io/Groowin-hub/#plan"), ctx, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val n = Notification.Builder(ctx, CH)
            .setSmallIcon(R.drawable.ic_stat)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(Notification.BigTextStyle().bigText(text))
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
        nm.notify(9003, n)
    }
}

/** 08:00 дабылы және телефон қайта қосылғанда */
class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, i: Intent) {
        try {
            if (i.action != Intent.ACTION_BOOT_COMPLETED) Reminders.fire(ctx)
        } catch (e: Exception) {}
        try { Reminders.schedule(ctx) } catch (e: Exception) {}
    }
}
