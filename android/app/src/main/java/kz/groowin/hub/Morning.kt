package kz.groowin.hub

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.Calendar

/**
 * Таңғы шолу: күн сайын ~06:10-да бір хабарлама. Ішінде: ауа райы, бүгінгі жоспар,
 * (Today.kt), мереке не тарихи күн, жақын мерекеге дейінгі күн саны, жұмада демалыстағы шаралар (CityEvents.kt). Сайт ауа райы қаласын
 * GroowinApp.setWidget("geo", {lat,lon,city}) арқылы береді. Рұқсат/интернет жоқ болса,
 * ауа райынсыз да шығады. Дабылды қайта қою және келмей қалғанын табу — Wake.kt.
 */
object Morning {
    private const val PREFS = "groowin"
    const val CH = "groowin_morning"
    const val KEY = "morning"
    private const val DEF_H = 6
    private const val DEF_M = 10

    // «ай-күн» -> атау. Жылжымалы мерекелер (Ораза айт, Құрбан айт) мұнда жоқ: күні жыл сайын ауысады.
    val HOLIDAYS = mapOf(
        "01-01" to "Жаңа жыл", "01-02" to "Жаңа жыл мерекесінің екінші күні", "01-07" to "Рождество",
        "03-08" to "Халықаралық әйелдер күні", "03-15" to "Конституция күні", "03-21" to "Наурыз мерекесі", "03-22" to "Наурыз мейрамы: ұлыстың ұлы күні",
        "03-23" to "Наурыз мерекесінің үшінші күні", "05-01" to "Қазақстан халқының бірлігі күні",
        "05-07" to "Отан қорғаушы күні", "05-09" to "Жеңіс күні", "07-06" to "Астана күні",
        "09-01" to "Білім күні",
        "10-05" to "Дүниежүзілік ұстаздар күні", "10-25" to "Республика күні", "12-16" to "Тәуелсіздік күні",
    )

    val HISTORY = mapOf(
        "04-12" to "1961 ж. Юрий Гагарин Байқоңырдан ғарышқа ұшты",
        "10-04" to "1957 ж. Байқоңырдан әлемдегі алғашқы жер серігі ұшырылды",
        "08-10" to "1845 ж. Абай Құнанбайұлы дүниеге келді",
        "09-28" to "1897 ж. Мұхтар Әуезов дүниеге келді",
        "08-29" to "1991 ж. Семей полигоны жабылды",
        "10-25" to "1990 ж. Қазақ КСР-і мемлекеттік егемендік туралы декларация қабылдады",
        "12-10" to "1991 ж. ел аты «Қазақстан Республикасы» болды",
        "12-17" to "1986 ж. Желтоқсан көтерілісі басталды",
        "12-18" to "1986 ж. Желтоқсан көтерілісі: Алматыда жастар Жаңа алаңға шықты",
        "03-14" to "1879 ж. Альберт Эйнштейн туған күн: ғылым күні, Pi күні",
        "02-21" to "Халықаралық ана тілі күні",
        "09-22" to "1989 ж. Қазақ тілі мемлекеттік тіл мәртебесін алды (22 қыркүйек: Тілдер күні)",
    )

    private val MONTH = arrayOf("қаңтар", "ақпан", "наурыз", "сәуір", "мамыр", "маусым", "шілде", "тамыз", "қыркүйек", "қазан", "қараша", "желтоқсан")

    fun on(ctx: Context): Boolean = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean("morning_on", true)

    /** Хабарлама уақыты "сағ:мин" (қолданушы таңдайды, әдепкі 06:10) */
    fun hour(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getInt("morning_h", DEF_H)
    fun minute(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getInt("morning_m", DEF_M)

    fun setTime(ctx: Context, h: Int, m: Int) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putInt("morning_h", h.coerceIn(0, 23)).putInt("morning_m", m.coerceIn(0, 59))
            .remove("morning_told").apply()
        cancel(ctx)
        schedule(ctx)
    }

    fun setOn(ctx: Context, v: Boolean) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("morning_on", v).apply()
        if (v) schedule(ctx) else cancel(ctx)
    }

    private fun pending(ctx: Context, at: Long = 0) = PendingIntent.getBroadcast(
        ctx, 9101, Intent(ctx, MorningReceiver::class.java).putExtra("at", at),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    )

    fun schedule(ctx: Context) {
        if (!on(ctx)) return
        val c = Calendar.getInstance().apply {
            set(Calendar.HOUR_OF_DAY, hour(ctx)); set(Calendar.MINUTE, minute(ctx)); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
            if (timeInMillis <= System.currentTimeMillis()) add(Calendar.DAY_OF_YEAR, 1)
        }
        Due.set(ctx, KEY, c.timeInMillis) { pending(ctx, c.timeInMillis) }
    }

    private fun cancel(ctx: Context) {
        val am = ctx.getSystemService(AlarmManager::class.java) ?: return
        am.cancel(pending(ctx))
        Due.drop(ctx, KEY)
    }

    private fun key(c: Calendar) = "%02d-%02d".format(c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH))
    private fun ymd(c: Calendar) = "%04d-%02d-%02d".format(c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH))

    private fun wmo(c: Int) = when {
        c == 0 -> "ашық"
        c <= 2 -> "аздап бұлтты"
        c == 3 -> "бұлтты"
        c <= 48 -> "тұман"
        c <= 57 -> "сіркіреме"
        c <= 67 -> "жаңбыр"
        c <= 77 -> "қар"
        c <= 82 -> "нөсер жаңбыр"
        c <= 86 -> "қар жауады"
        else -> "найзағай"
    }

    /** Тестте желінің орнына қойылады */
    internal var load: (String) -> String = { u ->
        val con = URL(u).openConnection() as HttpURLConnection
        con.connectTimeout = 6000; con.readTimeout = 6000
        con.inputStream.bufferedReader().use { it.readText() }
    }

    private fun place(sp: SharedPreferences): Triple<Double, Double, String> = try {
        val g = JSONObject(sp.getString("w_geo", "") ?: "")
        Triple(g.getDouble("lat"), g.getDouble("lon"), g.optString("city", "Орал"))
    } catch (e: Exception) { Triple(51.2333, 51.3667, "Орал") }

    /** Болжамды 4 күнге алып, сақтап қоямыз: түнде телефонның интернеті өшіп тұрса да, таңда ауа райы болады */
    private fun forecast(sp: SharedPreferences): Boolean {
        val (lat, lon, city) = place(sp)
        return try {
            val d = JSONObject(load("https://api.open-meteo.com/v1/forecast?latitude=$lat&longitude=$lon&timezone=auto&forecast_days=4" +
                "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max")).getJSONObject("daily")
            sp.edit().putString("wx", JSONObject().put("city", city).put("at", System.currentTimeMillis()).put("daily", d).toString()).apply()
            true
        } catch (e: Exception) { false }
    }

    /** Фондық тексеру (30 минут сайын): қор 5 сағаттан ескі болса, жаңартамыз */
    fun keep(ctx: Context) {
        val sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val o = try { JSONObject(sp.getString("wx", "{}")!!) } catch (e: Exception) { JSONObject() }
        if (o.optString("city") != place(sp).third || System.currentTimeMillis() - o.optLong("at") > 5 * 3600_000L) forecast(sp)
    }

    /** Ауа райы жолы. Желі жоқ болса, сақталған болжам; ол да жоқ болса null */
    fun weather(sp: SharedPreferences): String? {
        forecast(sp)
        return try {
            val o = JSONObject(sp.getString("wx", "{}")!!); val city = place(sp).third
            if (o.getString("city") != city) return null
            val d = o.getJSONObject("daily"); val days = d.getJSONArray("time")
            val n = (0 until days.length()).first { days.getString(it) == ymd(Calendar.getInstance()) }
            val code = d.getJSONArray("weather_code").getInt(n)
            val hi = Math.round(d.getJSONArray("temperature_2m_max").getDouble(n)).toInt()
            val lo = Math.round(d.getJSONArray("temperature_2m_min").getDouble(n)).toInt()
            val rain = d.getJSONArray("precipitation_probability_max").optInt(n, 0)
            val wind = Math.round(d.getJSONArray("wind_speed_10m_max").getDouble(n)).toInt()
            val tip = when {
                rain >= 60 && hi > 0 -> " Қолшатыр ала шық."
                hi <= -10 -> " Жылы киін."
                hi >= 30 -> " Су ішуді ұмытпа."
                else -> ""
            }
            "$city: ${wmo(code)}, ${lo}…${hi}°, жауын ықтималдығы $rain%, жел $wind км/сағ.$tip"
        } catch (e: Exception) { null }
    }

    /** Жақын 7 күндегі мереке: «N күннен кейін …» */
    private fun upcoming(c: Calendar): String? {
        for (n in 1..7) {
            val d = (c.clone() as Calendar).apply { add(Calendar.DAY_OF_YEAR, n) }
            HOLIDAYS[key(d)]?.let { return "$n күннен кейін: $it" }
        }
        return null
    }

    /** quiet: дыбыссыз, тек қоңырауға */
    fun fire(ctx: Context, at: Long = System.currentTimeMillis(), quiet: Boolean = false) {
        val sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        if (!on(ctx)) return
        val c = Calendar.getInstance()
        val today = ymd(c)
        if (sp.getString("morning_told", "") == today || ymd(Calendar.getInstance().apply { timeInMillis = at }) != today) return

        val title = "Қайырлы таң! ${c.get(Calendar.DAY_OF_MONTH)} ${MONTH[c.get(Calendar.MONTH)]}"
        val id = Inbox.id(KEY, at)
        // Алдымен өзі шығады, ауа райы кейін дыбыссыз қосылады: желі баяу не телефон бізді тоқтатса да, хабарлама қалады
        val first = text(ctx, c, null)
        Inbox.put(ctx, id, at, title, first, "#plan")
        if (!quiet) notify(ctx, id, title, first, false)
        sp.edit().putString("morning_told", today).putString("morning_wait", JSONObject().put("day", today).put("at", at).put("title", title).toString()).apply()
        more(ctx)
    }

    private fun text(ctx: Context, c: Calendar, w: String?, ev: String? = null): String {
        val k = key(c)
        return listOfNotNull(
            HOLIDAYS[k]?.let { "🎉 Бүгін: $it" }, HISTORY[k]?.let { "📜 Тарихта бүгін: $it" }, w?.let { "🌤 $it" },
            "📅 " + Today.line(ctx, c.timeInMillis), ev, if (HOLIDAYS[k] == null) upcoming(c)?.let { "⏳ $it" } else null
        ).joinToString("\n")
    }

    /** Ауа райын шолуға қосады. Таңда алынбаса, фондық тексеру түске дейін қайталап көреді (UpdateJob) */
    fun more(ctx: Context) {
        val sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val o = try { JSONObject(sp.getString("morning_wait", "")!!) } catch (e: Exception) { return }
        val c = Calendar.getInstance()
        if (o.optString("day") != ymd(c) || System.currentTimeMillis() - o.optLong("at") > 6 * 3600_000L) { sp.edit().remove("morning_wait").apply(); return }
        val w = weather(sp)
        val ev = if (c.get(Calendar.DAY_OF_WEEK) == Calendar.FRIDAY) CityEvents.weekend(sp, c) else null
        if (w != null) sp.edit().remove("morning_wait").apply()
        if (w == null && ev == null) return
        val id = Inbox.id(KEY, o.optLong("at")); val title = o.optString("title"); val t = text(ctx, c, w, ev)
        Inbox.put(ctx, id, o.optLong("at"), title, t, "#plan")
        val nm = ctx.getSystemService(NotificationManager::class.java) ?: return
        if (nm.activeNotifications.any { it.id == 9103 }) notify(ctx, id, title, t, true)
    }

    private fun notify(ctx: Context, id: String, title: String, text: String, update: Boolean) {
        val nm = ctx.getSystemService(NotificationManager::class.java) ?: return
        if (!nm.areNotificationsEnabled()) return
        if (nm.getNotificationChannel(CH) == null)
            nm.createNotificationChannel(NotificationChannel(CH, "Таңғы шолу", NotificationManager.IMPORTANCE_DEFAULT))
        val open = PendingIntent.getActivity(
            ctx, 9102, Inbox.open(ctx, id),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val n = Notification.Builder(ctx, CH)
            .setSmallIcon(R.drawable.ic_stat)
            .setContentTitle(title)
            .setContentText(text.lineSequence().firstOrNull() ?: "")
            .setStyle(Notification.BigTextStyle().bigText(text))
            .setContentIntent(open)
            .setAutoCancel(true)
            .setOnlyAlertOnce(update)
            .build()
        nm.notify(9103, n)
    }
}

/** Таңғы дабыл. Телефон қосылғанда не уақыт ауысқанда қайта қоятын — WakeReceiver */
class MorningReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, i: Intent) {
        val at = i.getLongExtra("at", 0)
        val fireNow = i.action == null && Wake.arrived(ctx, Morning.KEY, at)
        val pr = goAsync()
        Thread {
            try { if (fireNow) Morning.fire(ctx, if (at > 0) at else System.currentTimeMillis()) } catch (e: Exception) {}
            try { Morning.schedule(ctx) } catch (e: Exception) {}
            pr?.finish()
        }.start()
    }
}
