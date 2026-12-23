package kz.groowin.hub

import android.content.Context
import android.content.Intent
import android.net.Uri
import org.json.JSONArray
import org.json.JSONObject

/**
 * Хабтағы қоңырау: Groowin жіберген хабарламалардың мәтіні осында сақталады (live.js көрсетеді).
 * Телефон хабарландыруды жасырса да, мәтіні осында қалады.
 */
object Inbox {
    private const val PREFS = "groowin"
    private const val KEY = "inbox"
    private const val MAX = 50
    private const val HOME = "https://groowin.github.io/Groowin-hub/"
    private val lock = Any()

    private fun sp(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private fun read(ctx: Context): List<JSONObject> = try {
        val a = JSONArray(sp(ctx).getString(KEY, "[]")); (0 until a.length()).mapNotNull { a.optJSONObject(it) }
    } catch (e: Exception) { emptyList() }
    private fun save(ctx: Context, l: List<JSONObject>) = sp(ctx).edit().putString(KEY, JSONArray(l).toString()).apply()

    fun id(key: String, at: Long) = "n$at-" + Integer.toHexString(key.hashCode())

    /** go: «Ашу» батырмасы апаратын жер, хабқа қатысты ("#plan", "english/"). Сол id бар болса, мәтіні жаңарады */
    fun put(ctx: Context, id: String, at: Long, title: String, text: String, go: String = "", links: List<JSONObject> = emptyList()) = synchronized(lock) {
        val all = read(ctx)
        val old = all.firstOrNull { it.optString("id") == id }
        val o = JSONObject().put("id", id).put("at", at).put("title", title.take(200)).put("text", text.take(1500)).put("go", go)
            .put("seen", old?.optBoolean("seen") ?: false)
        if (links.isNotEmpty()) o.put("links", JSONArray(links.take(8)))
        save(ctx, (listOf(o) + all.filter { it.optString("id") != id }).sortedByDescending { it.optLong("at") }.take(MAX))
    }

    fun raw(ctx: Context): String = JSONArray(read(ctx)).toString()
    fun seen(ctx: Context) = synchronized(lock) { save(ctx, read(ctx).onEach { it.put("seen", true) }) }
    fun clear(ctx: Context) = synchronized(lock) { save(ctx, emptyList()) }

    /** Хабарландыруды басқанда хабтағы қоңырау осы жазбасымен ашылады */
    fun open(ctx: Context, id: String): Intent =
        Intent(Intent.ACTION_VIEW, Uri.parse("$HOME#inbox=$id"), ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
}
