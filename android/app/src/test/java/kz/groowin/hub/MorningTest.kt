package kz.groowin.hub

import android.app.NotificationManager
import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

/** Таңғы шолу: бүгінгі істің бәрі кіре ме, қайталанбай ма, желі жоқта ауа райы қордан алына ма */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class MorningTest {
    private val ctx: Context get() = RuntimeEnvironment.getApplication()
    private val sp get() = ctx.getSharedPreferences("groowin", Context.MODE_PRIVATE)
    private val nm get() = shadowOf(ctx.getSystemService(NotificationManager::class.java))
    private val cal0 = Today.calendar
    private val load0 = Morning.load
    private fun day(n: Int) = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Calendar.getInstance().apply { add(Calendar.DAY_OF_YEAR, n) }.timeInMillis)
    private fun at(n: Int, hm: String) = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).parse(day(n) + " " + hm)!!.time
    private fun put(k: String, v: Any) = sp.edit().putString(k, v.toString()).commit()
    private fun daily() = JSONObject().put("daily", JSONObject()
        .put("time", JSONArray((0..3).map(::day))).put("weather_code", JSONArray(listOf(71, 0, 0, 0)))
        .put("temperature_2m_max", JSONArray(listOf(-11.0, 1.0, 1.0, 1.0))).put("temperature_2m_min", JSONArray(listOf(-18.0, 0.0, 0.0, 0.0)))
        .put("precipitation_probability_max", JSONArray(listOf(80, 0, 0, 0))).put("wind_speed_10m_max", JSONArray(listOf(20.0, 1.0, 1.0, 1.0)))).toString()
    private fun inbox() = JSONArray(Inbox.raw(ctx)).getJSONObject(0).getString("text")

    @Before fun start() { Today.calendar = { "{}" }; Morning.load = { throw java.io.IOException("желі жоқ") }; Morning.setOn(ctx, true); Evening.set(ctx, false, 21, 0) }
    @After fun back() { Today.calendar = cal0; Morning.load = load0 }

    @Test fun everySourceOnceSortedByTime() {
        put("plan", JSONArray().put(JSONObject().put("task", "Есеп тапсыру").put("due", day(0))).put(JSONObject().put("task", "Ескі").put("due", day(-2))).put(JSONObject().put("task", "Ертеңгі").put("due", day(1))))
        fun al(id: String, n: Int, hm: String, t: String) = JSONObject().put("id", id).put("at", at(n, hm)).put("title", t)
        put("alarms", JSONArray().put(al("m1", 0, "14:30", "Дәрігерге бару")).put(al("m2", 1, "15:00", "Ертең")).put(al("en-1", 0, "19:00", "English"))
            .put(al("ck9", 0, "18:30", "Маэстро")).put(al("ev-a-1", 0, "09:00", "Бүгін 19:30: Концерт")).put(al("ev-b-0", 0, "18:00", "Ертең 12:00: Көрме")))
        put("routines", JSONArray().put(JSONObject().put("kind", "todo").put("title", "Кітап оқу").put("time", "20:00").put("on", true))
            .put(JSONObject().put("kind", "todo").put("title", "Өшірулі").put("time", "07:00").put("on", false)).put(JSONObject().put("kind", "news").put("title", "Жаңалық").put("time", "08:00")))
        Today.calendar = { JSONObject().put("events", JSONArray().put(JSONObject().put("title", "Жиналыс").put("start", day(0) + " 09:30"))
            .put(JSONObject().put("title", "Дәрігерге бару").put("start", day(0) + " 15:00")).put(JSONObject().put("title", "Кейін").put("start", day(1) + " 09:30"))).toString() }
        put("w_day", JSONObject().put("tm", JSONObject().put("m1", "15:00")).put("ck", JSONArray().put(JSONObject().put("at", at(0, "18:30")).put("about", "Концерт")).put(JSONObject().put("at", at(0, "15:15")).put("about", "Ашық сабақ"))).put("open", 4))
        assertEquals(listOf("09:30 Жиналыс", "15:00 Дәрігерге бару", "19:30 Концерт", "20:00 Кітап оқу", " Есеп тапсыру", " Ашық сабақ"), Today.items(ctx, System.currentTimeMillis()).map { it.time + " " + it.title })
        assertEquals("Бүгін: 09:30 Жиналыс; 15:00 Дәрігерге бару; 19:30 Концерт; 20:00 Кітап оқу; Есеп тапсыру және тағы 1. Кешіккені: 1.", Today.line(ctx, System.currentTimeMillis()))
    }

    @Test fun emptyDayIsHonest() {
        assertEquals("Бүгінге белгіленген іс жоқ.", Today.line(ctx, System.currentTimeMillis()))
        put("w_day", "{\"ck\":[],\"open\":3}")
        assertEquals("Бүгінге белгіленген іс жоқ. Мерзімсіз 3 қадам күтіп тұр.", Today.line(ctx, System.currentTimeMillis()))
        Today.calendar = { throw IllegalStateException() }; put("w_day", "бұзық"); put("alarms", "бұзық")
        assertEquals("Бүгінге белгіленген іс жоқ.", Today.line(ctx, System.currentTimeMillis()))
    }

    @Test fun savedForecastWorksOffline() {
        Morning.load = { daily() }; Morning.keep(ctx)
        Morning.load = { throw java.io.IOException() }
        Morning.fire(ctx)
        assertTrue(inbox(), inbox().contains("Орал: қар, -18…-11°"))
        assertFalse(inbox().contains("Қолшатыр"))
        assertEquals(1, nm.allNotifications.size)
        put("w_geo", "{\"lat\":43.2,\"lon\":76.9,\"city\":\"Алматы\"}")
        assertEquals(null, Morning.weather(sp)) // басқа қаланың болжамын көрсетпейді
    }

    @Test fun weatherIsAddedLaterOnce() {
        Morning.fire(ctx)
        assertFalse(inbox().contains("🌤"))
        var n = 0; Morning.load = { n++; daily() }
        Morning.more(ctx); Morning.more(ctx)
        assertTrue(inbox().contains("🌤 Орал")); assertEquals(1, n)
        assertEquals(1, JSONArray(Inbox.raw(ctx)).length()); assertEquals(1, nm.allNotifications.size)
    }

    @Test fun dismissedMorningDoesNotComeBack() {
        Morning.fire(ctx)
        ctx.getSystemService(NotificationManager::class.java).cancel(9103)
        Morning.load = { daily() }; Morning.more(ctx)
        assertEquals(0, nm.allNotifications.size); assertTrue(inbox().contains("🌤"))
    }
}
