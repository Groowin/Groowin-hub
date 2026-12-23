package kz.groowin.hub

import android.app.AlarmManager
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.location.Address
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.util.Calendar
import java.util.Locale

/** «Күнделікті»: уақыт есебі, дабылдар, хабарландыру нені ашады */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class RoutinesTest {
    private val ctx: Context get() = RuntimeEnvironment.getApplication()
    private val am get() = shadowOf(ctx.getSystemService(AlarmManager::class.java))
    private val nm get() = shadowOf(ctx.getSystemService(NotificationManager::class.java))

    // 2026-12-21 — дүйсенбі
    private fun t(d: Int, h: Int, m: Int) = Calendar.getInstance().apply { set(2026, Calendar.DECEMBER, d, h, m, 0); set(Calendar.MILLISECOND, 0) }.timeInMillis
    private fun item(id: String, kind: String, time: String, days: List<Int> = (1..7).toList()) =
        JSONObject().put("id", id).put("kind", kind).put("title", "Жұмыс").put("time", time).put("days", JSONArray(days)).put("on", true)

    @Test
    fun nextTime() {
        val work = item("a", "todo", "07:40", listOf(1, 2, 3, 4, 5))
        assertEquals(t(21, 7, 40), Routines.next(work, t(21, 6, 0)))
        assertEquals(t(22, 7, 40), Routines.next(work, t(21, 7, 40)))
        assertEquals("жұмадан кейін дүйсенбі", t(28, 7, 40), Routines.next(work, t(25, 9, 0)))
        assertEquals("алдын ала ескерту", t(21, 7, 25), Routines.next(work.put("before", 15), t(21, 6, 0)))
        assertEquals("түн ортасынан асады", t(21, 23, 55), Routines.next(item("b", "todo", "00:10").put("before", 15), t(21, 12, 0)))
        assertEquals("аптада бір күн", t(28, 8, 0), Routines.next(item("c", "todo", "08:00", listOf(1)), t(21, 8, 0)))
        assertNull(Routines.next(item("d", "todo", "08:00", emptyList()), t(21, 8, 0)))
    }

    @Test
    fun alarmsFollowTheList() {
        val a = item("a", "todo", "07:40"); val b = item("b", "todo", "08:40"); val off = item("c", "todo", "09:00").put("on", false)
        Routines.set(ctx, JSONArray(listOf(a, b, off)).toString())
        assertEquals(2, am.scheduledAlarms.size)
        Routines.set(ctx, JSONArray(listOf(b)).toString())
        assertEquals("өшірілген істің дабылы қалмауы керек", 1, am.scheduledAlarms.size)
        Routines.set(ctx, "[]")
        assertEquals(0, am.scheduledAlarms.size)
        Routines.set(ctx, """[{"id":"x","kind":"evil","time":"08:00"},{"id":"y","kind":"todo","time":"qq"}]""")
        assertEquals("[]", Routines.raw(ctx))
    }

    @Test
    fun routeOpens2gis() {
        val r = item("r", "route", "07:40").put("mode", "bus").put("before", 10).put("to", JSONObject().put("lat", 51.2).put("lon", 51.35).put("name", "Мектеп"))
        Routines.set(ctx, JSONArray(listOf(r)).toString())
        Routines.fire(ctx, "r")
        val n = nm.allNotifications.single()
        // 2GIS орнатылмаған құрылғыда сайты ашылады
        assertEquals("https://2gis.kz/directions/tab/bus/points/%7C51.350000,51.200000", shadowOf(n.contentIntent).savedIntent.dataString)
        assertEquals(1, n.actions.size)
        assertEquals("келесі күнгі дабыл қойылды", 1, am.scheduledAlarms.size)
        // «10 минуттан соң»: хабарландыру жабылады, қосымша дабыл қойылады, күнделіктісі қалады
        RoutineReceiver().onReceive(ctx, shadowOf(n.actions[0].actionIntent).savedIntent)
        assertEquals(0, nm.allNotifications.size)
        assertEquals(2, am.scheduledAlarms.size)
    }

    /** Желі істемесе де «жолға шығу» хабарландыруы келуі керек */
    @Test
    fun routeNotifiesWithoutNetwork() {
        ctx.getSharedPreferences("groowin", Context.MODE_PRIVATE).edit().putString("w_geo", """{"lat":999,"lon":999,"city":"X"}""").apply()
        val old = System.getProperty("https.proxyHost"); val port = System.getProperty("https.proxyPort")
        System.setProperty("https.proxyHost", "127.0.0.1"); System.setProperty("https.proxyPort", "9")
        try {
            val r = item("r", "route", "07:40").put("before", 10).put("to", JSONObject().put("lat", 51.2).put("lon", 51.35))
            Routines.set(ctx, JSONArray(listOf(r, item("w", "weather", "07:00"))).toString())
            Routines.fire(ctx, "r"); Routines.fire(ctx, "w")
            val t = nm.allNotifications.map { it.extras.getCharSequence("android.bigText").toString() }
            assertEquals(2, t.size)
            // Алғашқы хабарландыру дыбыспен шығады (дыбыссызы — тек ауа райы қосылған жаңарту)
            assertTrue(nm.allNotifications.all { it.flags and android.app.Notification.FLAG_ONLY_ALERT_ONCE == 0 })
            assertTrue(t.toString(), t.any { "2GIS" in it && "10 минуттан кейін" in it })
            assertTrue(t.toString(), t.any { "жүктелмеді" in it })
            // Кейінге қалдырылған ескертуде ескі «10 минуттан кейін шығасың» болмайды
            Routines.fire(ctx, "r", false, true)
            assertFalse(nm.allNotifications.any { "минуттан кейін" in it.extras.getCharSequence("android.bigText").toString() })
        } finally {
            if (old == null) System.clearProperty("https.proxyHost") else System.setProperty("https.proxyHost", old)
            if (port == null) System.clearProperty("https.proxyPort") else System.setProperty("https.proxyPort", port)
        }
    }

    @Test
    fun routeUses2gisAppWhenInstalled() {
        val f = android.content.IntentFilter(Intent.ACTION_VIEW).apply { addCategory(Intent.CATEGORY_DEFAULT); addDataScheme("dgis") }
        val c = android.content.ComponentName("ru.dublgis.dgismobile", "ru.dublgis.dgismobile.Main")
        shadowOf(ctx.packageManager).apply { addActivityIfNotPresent(c); addIntentFilterForActivity(c, f) }
        assertEquals("dgis://2gis.ru/routeSearch/rsType/ctx/to/51.350000,51.200000", Routines.routeIntent(ctx, 51.2, 51.35, "bus").dataString)
        assertEquals("dgis://2gis.ru/routeSearch/rsType/pedestrian/to/51.350000,51.200000", Routines.routeIntent(ctx, 51.2, 51.35, "walk").dataString)
    }

    @Test
    fun todoOpensHub() {
        Routines.set(ctx, JSONArray(listOf(item("t", "todo", "21:00").put("text", "20 бет"))).toString())
        Routines.fire(ctx, "t")
        val i = shadowOf(nm.allNotifications.single().contentIntent).savedIntent
        // Мәтіні қоңырау ішінде ашылады
        assertTrue(i.data?.fragment.orEmpty().startsWith("inbox=n"))
        assertEquals(MainActivity::class.java.name, i.component?.className)
        // Маэстро өзі дайындайтын іс бірден басталады
        Routines.set(ctx, JSONArray(listOf(item("g", "todo", "21:00").put("go", JSONObject().put("t", "say").put("v", "x")))).toString())
        Routines.fire(ctx, "g")
        assertTrue(nm.allNotifications.any { shadowOf(it.contentIntent).savedIntent.data?.fragment == "routine=g" })
    }

    @Test
    fun newsFeed() {
        val xml = """<?xml version="1.0" encoding="UTF-8"?><rss><channel><title>Google News</title><link>https://news.google.com</link>
            <item><title>Оралда жаңа мектеп ашылды - Inform.kz</title><link>https://news.google.com/a</link><source url="https://inform.kz">Inform.kz</source></item>
            <item><title>Қате сілтеме</title><link>javascript:alert(1)</link></item></channel></rss>"""
        val l = Routines.parseNews(xml.byteInputStream())
        assertEquals(1, l.size)
        assertEquals("Оралда жаңа мектеп ашылды", l[0].getString("t"))
        assertEquals("Inform.kz", l[0].getString("s"))
        assertTrue(Routines.newsUrl("Орал").contains(java.net.URLEncoder.encode("Уральск", "UTF-8")))
    }

    @Test
    fun cityAloneIsNotAnAddress() {
        val city = Address(Locale.US).apply { locality = "Уральск"; featureName = "Уральск" }
        val street = Address(Locale.US).apply { locality = "Уральск"; thoroughfare = "улица Ескалиева"; featureName = "107" }
        assertFalse(Places.precise(city))
        assertTrue(Places.precise(street))
    }
}
