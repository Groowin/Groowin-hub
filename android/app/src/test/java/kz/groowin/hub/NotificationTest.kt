package kz.groowin.hub

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** Хабарламаны басқанда қолданбаның дұрыс жері ашыла ма */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class NotificationTest {
    private val ctx: Context get() = RuntimeEnvironment.getApplication()
    private val id = "11111111-2222-4333-8444-555555555555"
    private fun shown() = shadowOf(ctx.getSystemService(NotificationManager::class.java)).allNotifications

    private fun assertOpensJob() {
        val n = shown().single()
        assertNotNull("хабарламаға әрекет байланбаған", n.contentIntent)
        val i = shadowOf(n.contentIntent).savedIntent
        assertEquals("job=$id", i.data?.fragment)
        assertEquals(MainActivity::class.java.name, i.component?.className)
    }

    @Test
    fun progressAndDoneOpenTheJob() {
        Jobs.watch(ctx, id, "device-token-1234567890", "Сұрақ")
        assertOpensJob()
        Jobs.done(ctx, id, "Сұрақ")
        assertOpensJob()
    }

    @Test
    fun pomodoroOpensApp() {
        Pomodoro.toggle(ctx)
        PomoReceiver().onReceive(ctx, Intent(ctx, PomoReceiver::class.java))
        assertNotNull(shown().single().contentIntent)
    }
}
