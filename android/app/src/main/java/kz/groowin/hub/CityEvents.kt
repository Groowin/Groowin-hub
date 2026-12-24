package kz.groowin.hub

import android.content.SharedPreferences
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.Calendar

/**
 * Жұма күнгі таңғы шолуға демалыстың 2-3 шарасы. Қаланы бет береді (events.js → setWidget("evcity")),
 * тізімді events функциясы береді. Желі не шара болмаса null: шолу онсыз шығады.
 */
object CityEvents {
    private const val API = "https://okgphzubuldtdzsfqkap.supabase.co/functions/v1/events"
    // Күнде болатын экскурсия мен мастер-класс демалыс ұсынысын толтырып тастамасын
    private val ORDER = listOf("concert", "theatre", "fest", "sport", "kids", "expo", "standup", "cinema", "party", "other")

    /** Тестте желінің орнына қойылады */
    internal var load: (String) -> String = ::post

    private fun city(sp: SharedPreferences): String {
        fun read(key: String) = try { JSONObject(sp.getString(key, "") ?: "").optString("city") } catch (e: Exception) { "" }
        val c = read("w_evcity")
        if (c in setOf("oral", "almaty", "astana")) return c
        val g = read("w_geo").lowercase()
        return if (g.contains("алматы")) "almaty" else if (g.contains("астана")) "astana" else "oral"
    }

    fun weekend(sp: SharedPreferences, now: Calendar): String? = try { pick(load(city(sp)), now) } catch (e: Exception) { null }

    /** Әр түрінен біреуден, көбі 3. Өзіміз қосқан шара бірінші */
    fun pick(json: String, now: Calendar): String? {
        fun day(n: Int) = (now.clone() as Calendar).apply { add(Calendar.DAY_OF_YEAR, n) }
            .let { "%04d-%02d-%02d".format(it.get(Calendar.YEAR), it.get(Calendar.MONTH) + 1, it.get(Calendar.DAY_OF_MONTH)) }
        val sat = (Calendar.SATURDAY - now.get(Calendar.DAY_OF_WEEK) + 7) % 7
        val names = mapOf(day(sat) to "сенбі", day(sat + 1) to "жексенбі")
        val a = JSONObject(json).getJSONArray("items")
        val best = (0 until a.length()).mapNotNull { a.optJSONObject(it) }
            .filter { it.optString("day") in names && it.optString("cat") in ORDER && it.optString("title").isNotBlank() }
            .sortedWith(compareBy({ !it.optBoolean("own") }, { ORDER.indexOf(it.optString("cat")) }))
        val top = (best.filter { it.optBoolean("own") } + best.distinctBy { it.optString("cat") }).distinctBy { it.optString("id") }.take(3)
        if (top.isEmpty()) return null
        return "🎟 Демалыста: " + top.joinToString("; ") {
            val t = it.optString("title")
            (if (t.length > 60) t.take(57).trimEnd() + "…" else t) + " (" + listOf(names[it.optString("day")], it.optString("time")).filter { x -> !x.isNullOrEmpty() }.joinToString(" ") + ")"
        }
    }

    private fun post(city: String): String {
        val con = URL(API).openConnection() as HttpURLConnection
        con.connectTimeout = 6000; con.readTimeout = 12000; con.requestMethod = "POST"; con.doOutput = true
        con.setRequestProperty("Content-Type", "application/json")
        con.outputStream.use { it.write(JSONObject().put("op", "list").put("city", city).toString().toByteArray()) }
        if (con.responseCode != 200) throw java.io.IOException("events " + con.responseCode)
        return con.inputStream.use { it.readBytes().toString(Charsets.UTF_8) }
    }
}
