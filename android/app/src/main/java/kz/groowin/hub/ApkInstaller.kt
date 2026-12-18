package kz.groowin.hub

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import android.webkit.WebView
import androidx.core.content.FileProvider
import java.io.File

/**
 * Қосымша ішінде жаңарту: APK қосымшаның кэшіне жүктеледі («Файлдар»-ға түспейді),
 * сосын жүйенің орнату терезесі ашылады. Орнатылған соң файл өшіріледі.
 * Тек Groowin реполарынан жүктейді.
 */
object ApkInstaller {
    @Volatile private var busy = false
    private var pending: File? = null
    private fun dir(a: Activity) = File(a.cacheDir, "upd")

    /** Ескі жүктелген файлдарды тазалау (қосымша ашылғанда) */
    fun cleanup(a: Activity) {
        if (busy || pending != null) return
        try { dir(a).deleteRecursively() } catch (e: Exception) {}
    }

    private fun js(a: Activity, web: WebView, id: String, state: String, pct: Int) {
        val safe = id.replace(Regex("[^A-Za-z0-9_.-]"), "")
        a.runOnUiThread { web.evaluateJavascript("window.__upd&&window.__upd('$safe','$state',$pct)", null) }
    }

    fun start(a: Activity, web: WebView, id: String, url: String) {
        if (busy) return
        if (!url.startsWith("https://github.com/Groowin/")) { js(a, web, id, "err", 0); return }
        val f = File(dir(a), id.replace(Regex("[^A-Za-z0-9_-]"), "") + ".apk")
        busy = true
        Thread {
            try {
                dir(a).mkdirs(); f.delete()
                js(a, web, id, "dl", 0)
                var u = url
                var c: java.net.HttpURLConnection
                var hops = 0
                while (true) {
                    c = java.net.URL(u).openConnection() as java.net.HttpURLConnection
                    c.connectTimeout = 20000; c.readTimeout = 30000
                    c.setRequestProperty("User-Agent", "Groowin-Android")
                    c.instanceFollowRedirects = false
                    val code = c.responseCode
                    if (code in 300..399 && hops++ < 5) {
                        u = java.net.URL(java.net.URL(u), c.getHeaderField("Location")).toString()
                        c.disconnect(); continue
                    }
                    if (code !in 200..299) throw RuntimeException("http $code")
                    break
                }
                val total = c.contentLengthLong
                var done = 0L; var last = -1
                c.inputStream.use { ins -> f.outputStream().use { out ->
                    val buf = ByteArray(64 * 1024)
                    while (true) {
                        val r = ins.read(buf); if (r < 0) break
                        out.write(buf, 0, r); done += r
                        if (total > 0) { val p = (done * 100 / total).toInt(); if (p != last) { last = p; js(a, web, id, "dl", p) } }
                    }
                } }
                if (f.length() < 100_000) throw RuntimeException("small")
                js(a, web, id, "ready", 100)
                a.runOnUiThread { pending = f; install(a) }
            } catch (e: Exception) {
                try { f.delete() } catch (x: Exception) {}
                js(a, web, id, "err", 0)
            } finally { busy = false }
        }.start()
    }

    /** Рұқсат берілген соң (onResume) орнатуды жалғастыру */
    fun resume(a: Activity) { if (pending != null && a.packageManager.canRequestPackageInstalls()) install(a) }

    private fun install(a: Activity) {
        val f = pending ?: return
        try {
            if (!a.packageManager.canRequestPackageInstalls()) {
                // Бір рет: «Белгісіз қосымшаларды орнату» рұқсаты
                a.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + a.packageName)))
                return
            }
            pending = null
            val uri = FileProvider.getUriForFile(a, a.packageName + ".fp", f)
            a.startActivity(
                Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            )
        } catch (e: Exception) {}
    }
}
