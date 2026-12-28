package kz.groowin.hub

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject

/**
 * Groowin қосымшаларының жаңа нұсқасын тексереді: хабтың өзі және телефонда орнатылған
 * жобалар (мысалы, Үнем). Тізімді хаб беті береді (projects.js → android.release).
 * Күніне 2 рет фонда және қосымша ашылғанда тексереді.
 * Жаңа нұсқа болса, хабарлама шығарады; басқанда Groowin ашылып, жаңарту жолағы көрінеді.
 */
class UpdateJob : JobService() {
    override fun onStartJob(p: JobParameters): Boolean {
        Thread {
            try { Wake.run(applicationContext, false) } catch (e: Exception) {}
            try { Push.upload(applicationContext) } catch (e: Exception) {}
            try { Morning.keep(applicationContext); Morning.more(applicationContext) } catch (e: Exception) {}
            if (!Wake.isBackup(p.jobId)) try { Updates.check(applicationContext) } catch (e: Exception) {}
            jobFinished(p, false)
        }.start()
        return true
    }

    override fun onStopJob(p: JobParameters): Boolean = false
}

object Updates {
    private const val PREFS = "groowin"
    private const val CH = "groowin_update"
    private const val JOB = 8001

    /** Хаб беті береді: [{ id, title, package, release, apk }] */
    fun setWatch(ctx: Context, json: String) {
        try { JSONArray(json) } catch (e: Exception) { return }
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("watch", json).apply()
    }

    fun installed(ctx: Context, pkg: String): Long = try {
        val pi = ctx.packageManager.getPackageInfo(pkg, 0)
        if (Build.VERSION.SDK_INT >= 28) pi.longVersionCode else @Suppress("DEPRECATION") pi.versionCode.toLong()
    } catch (e: Exception) { -1L }

    fun schedule(ctx: Context) {
        val js = ctx.getSystemService(JobScheduler::class.java) ?: return
        if (js.getPendingJob(JOB) != null) return
        js.schedule(
            JobInfo.Builder(JOB, ComponentName(ctx, UpdateJob::class.java))
                .setPeriodic(12 * 3600_000L)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPersisted(false)
                .build()
        )
    }

    /** Қосымша ашылғанда: соңғы тексеруден кемінде 1 сағат өтсе */
    fun checkSoon(ctx: Context) {
        val sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val now = System.currentTimeMillis()
        if (now - sp.getLong("chk", 0L) < 3600_000L) return
        sp.edit().putLong("chk", now).apply()
        Thread { try { check(ctx.applicationContext) } catch (e: Exception) {} }.start()
    }

    private fun latestBuild(repo: String): Long {
        val c = java.net.URL("https://api.github.com/repos/$repo/releases/tags/latest").openConnection() as java.net.HttpURLConnection
        c.connectTimeout = 15000
        c.readTimeout = 20000
        c.setRequestProperty("Accept", "application/vnd.github+json")
        c.setRequestProperty("User-Agent", "Groowin-Android")
        if (c.responseCode !in 200..299) return 0
        val j = JSONObject(c.inputStream.bufferedReader().use { it.readText() })
        return Regex("build\\s+(\\d+)").find(j.optString("body", ""))?.groupValues?.get(1)?.toLong() ?: 0
    }

    fun check(ctx: Context) {
        val sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val list = JSONArray(sp.getString("watch", null) ?: defaultWatch(ctx))
        val fresh = mutableListOf<String>()
        for (i in 0 until list.length()) {
            val o = list.getJSONObject(i)
            val pkg = o.optString("package")
            val repo = o.optString("release")
            if (pkg.isEmpty() || !repo.startsWith("Groowin/")) continue
            val have = installed(ctx, pkg)
            if (have <= 0) continue
            val remote = try { latestBuild(repo) } catch (e: Exception) { 0L }
            if (remote <= have) continue
            // Бір нұсқа туралы бір рет қана хабарлаймыз
            if (sp.getLong("told_$pkg", 0L) >= remote) continue
            sp.edit().putLong("told_$pkg", remote).apply()
            fresh.add(o.optString("title", pkg))
        }
        if (fresh.isNotEmpty()) notify(ctx, fresh)
    }

    private fun defaultWatch(ctx: Context) =
        """[{"id":"_hub","title":"Groowin","package":"${ctx.packageName}","release":"Groowin/Groowin-hub"}]"""

    private fun notify(ctx: Context, names: List<String>) {
        val now = System.currentTimeMillis()
        Inbox.put(ctx, Inbox.id("update", now), now, names.joinToString(", ") + ": жаңа нұсқа бар", "Хабтың жоғарысындағы «Жаңарту» батырмасын бас. Деректер сақталады.")
        val nm = ctx.getSystemService(NotificationManager::class.java) ?: return
        if (!nm.areNotificationsEnabled()) return
        if (nm.getNotificationChannel(CH) == null)
            nm.createNotificationChannel(NotificationChannel(CH, "Жаңартулар", NotificationManager.IMPORTANCE_DEFAULT))
        val open = PendingIntent.getActivity(
            ctx, 8002,
            Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val title = names.joinToString(", ") + ": жаңа нұсқа бар"
        val n = Notification.Builder(ctx, CH)
            .setSmallIcon(R.drawable.ic_stat)
            .setContentTitle(title)
            .setContentText("Groowin-ді ашып, «Жаңарту» батырмасын бас. Деректер сақталады.")
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
        nm.notify(8003, n)
    }
}
