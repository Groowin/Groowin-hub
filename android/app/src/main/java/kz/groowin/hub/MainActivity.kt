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
        /**
         * Иконканы басып ұстағанда шығатын тез жолдар.
         * Хаб береді: [{ id, label, url }], ең көбі 4.
         */
        @JavascriptInterface fun setShortcuts(json: String) {
            try {
                val arr = org.json.JSONArray(json)
                val sm = getSystemService(android.content.pm.ShortcutManager::class.java) ?: return
                val list = mutableListOf<android.content.pm.ShortcutInfo>()
                for (i in 0 until minOf(arr.length(), sm.maxShortcutCountPerActivity, 4)) {
                    val o = arr.getJSONObject(i)
                    val uri = Uri.parse(o.getString("url"))
                    if (uri.host != host) continue
                    val label = o.getString("label").take(25)
                    if (label.isBlank()) continue
                    val intent = Intent(Intent.ACTION_VIEW, uri, this@MainActivity, MainActivity::class.java)
                    list.add(
                        android.content.pm.ShortcutInfo.Builder(this@MainActivity, o.getString("id"))
                            .setShortLabel(label)
                            .setLongLabel(label)
                            .setIcon(android.graphics.drawable.Icon.createWithResource(this@MainActivity, R.mipmap.ic_launcher))
                            .setIntent(intent)
                            .setRank(i)
                            .build()
                    )
                }
                sm.dynamicShortcuts = list
            } catch (e: Exception) {}
        }

        /** Қосымша нұсқасы (versionCode). Орнатылмаса -1. Жаңарту бар-жоғын тексеру үшін */
        @JavascriptInterface fun versionCode(pkg: String): Long = try {
            val info = packageManager.getPackageInfo(pkg, 0)
            if (android.os.Build.VERSION.SDK_INT >= 28) info.longVersionCode else @Suppress("DEPRECATION") info.versionCode.toLong()
        } catch (e: Exception) { -1L }

        /** APK жүктеу: тек Groowin реполарынан */
        @JavascriptInterface fun openExternal(url: String) {
            // GitHub релиздері және Маэстро жасаған Google құжаты/оқиғасы
            val ok = url.startsWith("https://github.com/Groowin/") || Regex("^https://(docs|drive|calendar|www)\\.google\\.com/").containsMatchIn(url) ||
                Regex("^https://([a-z0-9-]+\\.)*(2gis\\.(kz|ru|com)|instagram\\.com|threads\\.(net|com)|youtube\\.com|youtu\\.be|tiktok\\.com|t\\.me|reddit\\.com|wikipedia\\.org)/").containsMatchIn(url)
            if (ok) runOnUiThread { openOutside(Uri.parse(url)) }
        }

        /** Маэстро ұсынған оқиғаны телефон күнтізбесіне тікелей жазу (рұқсатты Android сұрайды) */
        @JavascriptInterface fun addEvent(json: String) { runOnUiThread { CalendarAdd.request(this@MainActivity, web, json) } }
        @JavascriptInterface fun pickFile() { runOnUiThread { FilePick.pick(this@MainActivity) } }
        @JavascriptInterface fun insertEvent(json: String) { runOnUiThread { CalendarAdd.insertIntent(this@MainActivity, json) } }
        @JavascriptInterface fun openEvent(eid: Long, start: Long) { runOnUiThread { CalendarAdd.open(this@MainActivity, eid, start) } }
        /** Маэстро телефон күнтізбесін оқиды (рұқсат бұрын берілсе ғана) */
        @JavascriptInterface fun calEvents(fromDays: Int, toDays: Int): String = CalendarAdd.events(this@MainActivity, fromDays, toDays)
        @JavascriptInterface fun askCalendar() { runOnUiThread { CalendarAdd.askOnly(this@MainActivity, web) } }
        @JavascriptInterface fun appSettings() { runOnUiThread { try { startActivity(Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName"))) } catch (_: Exception) {} } }
        @JavascriptInterface fun calPerm(): Boolean = CalendarAdd.has(this@MainActivity)
        /** Gmail: хат жобасын ашу (Gmail болмаса — кез келген пошта қосымшасы) */
        @JavascriptInterface fun email(json: String) {
            runOnUiThread {
                try {
                    val o = org.json.JSONObject(json)
                    val to = o.optString("to").split(Regex("[,; ]+")).filter { it.contains("@") }.toTypedArray()
                    val i = Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:"))
                        .putExtra(Intent.EXTRA_EMAIL, to)
                        .putExtra(Intent.EXTRA_SUBJECT, o.optString("subject").take(300))
                        .putExtra(Intent.EXTRA_TEXT, o.optString("body").take(20000))
                    val gm = Intent(i).setPackage("com.google.android.gm")
                    if (gm.resolveActivity(packageManager) != null) startActivity(gm)
                    else startActivity(Intent.createChooser(i, "Хат жіберу"))
                } catch (_: Exception) {}
            }
        }
        @JavascriptInterface fun calDebug(): String = try { CalendarAdd.debug(this@MainActivity) } catch (e: Exception) { "{\"error\":${org.json.JSONObject.quote(e.message ?: "?")}}" }
        /** Телефонның синхрон баптауын ашу (Google аккаунты → синхрон) */
        @JavascriptInterface fun openSyncSettings() { runOnUiThread { try { startActivity(Intent(android.provider.Settings.ACTION_SYNC_SETTINGS)) } catch (_: Exception) {} } }

        /** Маэстро ескерткіші: нақты уақытта хабарландыру */
        @JavascriptInterface fun setAlarm(json: String): String = Alarms.set(this@MainActivity, json)
        @JavascriptInterface fun cancelAlarm(id: String) { Alarms.cancel(this@MainActivity, id) }
        @JavascriptInterface fun alarms(): String = Alarms.list(this@MainActivity)
        /** Хабарландыруға рұқсат: сұрау, болмаса баптауды ашу */
        @JavascriptInterface fun askNotify() {
            runOnUiThread {
                val sp = getSharedPreferences("groowin", MODE_PRIVATE)
                // Бірінші рет — Android терезесі; одан кейін (бас тартқан болса) — баптау беті
                if (android.os.Build.VERSION.SDK_INT >= 33 && !sp.getBoolean("notif_asked", false) &&
                    checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                    sp.edit().putBoolean("notif_asked", true).apply()
                    requestPermissions(arrayOf("android.permission.POST_NOTIFICATIONS"), 7)
                }
                else try {
                    startActivity(Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, packageName))
                } catch (_: Exception) {}
            }
        }

        /** Маэстро дайындаған хабарлама: телефон қосымша таңдатады (WhatsApp, Telegram, SMS), жіберетін адамның өзі */
        @JavascriptInterface fun shareText(text: String) {
            val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text.take(20000))
            runOnUiThread { try { startActivity(Intent.createChooser(send, "Хабарламаны жіберу")) } catch (_: Exception) {} }
        }

        /** Маэстро жасаған құжатты .doc файл етіп бөлісу (Word, Google Docs, Telegram т.б.) */
        @JavascriptInterface fun shareDoc(name: String, html: String) {
            try {
                val dir = java.io.File(cacheDir, "docs").apply { mkdirs() }
                val safe = name.replace(Regex("[\\\\/:*?\"<>|]+"), " ").trim().take(80).ifEmpty { "Маэстро" }
                val f = java.io.File(dir, "$safe.doc")
                f.writeText("\uFEFF" + html.take(400_000))
                val uri = androidx.core.content.FileProvider.getUriForFile(this@MainActivity, packageName + ".fp", f)
                val send = Intent(Intent.ACTION_SEND).setType("application/msword")
                    .putExtra(Intent.EXTRA_STREAM, uri).putExtra(Intent.EXTRA_TITLE, safe)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                runOnUiThread { startActivity(Intent.createChooser(send, safe)) }
            } catch (_: Exception) {}
        }

        /** Код терезесіндегі бағдарламаны «Жүктеулер» папкасына сақтау: "ok". Android 8-9-да рұқсат сұрамай, бөлісу терезесін ашады: "share" */
        @JavascriptInterface fun saveFile(name: String, mime: String, text: String): String = try {
            val safe = name.replace(Regex("[\\\\/:*?\"<>|\\p{Cntrl}]+"), " ").trim().trimStart('.').takeLast(90).ifEmpty { "groowin.html" }
            if (android.os.Build.VERSION.SDK_INT >= 29) {
                val v = android.content.ContentValues().apply {
                    put(android.provider.MediaStore.Downloads.DISPLAY_NAME, safe)
                    put(android.provider.MediaStore.Downloads.MIME_TYPE, mime)
                    put(android.provider.MediaStore.Downloads.IS_PENDING, 1)
                }
                val uri = contentResolver.insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, v)!!
                try {
                    contentResolver.openOutputStream(uri)!!.use { it.write(text.toByteArray()) }
                    contentResolver.update(uri, android.content.ContentValues().apply { put(android.provider.MediaStore.Downloads.IS_PENDING, 0) }, null, null)
                } catch (e: Exception) { contentResolver.delete(uri, null, null); throw e }
                "ok"
            } else {
                val f = java.io.File(java.io.File(cacheDir, "docs").apply { mkdirs() }, safe)
                f.writeText(text)
                val uri = androidx.core.content.FileProvider.getUriForFile(this@MainActivity, packageName + ".fp", f)
                val send = Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                runOnUiThread { try { startActivity(Intent.createChooser(send, safe)) } catch (_: Exception) {} }
                "share"
            }
        } catch (_: Exception) { "" }

        /** Жаңартуды қосымша ішінде жүктеп орнату. Барысы: window.__upd(id, 'dl'|'ready'|'err', %) */
        @JavascriptInterface fun installUpdate(id: String, url: String) {
            ApkInstaller.start(this@MainActivity, web, id, url)
        }

        /** Фонда тексерілетін қосымшалар тізімі */
        @JavascriptInterface fun setWatch(json: String) {
            Updates.setWatch(this@MainActivity, json)
            Updates.checkSoon(this@MainActivity)
        }

        /** Үй экранына виджет қосу: Android өзі «Қосу» сұрайды (Android 8+, лаунчер қолдаса) */
        @JavascriptInterface fun canPinWidget(): Boolean = try {
            android.appwidget.AppWidgetManager.getInstance(this@MainActivity).isRequestPinAppWidgetSupported
        } catch (e: Exception) { false }
        @JavascriptInterface fun hasWidget(): Boolean = try {
            android.appwidget.AppWidgetManager.getInstance(this@MainActivity)
                .getAppWidgetIds(android.content.ComponentName(this@MainActivity, HubWidget::class.java)).isNotEmpty()
        } catch (e: Exception) { false }
        @JavascriptInterface fun pinWidget() {
            runOnUiThread {
                try {
                    android.appwidget.AppWidgetManager.getInstance(this@MainActivity)
                        .requestPinAppWidget(android.content.ComponentName(this@MainActivity, HubWidget::class.java), null, null)
                } catch (e: Exception) {}
            }
        }

        /** Виджет деректері: key = "en" (English прогресі). Кішкентай JSON ғана */
        @JavascriptInterface fun setWidget(key: String, json: String) {
            if (!Regex("^[a-z]{1,10}$").matches(key) || json.length > 4000) return
            try { org.json.JSONObject(json) } catch (e: Exception) { return }
            getSharedPreferences("groowin", MODE_PRIVATE).edit().putString("w_$key", json).apply()
            HubWidget.refresh(this@MainActivity)
        }

        /** Таңғы шолу (06:10): қосулы ма / қосу-өшіру */
        @JavascriptInterface fun morningOn(): Boolean = Morning.on(this@MainActivity)
        @JavascriptInterface fun setMorning(v: Boolean) { Morning.setOn(this@MainActivity, v) }
        @JavascriptInterface fun watchJob(id: String, dev: String, q: String) { Jobs.watch(this@MainActivity, id, dev, q) }
        @JavascriptInterface fun jobDone(id: String, q: String) { Jobs.done(this@MainActivity, id, q) }
        @JavascriptInterface fun unwatchJob(id: String) { Jobs.unwatch(this@MainActivity, id) }
        @JavascriptInterface fun morningTime(): String = "%02d:%02d".format(Morning.hour(this@MainActivity), Morning.minute(this@MainActivity))
        @JavascriptInterface fun setMorningTime(h: Int, m: Int) { Morning.setTime(this@MainActivity, h, m) }

        /** Кешкі сұрау: «бүгінгі ісің бітті ме?» (Evening.kt) */
        @JavascriptInterface fun eveningOn(): Boolean = Evening.on(this@MainActivity)
        @JavascriptInterface fun eveningTime(): String = Evening.time(this@MainActivity)
        @JavascriptInterface fun setEvening(on: Boolean, h: Int, m: Int) { Evening.set(this@MainActivity, on, h, m) }

        /** «Күнделікті»: қайталанатын істер (routines.js) */
        @JavascriptInterface fun setRoutines(json: String): String = Routines.set(this@MainActivity, json)
        @JavascriptInterface fun routines(): String = Routines.raw(this@MainActivity)
        @JavascriptInterface fun routineStatus(): String = Routines.status(this@MainActivity)
        @JavascriptInterface fun routineNews(): String = Routines.lastNews(this@MainActivity)
        /** Вакансия күзетшісінің соңғы нәтижесі. Бет осы әдістің барынан «jobs» түрін біледі */
        @JavascriptInterface fun routineJobs(): String = Vacancies.raw(this@MainActivity)
        /** «Сынап көру»: хабарландыруды қазір шығару */
        @JavascriptInterface fun routineTest(id: String) { Thread { try { Routines.fire(this@MainActivity, id, false) } catch (_: Exception) {} }.start() }
        /** Жолды 2GIS-те сызып ашу. mode: bus | car | walk */
        @JavascriptInterface fun openRoute(lat: Double, lon: Double, mode: String) {
            runOnUiThread { try { startActivity(Routines.routeIntent(this@MainActivity, lat, lon, mode)) } catch (_: Exception) {} }
        }
        /** Қоңырау: Groowin жіберген хабарламалар (live.js) */
        @JavascriptInterface fun inbox(): String = Inbox.raw(this@MainActivity)
        @JavascriptInterface fun inboxSeen() { Inbox.seen(this@MainActivity) }
        @JavascriptInterface fun inboxClear() { Inbox.clear(this@MainActivity) }
        /** Хабарлама неге келмей жатыр: рұқсаттар, белдеу, соңғы дабылдар күнделігі */
        @JavascriptInterface fun notifHealth(): String = Wake.health(this@MainActivity)
        @JavascriptInterface fun notifFix(which: String) { runOnUiThread { Wake.openSetting(this@MainActivity, which) } }
        /** Google арқылы ояту: хаб құрылғыны бір рет тіркейді (sync.js) */
        @JavascriptInterface fun pushReady(): Boolean = Push.ready(this@MainActivity)
        @JavascriptInterface fun setPush(key: String) { Push.setKey(this@MainActivity, key) }
        /** Мекенжай → координата. Жауабы: window.__geo(id, [{name, lat, lon}]) */
        @JavascriptInterface fun geocode(id: String, q: String, city: String, lat: Double, lon: Double) {
            Thread {
                val r = try { Places.find(this@MainActivity, q.take(200), city.take(80), lat, lon).toString() } catch (_: Exception) { "[]" }
                runOnUiThread { web.evaluateJavascript("window.__geo && window.__geo(${org.json.JSONObject.quote(id)}, $r)", null) }
            }.start()
        }

        /** Еске салғыш: орындалмаған, мерзімі бар қадамдар (plans.js) */
        @JavascriptInterface fun setReminders(json: String) {
            Reminders.set(this@MainActivity, json)
        }

        /** Google арқылы кіру: WebView ішінде Google рұқсат бермейді, сондықтан браузерде */
        @JavascriptInterface fun openAuth(url: String) {
            val u = Uri.parse(url)
            if (u.scheme == "https" && (u.host ?: "").endsWith(".supabase.co")) runOnUiThread { openOutside(u) }
        }

        @JavascriptInterface fun openApp(pkg: String, apk: String, title: String, url: String) {
            runOnUiThread {
                if (launchApp(pkg)) return@runOnUiThread
                val dlg = android.app.AlertDialog.Builder(this@MainActivity)
                    .setTitle(title)
                    .setMessage("$title қосымшасы телефонда әлі жоқ. «Орнату» бассаң, Groowin оны жүктеп, орнату терезесін ашады. Әзірге сайтта да қолдануға болады.")
                    .setNegativeButton("Сайтта ашу") { _, _ -> if (Uri.parse(url).host == host) web.loadUrl(url) }
                    .setNeutralButton("Кейін", null)
                if (apk.startsWith("https://github.com/Groowin/")) {
                    // Groowin ішінде жүктеп, бірден орнату терезесін ашамыз
                    dlg.setPositiveButton("Орнату") { _, _ -> ApkInstaller.start(this@MainActivity, web, pkg, apk) }
                }
                dlg.show()
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onRequestPermissionsResult(code: Int, perms: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(code, perms, results)
        val ok = results.isNotEmpty() && results.all { it == android.content.pm.PackageManager.PERMISSION_GRANTED }
        if (code == CalendarAdd.REQ) CalendarAdd.onPermission(this, web, ok)
        if (code == 7 && ::web.isInitialized) web.evaluateJavascript("window.__perm && window.__perm('notif', $ok)", null)
    }

    @Deprecated("Activity API")
    override fun onActivityResult(code: Int, res: Int, data: Intent?) {
        super.onActivityResult(code, res, data)
        if (code == FilePick.REQ && ::web.isInitialized) FilePick.onResult(this, web, res == RESULT_OK, data)
    }

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        // Виджеттегі «Помодоро» картасы: қосымшаны ашпай, таймерді қосып/тоқтатып, бірден жабамыз
        if (intent?.data?.fragment == "pomo") {
            Pomodoro.toggle(this); finish(); overridePendingTransition(0, 0); return
        }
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
        // alert/confirm терезелері жұмыс істеуі үшін (онсыз WebView оларды үнсіз өткізіп жібереді)
        web.webChromeClient = android.webkit.WebChromeClient()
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
        if (state != null) web.restoreState(state) else web.loadUrl(startUrl(intent))

        try {
            ApkInstaller.cleanup(this)
            Updates.schedule(this)
            Wake.backup(this)
            Jobs.schedule(this)
            Push.start(applicationContext)
            Updates.checkSoon(this)
            if (android.os.Build.VERSION.SDK_INT >= 33 &&
                checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED)
                requestPermissions(arrayOf("android.permission.POST_NOTIFICATIONS"), 7)
        } catch (e: Exception) {}
    }

    override fun onResume() {
        super.onResume()
        ApkInstaller.resume(this)
        try { Wake.onOpen(applicationContext) } catch (e: Exception) {}
    }

    /** Тез жол не сілтеме арқылы ашылса, сол бетті ашамыз */
    private fun startUrl(i: Intent?): String {
        val uri = i?.data ?: return home
        // groowin://auth#access_token=… — Google-дан қайттық: сессияны хабқа береміз
        if (uri.scheme == "groowin" && uri.host == "auth") {
            val frag = uri.encodedFragment ?: return home
            return "$home#$frag"
        }
        return if (uri.scheme == "https" && uri.host == host) uri.toString() else home
    }

    override fun onNewIntent(i: Intent) {
        super.onNewIntent(i)
        setIntent(i)
        if (i.data?.fragment == "pomo") { Pomodoro.toggle(this); moveTaskToBack(true); return }
        if (i.data != null && ::web.isInitialized) web.loadUrl(startUrl(i))
    }

    private fun launchApp(pkg: String): Boolean {
        val intent = packageManager.getLaunchIntentForPackage(pkg) ?: return false
        startActivity(intent)
        return true
    }

    /** Сілтемені мүмкін болса өз қосымшасында ашамыз (2GIS, Instagram, Threads, YouTube...), болмаса браузерде */
    private fun openOutside(uri: Uri): Boolean {
        val h = (uri.host ?: "").lowercase()
        val pkgs = when {
            h.contains("2gis") -> listOf("ru.dublgis.dgismobile")
            h.endsWith("threads.net") || h.endsWith("threads.com") -> listOf("com.instagram.barcelona")
            h.endsWith("instagram.com") -> listOf("com.instagram.android")
            h.endsWith("youtube.com") || h == "youtu.be" -> listOf("com.google.android.youtube")
            h.endsWith("tiktok.com") -> listOf("com.zhiliaoapp.musically", "com.ss.android.ugc.trill")
            h.endsWith("t.me") || h.endsWith("telegram.me") -> listOf("org.telegram.messenger")
            h.endsWith("reddit.com") -> listOf("com.reddit.frontpage")
            h.endsWith("kaspi.kz") -> listOf("kz.kaspi.mobile")
            h.endsWith("wikipedia.org") -> listOf("org.wikipedia")
            else -> emptyList()
        }
        for (pk in pkgs) {
            try { startActivity(Intent(Intent.ACTION_VIEW, uri).setPackage(pk)); return true } catch (e: ActivityNotFoundException) {}
        }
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
        if (::web.isInitialized) web.saveState(out)
    }
}
