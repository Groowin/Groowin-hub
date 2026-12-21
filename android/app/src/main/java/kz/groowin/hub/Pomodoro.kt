package kz.groowin.hub

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Помодоро: виджеттегі картаны бассаң, 25 минут жұмыс басталады, сосын 5 минут үзіліс, қайта жұмыс...
 * Әр 4-ші жұмыстан кейін 15 минут үзіліс. Автоматты жүреді, фаза ауысқанда хабарлама шығады.
 * Қайта бассаң, тоқтайды. Күй "groowin" prefs-те: pomo_phase (idle/work/break), pomo_end, pomo_n.
 */
object Pomodoro {
    private const val PREFS = "groowin"
    private const val CH = "groowin_pomo"
    const val WORK = 25L
    const val SHORT = 5L
    const val LONG = 15L
    const val ACTION_TOGGLE = "kz.groowin.hub.POMO_TOGGLE"

    fun phase(ctx: Context): String = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("pomo_phase", "idle") ?: "idle"
    fun end(ctx: Context): Long = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getLong("pomo_end", 0L)
    fun count(ctx: Context): Int = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getInt("pomo_n", 0)
    // Жүріп тұр: фаза бос емес. Дабыл кешіксе де күй дұрыс көрінеді (sync келесі фазаға ауыстырады)
    fun running(ctx: Context) = phase(ctx) != "idle"

    /** Фаза уақыты өтіп кетсе (дабыл кешікті не құрылғы ұйықтады), келесі фазаға ауыстырады */
    fun sync(ctx: Context) {
        if (phase(ctx) != "idle" && end(ctx) in 1..System.currentTimeMillis()) advance(ctx)
    }

    private fun pending(ctx: Context) = PendingIntent.getBroadcast(
        ctx, 9201, Intent(ctx, PomoReceiver::class.java),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    )

    private fun arm(ctx: Context, at: Long) {
        val am = ctx.getSystemService(AlarmManager::class.java) ?: return
        // Дәл уақытта шақыру (USE_EXACT_ALARM бар): помодоро минутына дейін дәл болсын
        val exact = android.os.Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()
        if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending(ctx))
        else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending(ctx))
    }

    private fun set(ctx: Context, phase: String, minutes: Long, n: Int) {
        val at = System.currentTimeMillis() + minutes * 60_000L
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString("pomo_phase", phase).putLong("pomo_end", at).putInt("pomo_n", n).apply()
        arm(ctx, at)
    }

    /** Карта басылды: жүріп тұрса тоқтатады, болмаса жұмысты бастайды */
    fun toggle(ctx: Context) {
        if (running(ctx)) {
            ctx.getSystemService(AlarmManager::class.java)?.cancel(pending(ctx))
            ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("pomo_phase", "idle").putLong("pomo_end", 0L).apply()
        } else {
            set(ctx, "work", WORK, 0)
        }
        HubWidget.refresh(ctx)
    }

    /** Фаза аяқталды: келесісіне автоматты өтеді */
    fun advance(ctx: Context) {
        val sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val cur = phase(ctx)
        if (cur == "idle") return
        val n = sp.getInt("pomo_n", 0)
        if (cur == "work") {
            val done = n + 1
            val long = done % 4 == 0
            set(ctx, "break", if (long) LONG else SHORT, done)
            notify(ctx, "Жұмыс бітті, $done-ші помодоро ✓", if (long) "Ұзақ үзіліс: 15 минут. Тұрып, су іш." else "Үзіліс: 5 минут. Көзіңді демалдыр.")
        } else {
            set(ctx, "work", WORK, n)
            notify(ctx, "Үзіліс бітті", "Келесі 25 минут: шоғырлан. Тоқтату үшін виджетті бас.")
        }
        HubWidget.refresh(ctx)
    }

    private fun notify(ctx: Context, title: String, text: String) {
        val nm = ctx.getSystemService(NotificationManager::class.java) ?: return
        if (!nm.areNotificationsEnabled()) return
        if (nm.getNotificationChannel(CH) == null)
            nm.createNotificationChannel(NotificationChannel(CH, "Помодоро", NotificationManager.IMPORTANCE_HIGH))
        val n = Notification.Builder(ctx, CH)
            .setSmallIcon(R.drawable.ic_stat)
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(PendingIntent.getActivity(ctx, 9204, Intent(ctx, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
            .setAutoCancel(true)
            .build()
        nm.notify(9202, n)
    }
}

class PomoReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, i: Intent) {
        if (i.action == Pomodoro.ACTION_TOGGLE) Pomodoro.toggle(ctx) else Pomodoro.advance(ctx)
    }
}
