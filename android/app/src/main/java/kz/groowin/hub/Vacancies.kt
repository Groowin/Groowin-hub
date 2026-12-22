package kz.groowin.hub

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Locale

/**
 * Вакансия күзетшісі: НОБД порталының (hr.nobd.edu.kz) кірусіз ашық тізімін телефонның өзі сұрайды.
 * Бұрын көрген нөмірлер "rjobs" ішінде сақталады, тек жаңасы хабарланады. Іздеу сөзі мен облыс кодын бет береді (routines.js).
 */
object Vacancies {
    private const val PREFS = "groowin"
    private const val KEY = "rjobs"
    private const val ENDPOINT = "https://hr.nobd.edu.kz/portal/jobs/api/jobs/all/filter/sign"
    private const val MAX_SEEN = 600

    class Note(val title: String, val lines: List<String>)

    /** Тестте желінің орнына қойылады */
    internal var load: (String, String) -> String = ::post

    private fun sp(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    fun raw(ctx: Context): String = sp(ctx).getString(KEY, "{}") ?: "{}"
    private fun all(ctx: Context) = try { JSONObject(raw(ctx)) } catch (e: Exception) { JSONObject() }

    @Synchronized
    private fun put(ctx: Context, id: String, o: JSONObject) = sp(ctx).edit().putString(KEY, all(ctx).put(id, o).toString()).apply()

    /** Өшірілген күзетшінің дерегі қалмасын */
    @Synchronized
    fun keepOnly(ctx: Context, ids: Set<String>) {
        val a = all(ctx)
        val old = a.keys().asSequence().filter { it !in ids }.toList()
        if (old.isEmpty()) return
        old.forEach { a.remove(it) }
        sp(ctx).edit().putString(KEY, a.toString()).apply()
    }

    /**
     * null — портал жауап бермеді (көргендеріміз өзгеріссіз қалады). lines бос — жаңалық жоқ, үндемейміз.
     * test: «Сынап көру», қазіргі күйін әрқашан көрсетеді, жаңаларын «көрдім» деп белгілемейді.
     */
    fun check(ctx: Context, o: JSONObject, test: Boolean): Note? {
        val id = o.optString("id"); val q = o.optString("q"); val kato = o.optString("kato")
        val topic = o.optString("topic").ifEmpty { q }
        val now = System.currentTimeMillis()
        val key = "$q|$kato"
        val old = all(ctx).optJSONObject(id)?.takeIf { it.optString("key") == key }
        val list = try { parse(load(q, kato), q, o.optString("city"), SimpleDateFormat("yyyy-MM-dd", Locale.US).format(now)) } catch (e: Exception) { null }
        if (list == null) {
            put(ctx, id, (old ?: JSONObject().put("key", key)).put("bad", now))
            return if (test) Note("Вакансия: $topic", listOf("НОБД порталы қазір жауап бермеді. Кейін өзі қайта тексереді")) else null
        }
        val seenArr = old?.optJSONArray("seen")
        val seen = (0 until (seenArr?.length() ?: 0)).map { seenArr!!.optLong(it) }
        val first = seenArr == null
        val fresh = if (first) emptyList() else list.filter { it.getLong("id") !in seen }
        // Хабарландыру өшірулі болса, жаңасы «көрілген» болып кетпесін: рұқсат берілген соң айтылады
        val mark = first || (!test && Alarms.notifOk(ctx))
        val ids = if (mark) (list.map { it.getLong("id") } + seen).distinct().take(MAX_SEEN) else seen
        val newIds = fresh.map { it.getLong("id") }.toSet()
        val shown = (fresh + list.filter { it.getLong("id") !in newIds }).distinctBy { it.getString("t") + "|" + it.getString("s") }
        put(ctx, id, JSONObject().put("key", key).put("at", now).put("total", list.size).put("seen", JSONArray(ids))
            .put("items", JSONArray(shown.take(12).map { JSONObject(it.toString()).put("n", it.getLong("id") in newIds) })))
        fun lines(l: List<JSONObject>) = l.distinctBy { it.getString("t") + "|" + it.getString("s") }.take(4).map { "• " + listOf(it.getString("t"), it.getString("s"), it.getString("p")).filter { x -> x.isNotEmpty() }.joinToString(", ") }
        return when {
            fresh.isNotEmpty() -> Note(if (fresh.size == 1) "Жаңа орын: $topic" else "Жаңа ${fresh.size} орын: $topic", lines(fresh))
            first || test -> Note("Вакансия күзетшісі: $topic", if (list.isEmpty()) listOf("Қазір ашық орын жоқ. Шықса, хабарлаймын")
                else listOf((if (first) "Қазір ${list.size} орын ашық. Жаңасы шықса, хабарлаймын" else "Жаңасы жоқ, ашығы ${list.size}")) + lines(list))
            else -> Note("", emptyList())
        }
    }

    private fun post(q: String, kato: String): String {
        val f = JSONObject().put("ln", "ru").put("educationLanguage", JSONArray()).put("educationType", JSONArray()).put("experienceType", JSONArray())
            .put("onlyNew", true).put("search", q)
        if (kato.isNotEmpty()) f.put("kato", kato)
        val body = JSONObject().put("filter", f).put("pagination", JSONObject().put("page", 0).put("size", 100)).toString().toByteArray(Charsets.UTF_8)
        val con = URL(ENDPOINT).openConnection() as HttpURLConnection
        con.connectTimeout = 8000; con.readTimeout = 9000; con.requestMethod = "POST"; con.doOutput = true
        con.setRequestProperty("Content-Type", "application/json; charset=utf-8")
        con.setRequestProperty("User-Agent", "GroowinHub/1.0")
        con.outputStream.use { it.write(body) }
        if (con.responseCode != 200) throw java.io.IOException("nobd " + con.responseCode)
        return con.inputStream.use { it.readBytes().toString(Charsets.UTF_8) }
    }

    private fun str(o: JSONObject, vararg k: String): String {
        for (x in k) if (!o.isNull(x)) { val s = o.optString(x).replace(Regex("<[^>]+>|\\s+"), " ").trim(); if (s.isNotEmpty()) return s }
        return ""
    }

    /** Портал жауабы → [{id, t: лауазым, s: мектеп пен орын, p: жалақы мен мерзім, u: сілтеме}], өз қаласы алдымен. Пішімі басқа болса, қате лақтырады */
    fun parse(json: String, q: String, city: String, today: String): List<JSONObject> {
        val a = JSONObject(json).getJSONArray("data")
        val chief = Regex("заместит|директор|орынбасар", RegexOption.IGNORE_CASE).containsMatchIn(q)
        return (0 until a.length()).mapNotNull { a.optJSONObject(it) }.mapNotNull { x ->
            val id = x.optLong("id"); val until = str(x, "vacancyEndDate").take(10)
            // «воспитатель» сөзі «Заместитель … по воспитательной работе» дегенді де ұстайды
            if (id <= 0 || (until.isNotEmpty() && until < today) || (!chief && str(x, "title").startsWith("Заместитель", true))) return@mapNotNull null
            val org = x.optJSONObject("organization") ?: JSONObject()
            val name = str(org, "kkName", "ruName", "name").replace(Regex("^[\"«“]+(.+)[\"»”]+\\s*(КММ|МКК|МКҚК|КМҚК)?\\.?$"), "$1").trim().take(90)
            val addr = str(org, "kkAddress", "ruAddress", "address").split(",").map { it.trim() }.filter { it.isNotEmpty() }
            val from = x.optDouble("salaryStart", 0.0).toLong(); val to = x.optDouble("salaryEnd", 0.0).toLong()
            fun money(n: Long) = String.format(Locale.US, "%,d", n).replace(',', ' ')
            val pay = when { from > 0 && to > from -> "${money(from)}–${money(to)} ₸"; from > 0 -> "${money(from)} ₸"; to > 0 -> "${money(to)} ₸ дейін"; else -> "" }
            val near = city.isNotEmpty() && (str(org, "ruAddress") + str(org, "kkAddress") + str(org, "address")).contains(city, true)
            JSONObject().put("id", id).put("near", near).put("t", (x.optJSONObject("specialization")?.let { str(it, "nameKz") } ?: "").ifEmpty { str(x, "titleKz", "title") }.take(100))
                .put("s", listOf(name, addr.drop(if (addr.size > 2) 1 else 0).take(2).joinToString(", ")).filter { it.isNotEmpty() }.joinToString(", "))
                .put("p", listOf(pay, if (until.isNotEmpty()) "мерзімі ${until.drop(8)}.${until.substring(5, 7)}" else "").filter { it.isNotEmpty() }.joinToString(", "))
                .put("u", "https://hr.nobd.edu.kz/#/public/vacancy/$id")
        }.sortedByDescending { it.getBoolean("near") }
    }
}
