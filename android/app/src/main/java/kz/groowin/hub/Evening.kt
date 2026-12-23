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
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

/**
 * Кешкі сұрау: әдепкі 21:00-де Маэстро бүгінгі істердің біткенін сұрайды. Іс болмаса, үндемейді.
 * Дерек: "plan" (plans.js → setReminders, бітпеген қадамдар) және "w_asks" (maestro.js, бүгінгі ескерткіштер).
 * Жауап батырмалары хабты #evening=done:id не #evening=later:id арқылы ашады, белгілейтін — бет.
 */
object Evening {
    private const val PREFS = "groowin"
    private const val CH = "groowin_evening"
    private const val URL = "https://groowin.github.io/Groowin-hub/#evening"
    const val KEY = "evening"
    const val ACTION = "kz.groowin.hub.EVENING"
    private const val LATE_DAYS = 3

    private fun sp(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    fun on(ctx: Context) = sp(ctx).getBoolean("evening_on", true)
    fun time(ctx: Context) = "%02d:%02d".format(Locale.US, sp(ctx).getInt("evening_h", 21), sp(ctx).getInt("evening_m", 0))

    fun set(ctx: Context, on: Boolean, h: Int, m: Int) {
        sp(ctx).edit().putBoolean("evening_on", on).putInt("evening_h", h.coerceIn(0, 23)).putInt("evening_m", m.coerceIn(0, 59)).apply()
        Due.drop(ctx, KEY)
        schedule(ctx)
    }

    private fun pending(ctx: Context, at: Long = 0) = PendingIntent.getBroadcast(
        ctx, 9201, Intent(ACTION).setClass(ctx, EveningReceiver::class.java).putExtra("at", at),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    )

    fun schedule(ctx: Context) {
        val am = ctx.getSystemService(AlarmManager::class.java) ?: return
        if (!on(ctx)) { am.cancel(pending(ctx)); Due.drop(ctx, KEY); return }
        val (h, m) = time(ctx).split(":").map { it.toInt() }
        val c = Calendar.getInstance().apply {
            set(Calendar.HOUR_OF_DAY, h); set(Calendar.MINUTE, m); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
            if (timeInMillis <= System.currentTimeMillis()) add(Calendar.DAY_OF_YEAR, 1)
        }
        Due.set(ctx, KEY, c.timeInMillis, pending(ctx, c.timeInMillis))
    }

    data class Item(val id: String, val title: String)

    /** Бүгінгі бітпеген қадамдар, өткен ескерткіштер, сосын соңғы 3 күнде кешіккендер (maestro.js-тегі тәртіппен бірдей) */
    fun items(ctx: Context, now: Long): List<Item> {
        val day = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        val today = day.format(now)
        val from = day.format(Calendar.getInstance().apply { timeInMillis = now; add(Calendar.DAY_OF_YEAR, -LATE_DAYS) }.timeInMillis)
        val minute = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).format(now)
        fun list(a: JSONArray?) = (0 until (a?.length() ?: 0)).mapNotNull { a?.optJSONObject(it) }
        val plan = list(try { JSONArray(sp(ctx).getString("plan", "[]")) } catch (e: Exception) { null })
        val asks = list(try { JSONObject(sp(ctx).getString("w_asks", "{}")!!).optJSONArray("l") } catch (e: Exception) { null })
        fun step(o: JSONObject) = Item(o.optString("id"), o.optString("task"))
        return (plan.filter { it.optString("due") == today }.map(::step) +
            asks.filter { it.optString("at").take(10) == today && it.optString("at") <= minute }.map { Item(it.optString("id"), it.optString("title")) } +
            plan.filter { it.optString("due") < today && it.optString("due") >= from }.map(::step))
            .filter { it.title.isNotEmpty() }.take(8)
    }

    fun fire(ctx: Context, at: Long = System.currentTimeMillis(), quiet: Boolean = false) {
        if (!on(ctx)) return
        val l = items(ctx, at)
        if (l.isEmpty()) return
        val one = l.size == 1
        val title = if (one) "Күнің қалай өтті?" else "Бүгінгі ${l.size} ісің қалай болды?"
        val text = if (one) "«${l[0].title}» бітті ме?" else l.joinToString("\n") { "• " + it.title }
        Inbox.put(ctx, Inbox.id(KEY, at), at, title, text, "#evening")
        val nm = ctx.getSystemService(NotificationManager::class.java) ?: return
        if (quiet || !nm.areNotificationsEnabled()) return
        if (nm.getNotificationChannel(CH) == null)
            nm.createNotificationChannel(NotificationChannel(CH, "Кешкі сұрау", NotificationManager.IMPORTANCE_HIGH))
        val b = Notification.Builder(ctx, CH)
            .setSmallIcon(R.drawable.ic_stat)
            .setContentTitle(title)
            .setContentText(if (one) text else l.joinToString(", ") { it.title })
            .setStyle(Notification.BigTextStyle().bigText(text))
            .setCategory(Notification.CATEGORY_REMINDER)
            .setContentIntent(open(ctx, 9202, ""))
            .setAutoCancel(true)
        val ids = l.map { it.id }.filter { Regex("^[A-Za-z0-9_-]{1,40}$").matches(it) }
        if (ids.size == l.size) {
            b.addAction(Notification.Action.Builder(null, if (one) "Иә, бітті" else "Бәрі бітті", open(ctx, 9203, "=done:" + ids.joinToString(","))).build())
            if (one) b.addAction(Notification.Action.Builder(null, "Ертеңге", open(ctx, 9204, "=later:" + ids[0])).build())
        }
        nm.notify(ID, b.build())
    }

    const val ID = 9205

    private fun open(ctx: Context, code: Int, tail: String) = PendingIntent.getActivity(
        ctx, code, Intent(Intent.ACTION_VIEW, Uri.parse(URL + tail), ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    )
}

/** Кешкі дабыл. Телефон қосылғанда не уақыт ауысқанда қайта қоятын — WakeReceiver */
class EveningReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, i: Intent) {
        val at = i.getLongExtra("at", 0)
        try { if (i.action == Evening.ACTION && Wake.arrived(ctx, Evening.KEY, at)) Evening.fire(ctx, if (at > 0) at else System.currentTimeMillis()) } catch (e: Exception) {}
        try { Evening.schedule(ctx) } catch (e: Exception) {}
    }
}
