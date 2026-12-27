package kz.groowin.hub

import android.content.Context
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

/**
 * Google арқылы ояту. Жүйе фондағы қосымшаның дабылын ұстап қалса да, Google-дың белгісі жетеді.
 * Серверге келесі дабылдардың уақыты ғана беріледі. Уақыты келгенде мәтінсіз белгі келеді, нені көрсетуді Wake табады.
 * Дабыл өзі уақытында шықса, жаңа тізім бірден кетеді де, сервер белгі жібермейді.
 */
object Push {
    private const val PREFS = "groowin"
    private const val API = "https://okgphzubuldtdzsfqkap.supabase.co/functions/v1/push"
    private val pool = Executors.newSingleThreadScheduledExecutor { r -> Thread(r, "push").apply { isDaemon = true } }
    private var wait: ScheduledFuture<*>? = null
    private val net = Any() // changed негізгі ағыннан шақырылады, сондықтан желімен бір құлыпта тұрмауы керек

    private fun sp(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** Құрылғы кілті бар ма. Жоқ болса, хаб беті тіркеп, setKey шақырады */
    fun ready(ctx: Context) = !sp(ctx).getString("push_key", "").isNullOrEmpty()

    fun setKey(ctx: Context, key: String) {
        if (!Regex("^[0-9a-f]{64}$").matches(key)) return
        sp(ctx).edit().putString("push_key", key).remove("push_sent").apply()
        changed(ctx)
    }

    /** Қосымша ашылғанда: Google берген мекенжайды жаңарту. Google қызметі жоқ телефонда үнсіз өтеді */
    fun start(ctx: Context) {
        try { FirebaseMessaging.getInstance().token.addOnSuccessListener { if (it != null) token(ctx, it) } } catch (e: Exception) {}
    }

    fun token(ctx: Context, t: String) {
        if (sp(ctx).getString("push_token", "") != t) sp(ctx).edit().putString("push_token", t).apply()
        changed(ctx)
    }

    /** Дабыл тізімі өзгерді. Қатар өзгерістер бір сұрауға жиналады; қосымша бірден жабылуы мүмкін, сондықтан көп күтпейміз */
    @Synchronized fun changed(ctx: Context) {
        if (!ready(ctx)) return
        val app = ctx.applicationContext
        wait?.cancel(false)
        wait = pool.schedule({ try { upload(app) } catch (e: Exception) {} }, 300, TimeUnit.MILLISECONDS)
    }

    /** null — жіберетін ештеңе жоқ не тізім өзгермеген */
    fun body(ctx: Context): JSONObject? {
        val key = sp(ctx).getString("push_key", ""); val token = sp(ctx).getString("push_token", "")
        if (key.isNullOrEmpty() || token.isNullOrEmpty()) return null
        val times = Due.waiting(ctx)
        if (sp(ctx).getString("push_sent", "") == token + times) return null
        return JSONObject().put("op", "due").put("key", key).put("token", token).put("times", JSONArray(times))
    }

    fun upload(ctx: Context) { synchronized(net) { post(ctx, body(ctx) ?: return) } }

    private fun post(ctx: Context, b: JSONObject) {
        val c = URL(API).openConnection() as HttpURLConnection
        try {
            c.connectTimeout = 5000; c.readTimeout = 5000; c.requestMethod = "POST"; c.doOutput = true
            c.setRequestProperty("Content-Type", "application/json")
            c.outputStream.use { it.write(b.toString().toByteArray()) }
            val times = b.getJSONArray("times").let { a -> (0 until a.length()).map { a.getLong(it) } }
            when (c.responseCode) {
                200 -> sp(ctx).edit().putString("push_sent", b.getString("token") + times).apply()
                // Сервер бұл құрылғыны білмейді: хаб келесі ашылғанда қайта тіркейді
                401 -> sp(ctx).edit().remove("push_key").remove("push_sent").apply()
            }
        } finally { c.disconnect() }
    }

    /** Белгі келді */
    fun received(ctx: Context) {
        sp(ctx).edit().putLong("push_at", System.currentTimeMillis()).apply()
        Wake.pushed(ctx)
    }

    fun health(ctx: Context, o: JSONObject): JSONObject =
        o.put("push", ready(ctx) && !sp(ctx).getString("push_sent", "").isNullOrEmpty()).put("pushAt", sp(ctx).getLong("push_at", 0))
}

class PushService : FirebaseMessagingService() {
    override fun onNewToken(token: String) { try { Push.token(applicationContext, token) } catch (e: Exception) {} }
    override fun onMessageReceived(m: RemoteMessage) { try { Push.received(applicationContext) } catch (e: Exception) {} }
}
