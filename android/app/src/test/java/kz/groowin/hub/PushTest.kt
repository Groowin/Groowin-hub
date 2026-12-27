package kz.groowin.hub

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** Google белгісі: ұсталып қалған дабылды шығара ма, екі рет шықпай ма, өшірілгені шықпай ма, серверге тек уақыт кете ме */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class PushTest {
    private val ctx: Context get() = RuntimeEnvironment.getApplication()
    private val sp get() = ctx.getSharedPreferences("groowin", Context.MODE_PRIVATE)
    private val nm get() = shadowOf(ctx.getSystemService(NotificationManager::class.java))
    private val now get() = System.currentTimeMillis()
    private fun states() = Due.logs(ctx).let { a -> (0 until a.length()).map { a.getJSONObject(it).getString("s") } }
    private fun due(key: String, at: Long) { sp.edit().putString("due", JSONObject(sp.getString("due", "{}")!!).put(key, at).toString()).commit() }

    @Before fun quietOthers() { Morning.setOn(ctx, false); Evening.set(ctx, false, 21, 0) }

    private fun alarm(id: String, ago: Long): Long {
        Alarms.set(ctx, JSONObject().put("id", id).put("title", "Ағылшын").put("text", "Құпия мәтін").put("at", now + 60_000).toString())
        val at = now - ago
        sp.edit().putString("alarms", JSONArray(sp.getString("alarms", "[]")).apply { getJSONObject(length() - 1).put("at", at) }.toString()).commit()
        due("a:$id", at)
        return at
    }

    @Test fun heldAlarmRingsOnceOnPush() {
        val at = alarm("test", 9_000)
        Push.received(ctx); Push.received(ctx)
        AlarmReceiver().onReceive(ctx, Intent(Alarms.ACTION).putExtra("id", "test").putExtra("at", at))
        assertEquals(1, nm.allNotifications.size)
        assertEquals(listOf("push"), states())
        assertTrue(JSONObject(Wake.health(ctx)).getLong("pushAt") > 0)
    }

    @Test fun pushAfterNormalAlarmIsSilent() {
        val at = alarm("m1", 9_000)
        AlarmReceiver().onReceive(ctx, Intent(Alarms.ACTION).putExtra("id", "m1").putExtra("at", at))
        Push.received(ctx)
        assertEquals(1, nm.allNotifications.size); assertEquals(listOf("ok"), states())
    }

    @Test fun cancelledReminderStaysSilent() {
        alarm("m1", 9_000); Alarms.cancel(ctx, "m1")
        Push.received(ctx)
        assertEquals(0, nm.allNotifications.size); assertEquals(0, states().size)
    }

    @Test fun futureReminderIsNotRungEarly() {
        Alarms.set(ctx, JSONObject().put("id", "f").put("title", "Т").put("at", now + 3600_000).toString())
        Push.received(ctx)
        assertEquals(0, nm.allNotifications.size)
    }

    @Test fun slowPhoneClockStillRings() {
        alarm("m1", -10_000)
        Push.received(ctx)
        assertEquals(1, nm.allNotifications.size)
    }

    @Test fun blockedIsLoggedAsBlocked() {
        nm.setNotificationsEnabled(false)
        alarm("m1", 9_000); Push.received(ctx)
        assertEquals(listOf("block"), states())
    }

    /** Телефон 08:00 дабылын ұстап қалып, кейін белгісі ертеңге ауысқан күйде берген: бұрын «ok» деп жазылатын */
    @Test fun heldAlarmWithTomorrowsMarkIsNotCountedAsDelivered() {
        val tomorrow = now + 20 * 3600_000L
        due("plan", tomorrow)
        ReminderReceiver().onReceive(ctx, Intent().putExtra("at", tomorrow))
        assertEquals(0, states().size)
        assertTrue(JSONObject(sp.getString("due", "{}")!!).getLong("plan") > now)
    }

    @Test fun onlyTimesLeaveThePhone() {
        assertNull(Push.body(ctx))
        val at = now + 3600_000
        Alarms.set(ctx, JSONObject().put("id", "m1").put("title", "Аты").put("text", "Құпия мәтін").put("at", at).toString())
        alarm("old", 3600_000)
        Push.setKey(ctx, "қате"); assertFalse(Push.ready(ctx))
        sp.edit().putString("push_key", "a".repeat(64)).putString("push_token", "tok").commit()
        val b = Push.body(ctx)!!
        assertEquals(setOf("op", "key", "token", "times"), b.keys().asSequence().toSet())
        assertEquals("[$at]", b.getJSONArray("times").toString())
        sp.edit().putString("push_sent", "tok" + listOf(at)).commit()
        assertNull("өзгермесе, қайта жіберілмейді", Push.body(ctx))
    }
}
