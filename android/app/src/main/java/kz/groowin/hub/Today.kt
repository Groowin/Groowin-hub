package kz.groowin.hub

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

/**
 * Бүгінгі істердің бәрі: «Жобаларым» қадамдары ғана емес, ескерткіштер, «Барамын» шаралары, «Өз ісім»,
 * телефон күнтізбесі және Маэстро чатта білген істер. Соңғысын бет береді: setWidget("day", {ck: [{at, about}], tm: {ескерткіш: "HH:MM"}, open}).
 */
object Today {
    data class Item(val time: String, val title: String)
    private const val SHOW = 5

    /** Тестте күнтізбенің орнына қойылады */
    internal var calendar: (Context) -> String = { CalendarAdd.events(it, 0, 1) }

    private fun sp(ctx: Context) = ctx.getSharedPreferences("groowin", Context.MODE_PRIVATE)
    private fun list(a: JSONArray?) = (0 until (a?.length() ?: 0)).mapNotNull { a?.optJSONObject(it) }
    private fun arr(s: String?) = list(try { JSONArray(s ?: "[]") } catch (e: Exception) { null })
    private fun obj(s: String?) = try { JSONObject(s ?: "{}") } catch (e: Exception) { JSONObject() }
    private fun day(t: Long) = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(t)
    private fun plain(s: String) = s.lowercase().filter { it.isLetterOrDigit() }

    fun items(ctx: Context, now: Long): List<Item> {
        val today = day(now)
        val hm = SimpleDateFormat("HH:mm", Locale.US)
        val dow = Calendar.getInstance().apply { timeInMillis = now }.let { (it.get(Calendar.DAY_OF_WEEK) + 5) % 7 + 1 }
        val all = mutableListOf<Item>()
        val times = obj(sp(ctx).getString("w_day", "{}")).optJSONObject("tm")
        arr(sp(ctx).getString("alarms", "[]")).filter { day(it.optLong("at")) == today }.forEach {
            val id = it.optString("id"); val t = it.optString("title")
            when {
                Regex("^(en-\\d|test|ck\\w+)$").matches(id) -> {}
                // Шара ескертуінің өзінде «Бүгін 19:00: …» деп тұр. «Ертең …» дегені бүгінгі іс емес
                id.startsWith("ev-") -> Regex("^Бүгін(?: (\\d{1,2}:\\d{2}))?: (.+)$").find(t)?.let { m -> all += Item(m.groupValues[1], m.groupValues[2]) }
                // Ескерту оқиғадан бұрын шығады: шолуда оқиғаның өз сағаты тұрады
                else -> all += Item(times?.optString(id).orEmpty().ifEmpty { hm.format(it.optLong("at")) }, t)
            }
        }
        val cal = obj(try { calendar(ctx) } catch (e: Exception) { null })
        list(cal.optJSONArray("events")).filter { it.optString("start").take(10) == today }
            .forEach { all += Item(it.optString("start").drop(11), it.optString("title")) }
        arr(Routines.raw(ctx)).filter { o ->
            o.optString("kind") == "todo" && o.optBoolean("on", true) && (o.optJSONArray("days")?.let { d -> (0 until d.length()).any { d.optInt(it) == dow } } ?: true)
        }.forEach { all += Item(it.optString("time"), it.optString("title")) }
        arr(sp(ctx).getString("plan", "[]")).filter { it.optString("due") == today }.forEach { all += Item("", it.optString("task")) }
        // Маэстро сұрайтын сәт істің өз уақыты емес, сондықтан сағатсыз
        list(obj(sp(ctx).getString("w_day", "{}")).optJSONArray("ck")).filter { day(it.optLong("at")) == today }
            .forEach { all += Item("", it.optString("about")) }
        // Бір іс бірнеше жерде тұруы мүмкін: бірінші келгені (уақыты бары) қалады
        val out = mutableListOf<Item>()
        all.filter { it.title.isNotBlank() }.forEach { x ->
            val p = plain(x.title)
            if (out.none { o -> val q = plain(o.title); p == q || (minOf(p.length, q.length) >= 6 && (p in q || q in p) && (x.time.isEmpty() || o.time.isEmpty() || x.time == o.time)) }) out += x
        }
        return out.sortedBy { if (it.time.isEmpty()) "99" else it.time.padStart(5, '0') }
    }

    fun line(ctx: Context, now: Long): String {
        val l = items(ctx, now); val today = day(now)
        val late = arr(sp(ctx).getString("plan", "[]")).count { it.optString("due").isNotEmpty() && it.optString("due") < today }
        val open = obj(sp(ctx).getString("w_day", "{}")).optInt("open")
        fun short(s: String) = if (s.length > 70) s.take(67).trimEnd() + "…" else s
        return when {
            l.isNotEmpty() -> "Бүгін: " + l.take(SHOW).joinToString("; ") { (it.time + " " + short(it.title.trim())).trim() } +
                (if (l.size > SHOW) " және тағы ${l.size - SHOW}" else "") + "." + if (late > 0) " Кешіккені: $late." else ""
            late > 0 -> "Мерзімі өткен $late қадам бар."
            open > 0 -> "Бүгінге белгіленген іс жоқ. Мерзімсіз $open қадам күтіп тұр."
            else -> "Бүгінге белгіленген іс жоқ."
        }
    }
}
