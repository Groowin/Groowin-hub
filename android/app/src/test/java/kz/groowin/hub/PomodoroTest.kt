package kz.groowin.hub

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Looper
import android.widget.FrameLayout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowAlarmManager

/** Помодороның толық жолы: виджет батырмасы → жұмыс → үзіліс → кешіккен дабыл → тоқтату */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class PomodoroTest {
    private val ctx: Context get() = RuntimeEnvironment.getApplication()
    private fun prefs() = ctx.getSharedPreferences("groowin", Context.MODE_PRIVATE)
    private fun alarms() = shadowOf(ctx.getSystemService(AlarmManager::class.java)).scheduledAlarms
    private fun minutesLeft() = (Pomodoro.end(ctx) - System.currentTimeMillis() + 30_000L) / 60_000L

    /** Виджет өзі жасаған батырма (PendingIntent) арқылы басамыз */
    private fun tapWidget() {
        HubWidget.render(ctx, HubWidget.data(ctx), HubWidget.Size.FULL).apply(ctx, FrameLayout(ctx))
        val pi = PendingIntent.getBroadcast(
            ctx, 9203, Intent(ctx, PomoReceiver::class.java).setAction(Pomodoro.ACTION_TOGGLE),
            PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
        )
        assertNotNull("виджетте помодоро батырмасы жоқ", pi)
        pi!!.send()
        shadowOf(Looper.getMainLooper()).idle()
    }

    /** Дабыл келді (әрекетсіз Intent) */
    private fun alarmFires() = PomoReceiver().onReceive(ctx, Intent(ctx, PomoReceiver::class.java))

    @Before
    fun clean() {
        prefs().edit().clear().apply()
        ShadowAlarmManager.setCanScheduleExactAlarms(true)
    }

    @Test
    fun fullCycle() {
        tapWidget()
        assertEquals("work", Pomodoro.phase(ctx))
        assertEquals(25L, minutesLeft())
        assertEquals(1, alarms().size)
        assertEquals(Pomodoro.end(ctx), alarms()[0].triggerAtTime)

        alarmFires()
        assertEquals("break", Pomodoro.phase(ctx))
        assertEquals(5L, minutesLeft())
        assertEquals(1, Pomodoro.count(ctx))

        alarmFires()
        assertEquals("work", Pomodoro.phase(ctx))
        assertEquals(25L, minutesLeft())

        tapWidget()
        assertEquals("idle", Pomodoro.phase(ctx))
        assertTrue("тоқтатқанда дабыл өшуі керек", alarms().isEmpty())
    }

    @Test
    fun lateAlarmAdvancesExactlyOnePhase() {
        tapWidget()
        prefs().edit().putLong("pomo_end", System.currentTimeMillis() - 90 * 60_000L).apply()
        Pomodoro.sync(ctx)
        assertEquals("break", Pomodoro.phase(ctx))
        assertEquals(1, Pomodoro.count(ctx))
        Pomodoro.sync(ctx)
        assertEquals("break", Pomodoro.phase(ctx))
    }

    @Test
    fun fourthWorkGivesLongBreak() {
        tapWidget()
        repeat(3) { alarmFires(); alarmFires() }
        alarmFires()
        assertEquals("break", Pomodoro.phase(ctx))
        assertEquals(4, Pomodoro.count(ctx))
        assertEquals(15L, minutesLeft())
    }
}
