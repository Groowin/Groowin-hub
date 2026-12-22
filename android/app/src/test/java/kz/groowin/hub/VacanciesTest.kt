package kz.groowin.hub

import android.app.AlarmManager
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

/** Вакансия күзетшісі: тек жаңасы хабарланады, қате жауап ештеңені бұзбайды */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class VacanciesTest {
    private val ctx: Context get() = RuntimeEnvironment.getApplication()
    private val nm get() = ctx.getSystemService(NotificationManager::class.java)
    private val old = Vacancies.load
    private var answer = ""

    private fun job(id: Int, title: String = "Учитель физики", until: String = "2099-01-05T00:00:00") = JSONObject().put("id", id).put("title", title)
        .put("specialization", JSONObject().put("nameKz", "Физика мұғалімі")).put("salaryStart", 180000).put("salaryEnd", 250000).put("vacancyEndDate", until)
        .put("organization", JSONObject().put("kkName", "\"№$id мектеп\" КММ").put("ruAddress", if (id == 7) "ЗКО, Уральск, Абая 1" else "ЗКО, Аксай"))
    private fun page(vararg j: JSONObject) = JSONObject().put("data", JSONArray(j.toList())).toString()
    private fun watch(q: String = "физик") = JSONArray().put(JSONObject().put("id", "w1").put("kind", "jobs").put("title", "Физика").put("topic", "Физика").put("q", q)
        .put("kato", "270000000").put("city", "Уральск").put("time", "09:00").put("on", true)).toString()
    private fun texts() = shadowOf(nm).allNotifications.map { it.extras.getCharSequence("android.title").toString() + "\n" + it.extras.getCharSequence("android.bigText") }
    private fun fire(test: Boolean = false): List<String> { nm.cancelAll(); Routines.fire(ctx, "w1", !test); return texts() }
    private fun seen() = JSONObject(Vacancies.raw(ctx)).getJSONObject("w1").getJSONArray("seen").length()

    @Before fun set() { Vacancies.load = { _, _ -> if (answer == "!") throw java.io.IOException("x") else answer }; Routines.set(ctx, watch()) }
    @After fun back() { Vacancies.load = old }

    @Test
    fun onlyNewOnesAreReported() {
        answer = page(job(1), job(7))
        val a = fire().single()
        assertTrue(a, "Қазір 2 орын ашық" in a && a.indexOf("№7") < a.indexOf("№1 мектеп") && "180 000–250 000 ₸" in a && "мерзімі 05.01" in a)
        assertTrue("жаңасы жоқ болса, үндемейді", fire().isEmpty())
        answer = page(job(1), job(7), job(9))
        val b = fire().single()
        assertTrue(b, b.startsWith("Жаңа орын: Физика") && "№9 мектеп" in b && "№7" !in b)
        assertTrue(fire().isEmpty())
        // Бос не жартылай жауаптан кейін ескілері «жаңа» болып шықпайды
        answer = page(); assertTrue(fire().isEmpty())
        answer = page(job(1), job(7), job(9)); assertTrue(fire().isEmpty())
    }

    @Test
    fun brokenAnswerKeepsState() {
        val am = shadowOf(ctx.getSystemService(AlarmManager::class.java))
        answer = page(job(1)); fire()
        for (bad in listOf("!", "<html>", "{}")) {
            answer = bad
            assertTrue(fire().isEmpty()); assertEquals(1, seen())
            assertEquals("келесі күнгі + бір реттік қайта тексеру", 2, am.scheduledAlarms.size)
        }
        nm.cancelAll(); answer = "!"
        Routines.fire(ctx, "w1", false, true) // қайта тексеру де құласа, шексіз қайталанбайды
        assertTrue(texts().isEmpty()); assertEquals(2, am.scheduledAlarms.size)
        assertTrue("жауап бермеді" in fire(true).single())
        answer = page(job(1), job(2)); assertTrue("№2" in fire().single())
    }

    @Test
    fun testButtonDoesNotEatNews() {
        answer = page(job(1)); fire(true) // алғашқысы базаны қояды
        answer = page(job(1), job(2))
        assertTrue("№2" in fire(true).single()); assertEquals(1, seen())
        assertTrue("№2" in fire().single()); assertEquals(2, seen())
        assertTrue("Жаңасы жоқ, ашығы 2" in fire(true).single())
    }

    @Test
    fun mutedNotificationsDoNotEatNews() {
        answer = page(job(1)); fire()
        shadowOf(nm).setNotificationsEnabled(false)
        answer = page(job(1), job(2)); fire()
        shadowOf(nm).setNotificationsEnabled(true)
        assertTrue("№2" in fire().single())
    }

    @Test
    fun listEditsKeepOrResetState() {
        answer = page(job(1)); fire()
        Routines.set(ctx, watch()); assertEquals("бет тізімді қайта жазса да сақталады", 1, seen())
        Routines.set(ctx, watch("химия")); answer = page(job(3), job(4))
        assertTrue("басқа пән: жаңа база", "Қазір 2 орын ашық" in fire().single())
        Routines.set(ctx, "[]"); assertFalse("w1" in Vacancies.raw(ctx))
    }

    @Test
    fun filters() {
        val l = Vacancies.parse(page(job(1), job(2, until = "2020-01-01"), job(3, "Заместитель директора по воспитательной работе")), "воспитател", "", "2026-12-22")
        assertEquals(listOf(1L), l.map { it.getLong("id") })
        assertEquals("№1 мектеп, ЗКО, Аксай", l[0].getString("s"))
        assertEquals("https://hr.nobd.edu.kz/#/public/vacancy/1", l[0].getString("u"))
    }
}
