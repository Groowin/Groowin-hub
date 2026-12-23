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
import org.xmlpull.v1.XmlPullParser
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.Calendar
import java.util.Locale

/**
 * «Күнделікті»: қолданушы өзі қойған, белгілі күндері қайталанатын істер (routines.js).
 * Түрлері: route (жолға шығу: басса 2GIS жолды сызады), news (жаңалық тақырыптары),
 * weather (ауа райы), jobs (жаңа вакансия: тек жаңасы шықса ғана хабарлайды), todo (кез келген іс). Тізімді бет береді, біз сақтап, әрқайсысының келесі
 * уақытына дәл дабыл қоямыз. Дабыл келгенде хабарландыру шығады да, келесісі қойылады.
 */
object Routines {
    private const val PREFS = "groowin"
    private const val KEY = "routines"
    private const val CH = "groowin_day"
    private const val HOME = "https://groowin.github.io/Groowin-hub/"
    private const val MAX = 30
    const val ACTION = "kz.groowin.hub.ROUTINE"
    const val SNOOZE = "kz.groowin.hub.ROUTINE_SNOOZE"
    private val KINDS = setOf("route", "news", "weather", "jobs", "todo")

    fun raw(ctx: Context): String = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "") ?: ""
    private fun read(ctx: Context): List<JSONObject> = try {
        val a = JSONArray(raw(ctx)); (0 until a.length()).mapNotNull { a.optJSONObject(it) }
    } catch (e: Exception) { emptyList() }

    fun status(ctx: Context): String = JSONObject().put("notif", Alarms.notifOk(ctx)).put("exact", Alarms.exactOk(ctx)).toString()

    fun set(ctx: Context, json: String): String {
        val a = try { JSONArray(json) } catch (e: Exception) { return status(ctx) }
        val keep = JSONArray()
        for (i in 0 until minOf(a.length(), MAX)) {
            val o = a.optJSONObject(i) ?: continue
            if (o.optString("id").isNotEmpty() && o.optString("kind") in KINDS && Regex("^\\d{1,2}:\\d{2}$").matches(o.optString("time"))) keep.put(o)
        }
        // Бет тізімді әр ашылғанда қайта береді: уақыты өзгермеген істің дабылына тимейміз
        fun plan(o: JSONObject) = listOf(o.optBoolean("on", true), o.optString("time"), o.optString("days"), o.optInt("before", 0))
        val left = (0 until keep.length()).map { keep.getJSONObject(it) }.associateBy { it.optString("id") }
        read(ctx).forEach { o ->
            val id = o.optString("id")
            if (left[id]?.let(::plan) != plan(o)) { alarm(ctx)?.cancel(pending(ctx, id)); Due.drop(ctx, "r:$id") }
        }
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, keep.toString()).apply()
        Vacancies.keepOnly(ctx, left.keys)
        scheduleAll(ctx)
        return status(ctx)
    }

    private fun alarm(ctx: Context) = ctx.getSystemService(AlarmManager::class.java)

    private fun pending(ctx: Context, id: String, at: Long = 0) = PendingIntent.getBroadcast(
        ctx, 0, Intent(ACTION, Uri.parse("groowin-routine://$id"), ctx, RoutineReceiver::class.java).putExtra("id", id).putExtra("at", at),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    )

    /** Келесі дабыл уақыты (before минут бұрын). Күн таңдалмаса null */
    fun next(o: JSONObject, now: Long): Long? {
        val (h, m) = o.optString("time").split(":").map { it.toIntOrNull() ?: return null }
        val days = o.optJSONArray("days")?.let { a -> (0 until a.length()).map { a.optInt(it) } } ?: (1..7).toList()
        val before = o.optInt("before", 0).coerceIn(0, 120) * 60_000L
        for (n in 0..8) {
            val c = Calendar.getInstance().apply {
                timeInMillis = now; add(Calendar.DAY_OF_YEAR, n)
                set(Calendar.HOUR_OF_DAY, h); set(Calendar.MINUTE, m); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
            }
            val dow = (c.get(Calendar.DAY_OF_WEEK) + 5) % 7 + 1 // дүйсенбі = 1
            if (dow in days && c.timeInMillis - before > now) return c.timeInMillis - before
        }
        return null
    }

    private fun schedule(ctx: Context, o: JSONObject) {
        val id = o.optString("id")
        val at = if (o.optBoolean("on", true)) next(o, System.currentTimeMillis()) else null
        if (at == null) Due.drop(ctx, "r:$id") else Due.set(ctx, "r:$id", at, pending(ctx, id, at))
    }

    fun scheduleAll(ctx: Context) = read(ctx).forEach { schedule(ctx, it) }

    /** Дабыл келді: хабарландыру шығарып, келесісін қоямыз. Желі сұрауы болуы мүмкін, сондықтан фондық ағында */
    fun fire(ctx: Context, id: String, again: Boolean = true, snoozed: Boolean = false, due: Long = 0, quiet: Boolean = false) {
        val o = read(ctx).firstOrNull { it.optString("id") == id } ?: return
        if (again) schedule(ctx, o)
        val title = o.optString("title").take(80)
        val at = if (due > 0) due else System.currentTimeMillis()
        val note = Inbox.id("r:$id", at)
        // Басқанда мәтіні қоңырау ішінде ашылады. Маэстро өзі дайындап беретін іс (go) бірден басталады
        val open = if (o.has("go")) hub(ctx, id) else Inbox.open(ctx, note)
        fun tell(t: String, lines: List<String>, snooze: Boolean, go: String = "#routine=$id", links: List<JSONObject> = emptyList()) {
            Inbox.put(ctx, note, at, t, lines.joinToString("\n"), go, links)
            if (!quiet) show(ctx, id, t, lines, open, snooze)
        }
        when (o.optString("kind")) {
            "route" -> {
                val to = o.optJSONObject("to") ?: return
                val before = o.optInt("before", 0)
                val lines = mutableListOf<String>()
                if (before > 0 && !snoozed) lines.add("$before минуттан кейін шығасың (${o.optString("time")})")
                lines.add("Басып қалсаң, 2GIS жолды сызып береді")
                val way = routeIntent(ctx, to.optDouble("lat"), to.optDouble("lon"), o.optString("mode"))
                // Алдымен хабарландыру: желі баяу болса да, уақытында шығады. Ауа райы кейін дыбыссыз қосылады
                Inbox.put(ctx, note, at, "Жолға шығу: $title", lines.joinToString("\n"), "#routine=$id")
                if (quiet) return
                show(ctx, id, "Жолға шығу: $title", lines, way, true)
                val w = Morning.weather(ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)) ?: return
                val nm = ctx.getSystemService(NotificationManager::class.java) ?: return
                // Қолданушы бұл арада жауып не басып қойса, қайта шығармаймыз
                if (nm.activeNotifications.any { it.tag == "routine" && it.id == id.hashCode() })
                    show(ctx, id, "Жолға шығу: $title", lines + w, way, true, true)
            }
            "news" -> {
                val topic = o.optString("topic").ifEmpty { "Қазақстан" }
                val list = try { news(topic) } catch (e: Exception) { emptyList() }
                if (list.isNotEmpty()) saveNews(ctx, id, list)
                val lines = list.take(5).map { "• " + it.getString("t") }.ifEmpty { listOf("Жаңалық жүктелмеді: интернетті тексер") }
                tell("Жаңалықтар: $topic", lines, false, links = list)
            }
            "weather" -> {
                val w = Morning.weather(ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)) ?: "Ауа райы жүктелмеді: интернетті тексер"
                tell(title.ifEmpty { "Ауа райы" }, listOf(w), false)
            }
            "jobs" -> {
                val n = Vacancies.check(ctx, o, !again && !snoozed)
                // Портал жауап бермесе, бір сағаттан соң бір рет қана қайта көреміз
                if (n == null) { if (again) once(ctx, id, 60) } else if (n.lines.isNotEmpty()) tell(n.title, n.lines, false)
            }
            else -> tell(title, listOf(o.optString("text").take(300).ifEmpty { o.optString("time") }), true)
        }
    }

    private fun hub(ctx: Context, id: String) =
        Intent(Intent.ACTION_VIEW, Uri.parse("$HOME#routine=$id"), ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)

    /** 2GIS жолды сызып ашады. Басталу нүктесі берілмейді: 2GIS қазіргі орынды өзі алады */
    fun routeIntent(ctx: Context, lat: Double, lon: Double, mode: String): Intent {
        val p = String.format(Locale.US, "%.6f,%.6f", lon, lat)
        val app = Intent(Intent.ACTION_VIEW, Uri.parse("dgis://2gis.ru/routeSearch/rsType/${when (mode) { "car" -> "car"; "walk" -> "pedestrian"; else -> "ctx" }}/to/$p"))
            .setPackage("ru.dublgis.dgismobile").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (app.resolveActivity(ctx.packageManager) != null) return app
        return Intent(Intent.ACTION_VIEW, Uri.parse("https://2gis.kz/directions/tab/${when (mode) { "car" -> "car"; "walk" -> "pedestrian"; else -> "bus" }}/points/%7C$p"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }

    private fun show(ctx: Context, id: String, title: String, lines: List<String>, open: Intent, snooze: Boolean, quiet: Boolean = false) {
        val nm = ctx.getSystemService(NotificationManager::class.java) ?: return
        if (nm.getNotificationChannel(CH) == null)
            nm.createNotificationChannel(NotificationChannel(CH, "Күнделікті істер", NotificationManager.IMPORTANCE_HIGH).apply { enableVibration(true) })
        val text = lines.joinToString("\n")
        val b = Notification.Builder(ctx, CH)
            .setSmallIcon(R.drawable.ic_stat)
            .setContentTitle(title)
            .setContentText(lines.first())
            .setStyle(Notification.BigTextStyle().bigText(text))
            .setCategory(Notification.CATEGORY_REMINDER)
            .setContentIntent(PendingIntent.getActivity(ctx, id.hashCode(), open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
            .setAutoCancel(true)
            .setOnlyAlertOnce(quiet) // кешегісі жабылмай тұрса да, бүгінгісі дыбыспен шығуы керек
        if (snooze) {
            val pi = PendingIntent.getBroadcast(
                ctx, 1, Intent(SNOOZE, Uri.parse("groowin-routine://$id"), ctx, RoutineReceiver::class.java).putExtra("id", id),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
            )
            b.addAction(Notification.Action.Builder(null, "10 минуттан соң", pi).build())
        }
        nm.notify("routine", id.hashCode(), b.build())
    }

    /** «10 минуттан соң»: хабарландыруды жауып, бір реттік дабыл қоямыз (келесі күндердікі орнында қалады) */
    fun snooze(ctx: Context, id: String) {
        ctx.getSystemService(NotificationManager::class.java)?.cancel("routine", id.hashCode())
        once(ctx, id, 10)
    }

    private fun once(ctx: Context, id: String, minutes: Int) {
        val pi = PendingIntent.getBroadcast(
            ctx, 2, Intent(ACTION, Uri.parse("groowin-routine://$id"), ctx, RoutineReceiver::class.java).putExtra("id", id).putExtra("once", true),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        Due.exact(ctx, System.currentTimeMillis() + minutes * 60_000L, pi)
    }

    /* ---------- Жаңалықтар ---------- */

    // Дайын тақырыптар: қысқа сөзбен іздесе, Ресей жаңалығы не басқа мағына араласады («орал» орысша етістік)
    private val QUERY = mapOf("Орал" to "Уральск", "Білім" to "образование Казахстан", "Ғылым" to "наука Казахстан",
        "Технология" to "технология Казахстан", "Спорт" to "спорт Казахстан")

    fun newsUrl(topic: String, days: Int = 2) = "https://news.google.com/rss/search?q=" +
        URLEncoder.encode("${QUERY[topic] ?: topic} when:${days}d", "UTF-8") + "&hl=ru&gl=RU&ceid=RU:ru"

    /** Соңғы 2 күн; сирек тақырып болса, соңғы 7 күн */
    private fun news(topic: String): List<JSONObject> = load(newsUrl(topic)).ifEmpty { load(newsUrl(topic, 7)) }

    private fun load(url: String): List<JSONObject> {
        val con = URL(url).openConnection() as HttpURLConnection
        con.connectTimeout = 8000; con.readTimeout = 8000
        return con.inputStream.use { parseNews(it) }
    }

    /** RSS → [{t: тақырып, s: дереккөз, u: сілтеме}], көбі 8 */
    fun parseNews(input: InputStream): List<JSONObject> {
        val p = android.util.Xml.newPullParser()
        p.setInput(input, null)
        val out = mutableListOf<JSONObject>()
        var cur: JSONObject? = null
        while (p.eventType != XmlPullParser.END_DOCUMENT && out.size < 8) {
            if (p.eventType == XmlPullParser.START_TAG) when (p.name) {
                "item" -> cur = JSONObject()
                "title" -> cur?.put("t", p.nextText().trim())
                "link" -> cur?.put("u", p.nextText().trim())
                "source" -> cur?.put("s", p.nextText().trim())
            } else if (p.eventType == XmlPullParser.END_TAG && p.name == "item") {
                val o = cur; cur = null
                if (o != null && o.optString("t").isNotEmpty() && o.optString("u").startsWith("https://")) {
                    // Google тақырып соңына « - Дереккөз» қосады
                    o.put("t", o.getString("t").removeSuffix(" - " + o.optString("s")).take(200))
                    out.add(o)
                }
            }
            p.next()
        }
        return out
    }

    private fun saveNews(ctx: Context, id: String, list: List<JSONObject>) =
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString("rnews", JSONObject(try { ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("rnews", "{}")!! } catch (e: Exception) { "{}" })
                .put(id, JSONObject().put("at", System.currentTimeMillis()).put("items", JSONArray(list))).toString()).apply()

    fun lastNews(ctx: Context): String = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("rnews", "{}") ?: "{}"
}

class RoutineReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, i: Intent) {
        val id = i.getStringExtra("id")
        when (i.action) {
            Routines.SNOOZE -> Routines.snooze(ctx, id ?: return)
            Routines.ACTION -> {
                val pr = goAsync()
                Thread {
                    try {
                        val once = i.getBooleanExtra("once", false); val at = i.getLongExtra("at", 0)
                        if (id != null && (once || Wake.arrived(ctx, "r:$id", at))) Routines.fire(ctx, id, !once, once, at)
                    } catch (e: Exception) {}
                    pr?.finish()
                }.start()
            }
            else -> Routines.scheduleAll(ctx)
        }
    }
}
