package kz.groowin.hub

import android.app.ActivityManager
import android.app.NotificationManager
import android.app.job.JobInfo
import android.app.job.JobScheduler
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import org.json.JSONArray
import org.json.JSONObject
import java.util.TimeZone

/**
 * Қосымша оянған сәт: телефон қосылды, қосымша жаңарды, уақыт ауысты, виджет жаңарды, 30 минуттық тексеру, хаб ашылды.
 * Алдымен келмей қалған хабарламаны табамыз, содан кейін ғана келесі дабылдарды қоямыз
 * (керісінше болса, келмей қалғаны үнсіз ертеңге ауысып кетеді).
 */
object Wake {
    private const val JOB = 8004
    const val FRESH = 3 * 3600_000L
    private const val DAY = 86_400_000L

    /** quiet: дыбыс шығармай, тек қоңырауға саламыз (хаб ашық не сағат ауысты) */
    fun run(ctx: Context, quiet: Boolean, grace: Long = Due.GRACE) {
        val late = claim(ctx, grace)
        scheduleAll(ctx)
        deliver(ctx, late, quiet)
    }

    /** Хаб ашылғанда: белгілеу бірден, ал мәтінін жинау (желі керек болуы мүмкін) фонда */
    fun onOpen(ctx: Context) {
        val late = claim(ctx, 15_000L)
        scheduleAll(ctx)
        Thread { deliver(ctx, late, true); try { Morning.keep(ctx); Morning.more(ctx) } catch (e: Exception) {} }.start()
    }

    /** Google-дың белгісі: дабыл уақытында шықпаған болса, қазір шығарамыз. Телефон сағаты сәл артта болуы мүмкін,
     *  сондықтан 30 секунд ішіндегісін де аламыз. Процесс бірден тоқтауы мүмкін: келесі уақыттар осы жерде жіберіледі */
    fun pushed(ctx: Context) {
        val late = claim(ctx, -30_000L, "push")
        scheduleAll(ctx)
        val up = Thread { try { Push.upload(ctx) } catch (e: Exception) {} }.apply { start() }
        deliver(ctx, late, false)
        up.join(8000)
    }

    private fun claim(ctx: Context, grace: Long, state: String = "miss"): List<Pair<String, Long>> = try {
        Due.overdue(ctx, System.currentTimeMillis(), grace).filter { (k, at) -> Due.claim(ctx, k, at) }
            .onEach { (k, at) -> Due.log(ctx, k, at, if (state == "push" && (!Alarms.notifOk(ctx) || channelOff(ctx, k))) "block" else state) }
    } catch (e: Exception) { emptyList() }

    private fun deliver(ctx: Context, late: List<Pair<String, Long>>, quiet: Boolean) = late.forEach { (k, at) ->
        val age = System.currentTimeMillis() - at
        if (age < DAY) try { fire(ctx, k, at, quiet || age > FRESH) } catch (e: Exception) {}
    }

    private fun fire(ctx: Context, key: String, at: Long, quiet: Boolean) {
        when {
            key == Morning.KEY -> Morning.fire(ctx, at, quiet)
            key == Reminders.KEY -> Reminders.fire(ctx, at, quiet)
            key == Evening.KEY -> Evening.fire(ctx, at, quiet)
            key.startsWith("r:") -> Routines.fire(ctx, key.drop(2), true, false, at, quiet)
            key.startsWith("a:") -> Alarms.fire(ctx, key.drop(2), at, quiet)
        }
    }

    /** Қалыпты дабыл келді. Осы уақыт бұрын шығып қойса, false */
    fun arrived(ctx: Context, key: String, at: Long): Boolean {
        if (!Due.claim(ctx, key, at)) return false
        val t = if (at > 0) at else System.currentTimeMillis()
        Due.log(ctx, key, t, when {
            !Alarms.notifOk(ctx) || channelOff(ctx, key) -> "block"
            System.currentTimeMillis() - t > 10 * 60_000L -> "late"
            else -> "ok"
        })
        return true
    }

    private fun channelOff(ctx: Context, key: String): Boolean {
        val ch = when { key == Morning.KEY -> Morning.CH; key == Reminders.KEY -> Reminders.CH; key == Evening.KEY -> Evening.CH; key.startsWith("r:") -> Routines.CH; else -> Alarms.CH }
        return ctx.getSystemService(NotificationManager::class.java)?.getNotificationChannel(ch)?.importance == NotificationManager.IMPORTANCE_NONE
    }

    fun scheduleAll(ctx: Context) {
        listOf<(Context) -> Unit>(Reminders::schedule, Morning::schedule, Evening::schedule, Alarms::scheduleAll, Routines::scheduleAll)
            .forEach { try { it(ctx) } catch (e: Exception) {} }
    }

    /** Қосалқы тексеру: дабыл өшіп қалса, 30 минут сайынғы фондық жұмыс оны қайта қояды */
    fun backup(ctx: Context) {
        val js = ctx.getSystemService(JobScheduler::class.java) ?: return
        if (js.getPendingJob(JOB) != null) return
        js.schedule(JobInfo.Builder(JOB, ComponentName(ctx, UpdateJob::class.java)).setPeriodic(30 * 60_000L).setPersisted(true).build())
    }

    fun isBackup(id: Int) = id == JOB

    /* ---------- «Неге келмей жатыр?»: профильдегі тексеру ---------- */

    private fun xiaomi() = Regex("xiaomi|redmi|poco", RegexOption.IGNORE_CASE).containsMatchIn(Build.MANUFACTURER + " " + Build.BRAND)
    private fun powerFree(ctx: Context) = ctx.getSystemService(PowerManager::class.java)?.isIgnoringBatteryOptimizations(ctx.packageName) == true

    fun health(ctx: Context): String {
        val off = JSONArray()
        ctx.getSystemService(NotificationManager::class.java)?.notificationChannels
            ?.filter { it.importance == NotificationManager.IMPORTANCE_NONE }?.forEach { off.put(it.name.toString()) }
        val tz = TimeZone.getDefault()
        return JSONObject().put("notif", Alarms.notifOk(ctx)).put("off", off).put("exact", Alarms.exactOk(ctx)).put("power", powerFree(ctx))
            .put("limited", Build.VERSION.SDK_INT >= 28 && ctx.getSystemService(ActivityManager::class.java)?.isBackgroundRestricted == true)
            .put("xiaomi", xiaomi()).put("tz", tz.id).put("tzMin", tz.getOffset(System.currentTimeMillis()) / 60_000).put("log", Due.logs(ctx)).let { Push.health(ctx, it) }.toString()
    }

    /** Керек баптау бетін ашу. Табылмаса, қосымшаның өз баптауы */
    fun openSetting(ctx: Context, which: String) {
        val pkg = Uri.parse("package:" + ctx.packageName)
        val app = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg)
        val miuiPower = Intent().setComponent(ComponentName("com.miui.powerkeeper", "com.miui.powerkeeper.ui.HiddenAppsConfigActivity"))
            .putExtra("package_name", ctx.packageName).putExtra("package_label", "Groowin")
        val list = when (which) {
            "autostart" -> listOf(Intent().setComponent(ComponentName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity")))
            "battery" -> if (powerFree(ctx)) (if (xiaomi()) listOf(miuiPower) else emptyList()) else listOf(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkg))
            "exact" -> if (Build.VERSION.SDK_INT >= 31) listOf(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, pkg)) else emptyList()
            "notif" -> listOf(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName))
            else -> emptyList()
        }
        for (i in list + app) try { ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); return } catch (e: Exception) {}
    }
}

/** Телефон қосылды, қосымша жаңарды, уақыт не белдеу ауысты, дәл дабыл рұқсаты өзгерді */
class WakeReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, i: Intent) {
        // Сағат ауысқанда хабарлама атып кетпесін: келмей қалғаны тек қоңырауға түседі
        val quiet = i.action != Intent.ACTION_BOOT_COMPLETED && i.action != Intent.ACTION_MY_PACKAGE_REPLACED
        val pr = goAsync()
        Thread { try { Wake.run(ctx, quiet) } catch (e: Exception) {}; try { Wake.backup(ctx) } catch (e: Exception) {}; pr?.finish() }.start()
    }
}
