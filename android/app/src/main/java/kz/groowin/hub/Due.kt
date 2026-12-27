package kz.groowin.hub

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * Әр дабылдың есебі: қашан келуі керек еді, келді ме.
 * Кейбір телефон (әсіресе Xiaomi) қосымшаны фонда тоқтатып, дабылын өшіріп тастайды. Сондықтан қойылған
 * уақыт жазылып тұрады: қосымша оянған сайын Wake келмей қалғанын осыдан табады.
 * Бір дабыл екі рет шықпауы үшін оны алдымен claim арқылы «алып қою» керек.
 */
object Due {
    private const val PREFS = "groowin"
    const val GRACE = 90_000L
    private const val DAY = 86_400_000L
    private const val LOG = 30
    private val lock = Any()

    private fun sp(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private fun map(ctx: Context, k: String): JSONObject = try { JSONObject(sp(ctx).getString(k, "{}")!!) } catch (e: Exception) { JSONObject() }
    private fun save(ctx: Context, k: String, o: JSONObject) {
        val old = System.currentTimeMillis() - 3 * DAY
        o.keys().asSequence().toList().forEach { if (o.optLong(it) < old) o.remove(it) }
        sp(ctx).edit().putString(k, o.toString()).apply()
    }

    /** Дабыл қою: рұқсат болса дәл уақытқа, болмаса шамамен. Уақыты жаңа ғана өтіп, әлі жете қоймаған дабылға тимейміз:
     *  келесісін сол дабылдың өзі қояды, ал жетпесе Wake табады.
     *  pi — функция: PendingIntent жасаудың өзі күтіп тұрған дабылдың at белгісін ауыстырып жібереді, сондықтан тек тексеруден кейін шақырылады */
    fun set(ctx: Context, key: String, at: Long, pi: () -> PendingIntent) {
        synchronized(lock) {
            val due = map(ctx, "due"); val old = due.optLong(key); val now = System.currentTimeMillis()
            if (old != at && old in (now - GRACE)..now && map(ctx, "done").optLong(key) != old) return
            save(ctx, "due", due.put(key, at))
        }
        Push.changed(ctx)
        exact(ctx, at, pi())
    }

    fun exact(ctx: Context, at: Long, pi: PendingIntent) {
        val am = ctx.getSystemService(AlarmManager::class.java) ?: return
        try {
            if (Alarms.exactOk(ctx)) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
        } catch (e: SecurityException) { am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi) }
    }

    /** Қолданушы өшірді не уақытын ауыстырды: ескі уақыт «келмей қалды» деп саналмауы керек */
    fun drop(ctx: Context, key: String) {
        synchronized(lock) { save(ctx, "due", map(ctx, "due").apply { remove(key) }) }
        Push.changed(ctx)
    }

    /** Әлі шықпаған дабылдардың уақыттары (серверге тек осы кетеді) */
    fun waiting(ctx: Context): List<Long> = synchronized(lock) {
        val due = map(ctx, "due"); val done = map(ctx, "done"); val from = System.currentTimeMillis() - GRACE
        due.keys().asSequence().filter { done.optLong(it) != due.optLong(it) }.map { due.optLong(it) }.filter { it > from }.distinct().sorted().take(100).toList()
    }

    /** Осы дабылды шығаруға бірінші келген алады. at = 0 болса, жазылған уақытты аламыз.
     *  at болашақта болса: жүйе ұстап қалған ескі дабыл енді ғана келді, ал белгісі келесі күнге ауысып кеткен.
     *  Оның хабарламасын Wake бұрын берген, сондықтан өткізіп жібереміз */
    fun claim(ctx: Context, key: String, at: Long): Boolean {
        synchronized(lock) {
            val now = System.currentTimeMillis()
            if (at > now + 60_000) return false
            val t = if (at > 0) at else map(ctx, "due").optLong(key).takeIf { it in 1..now } ?: return true
            val done = map(ctx, "done")
            if (done.optLong(key) == t) return false
            save(ctx, "done", done.put(key, t))
        }
        Push.changed(ctx)
        return true
    }

    /** Уақыты өтіп кеткен, бірақ шықпаған дабылдар: кілт → уақыт */
    fun overdue(ctx: Context, now: Long, grace: Long): List<Pair<String, Long>> = synchronized(lock) {
        val due = map(ctx, "due"); val done = map(ctx, "done")
        due.keys().asSequence().map { it to due.optLong(it) }
            .filter { (k, at) -> at > now - 2 * DAY && at < now - grace && done.optLong(k) != at }.sortedBy { it.second }.toList()
    }

    /** Күнделік: ok — уақытында, push — Google оятты, late — кешігіп, miss — телефон жеткізбеді, block — хабарландыруға тыйым */
    fun log(ctx: Context, key: String, at: Long, state: String) = synchronized(lock) {
        val a = logs(ctx)
        val out = JSONArray().put(JSONObject().put("k", key).put("at", at).put("t", System.currentTimeMillis()).put("s", state))
        for (i in 0 until minOf(a.length(), LOG - 1)) out.put(a.get(i))
        sp(ctx).edit().putString("dlog", out.toString()).apply()
    }

    fun logs(ctx: Context): JSONArray = try { JSONArray(sp(ctx).getString("dlog", "[]")) } catch (e: Exception) { JSONArray() }
}
