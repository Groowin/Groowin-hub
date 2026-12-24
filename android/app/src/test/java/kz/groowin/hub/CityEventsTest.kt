package kz.groowin.hub

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.util.Calendar

/** Жұма күнгі шолуда демалыс шаралары: тек сенбі-жексенбі, әр түрінен біреу, қате болса үндемейді */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class CityEventsTest {
    private val sp get() = RuntimeEnvironment.getApplication().getSharedPreferences("groowin", Context.MODE_PRIVATE)
    private val old = CityEvents.load
    private val fri = Calendar.getInstance().apply { set(2027, Calendar.JANUARY, 1, 6, 10) } // жұма, 2-3 қаңтар — демалыс
    private fun ev(id: String, cat: String, day: String, time: String = "19:00", own: Boolean = false) =
        JSONObject().put("id", id).put("cat", cat).put("title", "Шара $id").put("day", day).put("time", time).put("own", own)
    private fun page(vararg e: JSONObject) = JSONObject().put("items", JSONArray(e.toList())).toString()

    @After fun back() { CityEvents.load = old }

    @Test
    fun onlyWeekendOnePerKindOwnFirst() {
        val s = CityEvents.pick(page(ev("a", "concert", "2027-01-01"), ev("b", "tour", "2027-01-02"), ev("c", "concert", "2027-01-02"), ev("d", "concert", "2027-01-03"),
            ev("e", "theatre", "2027-01-03", ""), ev("f", "standup", "2027-01-02"), ev("m1", "other", "2027-01-03", "12:00", true), ev("h", "holiday", "2027-01-02")), fri)!!
        assertEquals("🎟 Демалыста: Шара m1 (жексенбі 12:00); Шара c (сенбі 19:00); Шара e (жексенбі)", s)
        assertNull(CityEvents.pick(page(ev("a", "concert", "2027-01-05")), fri))
    }

    @Test
    fun cityAndFailures() {
        var asked = ""
        CityEvents.load = { asked = it; page(ev("c", "concert", "2027-01-02")) }
        sp.edit().putString("w_geo", "{\"city\":\"Астана\"}").apply()
        assertTrue(CityEvents.weekend(sp, fri)!!.contains("Шара c")); assertEquals("astana", asked)
        sp.edit().putString("w_evcity", "{\"city\":\"almaty\"}").apply()
        CityEvents.weekend(sp, fri); assertEquals("almaty", asked)
        CityEvents.load = { throw java.io.IOException("x") }
        assertNull(CityEvents.weekend(sp, fri))
        CityEvents.load = { "қате" }
        assertNull(CityEvents.weekend(sp, fri))
    }

    @Test
    fun constitutionDayMoved() {
        assertTrue(Morning.HOLIDAYS.containsKey("03-15")); assertFalse(Morning.HOLIDAYS.containsKey("08-30"))
    }
}
