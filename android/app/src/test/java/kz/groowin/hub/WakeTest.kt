package kz.groowin.hub

import android.app.AlarmManager
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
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
import java.util.TimeZone

/** Келмей қалған хабарлама табыла ма, екі рет шықпай ма, қоңырауға түсе ме, белдеу ауысқанда уақыты дұрыс па */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class WakeTest {
    private val ctx: Context get() = RuntimeEnvironment.getApplication()
    private val sp get() = ctx.getSharedPreferences("groowin", Context.MODE_PRIVATE)
    private val nm get() = shadowOf(ctx.getSystemService(NotificationManager::class.java))
    private val am get() = shadowOf(ctx.getSystemService(AlarmManager::class.java))
    private val zone = TimeZone.getDefault()
    private val now get() = System.currentTimeMillis()
    private fun box() = JSONArray(Inbox.raw(ctx)).let { a -> (0 until a.length()).map { a.getJSONObject(it) } }
    private fun states() = Due.logs(ctx).let { a -> (0 until a.length()).map { a.getJSONObject(it).getString("s") } }
    private fun late(key: String, at: Long) { sp.edit().putString("due", JSONObject(sp.getString("due", "{}")!!).put(key, at).toString()).commit() }

    /** Өз ескерткішінен басқасы араласпасын; түн ортасына жақын сәтте «кеше» болып кетпеуі үшін ескерткішпен тексереміз */
    @Before fun quietOthers() { Morning.setOn(ctx, false); Evening.set(ctx, false, 21, 0) }
    @After fun back() = TimeZone.setDefault(zone)

    private fun missedAlarm(ago: Long): Long {
        Alarms.set(ctx, JSONObject().put("id", "m1").put("title", "Ағылшын").put("text", "Дайындал").put("at", now + 60_000).toString())
        val at = now - ago
        sp.edit().putString("alarms", JSONArray(sp.getString("alarms", "[]")).apply { getJSONObject(0).put("at", at) }.toString()).commit()
        late("a:m1", at)
        return at
    }

    @Test fun missedIsDeliveredOnceFromBackground() {
        val at = missedAlarm(10 * 60_000L)
        Wake.run(ctx, false); Wake.run(ctx, false)
        AlarmReceiver().onReceive(ctx, Intent(Alarms.ACTION).putExtra("id", "m1").putExtra("at", at))
        assertEquals(1, nm.allNotifications.size)
        assertEquals(1, box().size)
        assertEquals("Дайындал", box()[0].getString("text"))
        assertEquals(listOf("miss"), states())
        val link = shadowOf(nm.allNotifications.single().contentIntent).savedIntent.data?.fragment
        assertEquals("inbox=" + box()[0].getString("id"), link)
    }

    @Test fun openingTheHubIsSilent() {
        missedAlarm(10 * 60_000L)
        Wake.run(ctx, true)
        assertEquals(0, nm.allNotifications.size); assertEquals(1, box().size)
    }

    @Test fun oldMissDoesNotRing() {
        missedAlarm(5 * 3600_000L)
        Wake.run(ctx, false)
        assertEquals(0, nm.allNotifications.size); assertEquals(1, box().size)
    }

    @Test fun justDueIsLeftToTheAlarm() {
        val at = missedAlarm(20_000L)
        Wake.run(ctx, false)
        assertEquals(0, nm.allNotifications.size)
        AlarmReceiver().onReceive(ctx, Intent(Alarms.ACTION).putExtra("id", "m1").putExtra("at", at))
        assertEquals(1, nm.allNotifications.size); assertEquals(listOf("ok"), states())
    }

    @Test fun firstRunAfterUpdateDoesNotFlood() {
        sp.edit().putString("alarms", """[{"id":"old","title":"Ескі","at":${now - 3600_000}}]""").commit()
        Wake.run(ctx, false)
        assertEquals(0, nm.allNotifications.size); assertEquals(0, box().size)
    }

    @Test fun clockOrUpdateEventsNeverFireMorning() {
        Morning.setOn(ctx, true)
        listOf(Intent.ACTION_TIME_CHANGED, Intent.ACTION_TIMEZONE_CHANGED, Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED).forEach {
            ReminderReceiver().onReceive(ctx, Intent(it)); MorningReceiver().onReceive(ctx, Intent(it))
        }
        Thread.sleep(300)
        assertEquals(0, nm.allNotifications.size); assertEquals(0, box().size)
    }

    @Test fun changingTheTimeDoesNotFire() {
        val c = Calendar.getInstance()
        Morning.setOn(ctx, true); Morning.setTime(ctx, c.get(Calendar.HOUR_OF_DAY), c.get(Calendar.MINUTE))
        Wake.run(ctx, false)
        assertEquals(0, box().size)
        assertTrue(JSONObject(sp.getString("due", "{}")!!).getLong("morning") > now)
    }

    @Test fun morningGoesToTheBellAndIsToldOnce() {
        Morning.setOn(ctx, true)
        Morning.fire(ctx); Morning.fire(ctx)
        assertEquals(1, box().size)
        assertTrue(box()[0].getString("title").startsWith("Қайырлы таң"))
        assertEquals("inbox=" + box()[0].getString("id"), shadowOf(nm.allNotifications.single().contentIntent).savedIntent.data?.fragment)
    }

    @Test fun blockedNotificationsStillReachTheBell() {
        nm.setNotificationsEnabled(false)
        Morning.setOn(ctx, true); Morning.fire(ctx)
        assertEquals(0, nm.allNotifications.size); assertEquals(1, box().size)
        assertFalse(JSONObject(Wake.health(ctx)).getBoolean("notif"))
    }

    @Test fun englishKeepsGoingEveryWeek() {
        val at = now + 60_000
        Alarms.set(ctx, JSONObject().put("id", "en-3").put("title", "Groowin English").put("text", "5 минут").put("every", 7).put("at", at).toString())
        sp.edit().putString("alarms", JSONArray(sp.getString("alarms", "[]")).apply { getJSONObject(0).put("at", at - 120_000) }.toString()).commit()
        late("a:en-3", at - 120_000)
        AlarmReceiver().onReceive(ctx, Intent(Alarms.ACTION).putExtra("id", "en-3").putExtra("at", at - 120_000))
        val next = am.scheduledAlarms.single().triggerAtTime
        assertTrue("бір аптадан кейін: ${next - at}", next - at in 6 * 86_400_000L..8 * 86_400_000L)
        assertEquals("english/", box().single().getString("go"))
    }

    @Test fun textTimeFollowsTheZone() {
        TimeZone.setDefault(TimeZone.getTimeZone("Asia/Oral"))
        val f = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US)
        val day = f.format(now + 2 * 86_400_000L).take(10) + " 18:00"
        Alarms.set(ctx, JSONObject().put("id", "z").put("title", "Т").put("at", day).toString())
        val oral = am.scheduledAlarms.single().triggerAtTime
        val utc = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC") }
        assertEquals("Оралдағы 18:00 = UTC 13:00", day.take(10) + " 13:00", utc.format(oral))
        TimeZone.setDefault(TimeZone.getTimeZone("Europe/Istanbul"))
        Alarms.scheduleAll(ctx)
        assertEquals(day.take(10) + " 15:00", utc.format(am.scheduledAlarms.single().triggerAtTime))
        assertEquals(180, JSONObject(Wake.health(ctx)).getInt("tzMin"))
    }

    @Test fun sameListKeepsRoutineAlarm() {
        val list = """[{"id":"t","kind":"todo","title":"Іс","time":"08:00","on":true}]"""
        Routines.set(ctx, list)
        val due = now - 5 * 60_000
        late("r:t", due)
        Wake.run(ctx, false); Routines.set(ctx, list)
        assertEquals(1, nm.allNotifications.size); assertEquals("Іс", box().single().getString("title"))
        assertTrue(JSONObject(sp.getString("due", "{}")!!).getLong("r:t") > now)
    }

    /** Жаңа ғана өтіп, әлі жетпеген дабылдың белгісі ауыспауы керек: әйтпесе бүгінгісі де, келесісі де жоғалады */
    @Test fun waitingAlarmKeepsItsOwnTime() {
        Routines.set(ctx, """[{"id":"t","kind":"todo","title":"Іс","time":"08:00","on":true}]""")
        Alarms.set(ctx, JSONObject().put("id", "en-3").put("title", "Groowin English").put("text", "5 минут").put("at", now + 60_000).toString())
        val old = now - 20_000
        // Дабылдарды өткен уақытпен қойып, «бірақ жетпеді» күйін жасаймыз
        am.scheduledAlarms.map { shadowOf(it.operation) }.forEach { it.savedIntent.putExtra("at", old) }
        sp.edit().putString("alarms", JSONArray(sp.getString("alarms", "[]")).apply { getJSONObject(0).put("at", old) }.toString()).commit()
        late("r:t", old); late("a:en-3", old)
        val waiting = am.scheduledAlarms.map { it.operation }
        Wake.run(ctx, false)
        assertEquals(0, nm.allNotifications.size)
        val sent = waiting.map { shadowOf(it).savedIntent }.filter { it.action == Routines.ACTION || it.action == Alarms.ACTION }
        assertEquals(2, sent.size)
        sent.forEach { assertEquals(old, it.getLongExtra("at", 0)) }
        sent.map { Intent(it) }.forEach { if (it.action == Alarms.ACTION) AlarmReceiver().onReceive(ctx, it) else RoutineReceiver().onReceive(ctx, it) }
        for (i in 1..50) if (nm.allNotifications.size < 2) Thread.sleep(50)
        assertEquals(2, nm.allNotifications.size); assertEquals(2, box().size)
        val due = JSONObject(sp.getString("due", "{}")!!); val done = JSONObject(sp.getString("done", "{}")!!)
        for (k in listOf("r:t", "a:en-3")) { assertTrue(k, due.getLong(k) > now); assertEquals("$k: келесісі әлі жұмсалмаған", old, done.getLong(k)) }
        assertEquals("келесі дабылдар қойылды", 2, am.scheduledAlarms.count { shadowOf(it.operation).savedIntent.action in listOf(Routines.ACTION, Alarms.ACTION) && it.triggerAtTime > now })
    }

    @Test fun mutedChannelIsNotCountedAsDelivered() {
        missedAlarm(20_000L)
        ctx.getSystemService(NotificationManager::class.java).createNotificationChannel(android.app.NotificationChannel(Alarms.CH, "x", NotificationManager.IMPORTANCE_NONE))
        AlarmReceiver().onReceive(ctx, Intent(Alarms.ACTION).putExtra("id", "m1").putExtra("at", JSONObject(sp.getString("due", "{}")!!).getLong("a:m1")))
        assertEquals(listOf("block"), states()); assertEquals(1, box().size)
    }
}
