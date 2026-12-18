package kz.groowin.hub

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient

/**
 * Groowin хабының Android қабығы.
 * Хабты және groowin.github.io ішіндегі жобаларды бір терезеде ашады.
 * «Үнем» телефонда бөлек қосымша болып орнатылса, соны іске қосады.
 * Басқа сайттар браузерде ашылады.
 */
class MainActivity : Activity() {
    private lateinit var web: WebView
    private val home = "https://groowin.github.io/Groowin-hub/"
    private val host = "groowin.github.io"

    /** Хаб таңдалған тақырыпты жібереді: жоғарғы және төменгі жолақ түсі соған ауысады */
    inner class Bridge {
        @JavascriptInterface fun setBars(bg: String, darkIcons: Boolean) {
            runOnUiThread {
                try {
                    val c = android.graphics.Color.parseColor(bg)
                    window.statusBarColor = c
                    window.navigationBarColor = c
                    var f = window.decorView.systemUiVisibility
                    val light = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
                    f = if (darkIcons) f or light else f and light.inv()
                    window.decorView.systemUiVisibility = f
                    web.setBackgroundColor(c)
                } catch (e: Exception) {}
            }
        }

        /**
         * Жобаның өз Android қосымшасы (projects.js → android).
         * Орнатылса — ашады. Болмаса — жүктеуді не сайтта ашуды ұсынады.
         */
        @JavascriptInterface fun openApp(pkg: String, apk: String, title: String, url: String) {
            runOnUiThread {
                if (launchApp(pkg)) return@runOnUiThread
                val dlg = android.app.AlertDialog.Builder(this@MainActivity)
                    .setTitle(title)
                    .setMessage("$title қосымшасы телефонда әлі жоқ. Жүктеп алып орнатсаң, ол бөлек ашылады. Әзірге сайтта да қолдануға болады.")
                    .setNegativeButton("Сайтта ашу") { _, _ -> if (Uri.parse(url).host == host) web.loadUrl(url) }
                    .setNeutralButton("Кейін", null)
                if (apk.startsWith("https://github.com/Groowin/")) {
                    dlg.setPositiveButton("Жүктеу") { _, _ -> openOutside(Uri.parse(apk)) }
                }
                dlg.show()
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        web = WebView(this)
        setContentView(web)
        with(web.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            // Хаб беті қосымша ішінде ашылғанын білуі үшін
            userAgentString = "$userAgentString GroowinApp/1"
        }
        web.addJavascriptInterface(Bridge(), "GroowinApp")
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, req: WebResourceRequest): Boolean {
                val uri = req.url
                return if (uri.host != host) openOutside(uri) else false
            }

            override fun onReceivedError(view: WebView, req: WebResourceRequest, err: WebResourceError) {
                if (req.isForMainFrame) {
                    view.loadDataWithBaseURL(home, offlinePage(), "text/html", "utf-8", null)
                }
            }
        }
        if (state != null) web.restoreState(state) else web.loadUrl(home)
    }

    private fun launchApp(pkg: String): Boolean {
        val intent = packageManager.getLaunchIntentForPackage(pkg) ?: return false
        startActivity(intent)
        return true
    }

    private fun openOutside(uri: Uri): Boolean {
        try { startActivity(Intent(Intent.ACTION_VIEW, uri)) } catch (e: ActivityNotFoundException) {}
        return true
    }

    private fun offlinePage(): String = """
        <html><head><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:sans-serif;
               background:#F2EEE6;color:#1C1B19;text-align:center;padding:24px;box-sizing:border-box}
          @media (prefers-color-scheme:dark){body{background:#1C1B19;color:#F2EEE6}}
          a{display:inline-block;margin-top:16px;padding:12px 20px;border-radius:999px;
            background:currentColor;text-decoration:none}
          a span{color:#F2EEE6}
          @media (prefers-color-scheme:dark){a span{color:#1C1B19}}
        </style></head><body><div>
          <p style="font-size:20px;font-weight:600;margin:0">Желі жоқ</p>
          <p style="opacity:.7">Интернетті қосып, қайта көр.</p>
          <a href="$home"><span>Қайта ашу</span></a>
        </div></body></html>
    """.trimIndent()

    @Deprecated("Activity.onBackPressed")
    override fun onBackPressed() {
        if (web.canGoBack()) web.goBack() else super.onBackPressed()
    }

    override fun onSaveInstanceState(out: Bundle) {
        super.onSaveInstanceState(out)
        web.saveState(out)
    }
}
