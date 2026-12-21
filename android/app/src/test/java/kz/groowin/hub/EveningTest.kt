package kz.groowin.hub

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class EveningTest {
    private val ctx: Context get() = RuntimeEnvironment.getApplication()
    private fun shown() = shadowOf(ctx.getSystemService(NotificationManager::class.java)).allNotifications
    private fun day(n: Int) = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Calendar.getInstance().apply { add(Calendar.DAY_OF_YEAR, n) }.time)
    private fun put(plan: String, asks: String = "{}") =
        ctx.getSharedPreferences("groowin", Context.MODE_PRIVATE).edit().putString("plan", plan).putString("w_asks", asks).commit()
    private fun fire() = EveningReceiver().onReceive(ctx, Intent(Evening.ACTION))
    private fun link(n: Notification, k: Int) = shadowOf(n.actions[k].actionIntent).savedIntent.data?.fragment

    @Test
    fun silentWhenNothingToAsk() {
        put("""[{"id":"a1","task":"Ертеңгі іс","due":"${day(1)}"},{"id":"a2","task":"Ескі іс","due":"${day(-9)}"}]""")
        fire()
        assertTrue(shown().isEmpty())
    }

    @Test
    fun oneTaskHasYesAndTomorrow() {
        put("""[{"id":"a1","task":"ҚМЖ бітіру","due":"${day(0)}"}]""")
        fire()
        val n = shown().single()
        assertEquals("«ҚМЖ бітіру» бітті ме?", n.extras.getCharSequence(Notification.EXTRA_TEXT).toString())
        assertEquals(listOf("evening=done:a1", "evening=later:a1"), listOf(link(n, 0), link(n, 1)))
        assertEquals("evening", shadowOf(n.contentIntent).savedIntent.data?.fragment)
    }

    @Test
    fun manyItemsTodayFirstPastRemindersOnly() {
        put("""[{"id":"a0","task":"Кешіккен","due":"${day(-1)}"},{"id":"a1","task":"Бүгінгі","due":"${day(0)}"}]""",
            """{"l":[{"id":"m1","title":"Залға бару","at":"${day(0)} 00:00"},{"id":"m2","title":"Ертең","at":"${day(1)} 10:00"}]}""")
        fire()
        assertEquals(listOf("a1", "m1", "a0"), Evening.items(ctx, System.currentTimeMillis()).map { it.id })
        val n = shown().single()
        assertEquals("Бүгінгі 3 ісің қалай болды?", n.extras.getCharSequence(Notification.EXTRA_TITLE).toString())
        assertEquals(1, n.actions.size)
        assertEquals("evening=done:a1,m1,a0", link(n, 0))
    }

    @Test
    fun timeChangesAndTurnsOff() {
        val am = shadowOf(ctx.getSystemService(AlarmManager::class.java))
        Evening.set(ctx, true, 20, 30)
        assertEquals("20:30", Evening.time(ctx))
        val c = Calendar.getInstance().apply { timeInMillis = am.nextScheduledAlarm!!.triggerAtTime }
        assertEquals(listOf(20, 30), listOf(c.get(Calendar.HOUR_OF_DAY), c.get(Calendar.MINUTE)))
        Evening.set(ctx, false, 20, 30)
        assertNull(am.peekNextScheduledAlarm())
        put("""[{"id":"a1","task":"Іс","due":"${day(0)}"}]""")
        fire()
        assertTrue(shown().isEmpty())
    }
}
