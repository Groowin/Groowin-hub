package kz.groowin.hub

import android.accounts.Account
import android.app.Activity
import android.content.ContentResolver
import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.content.pm.PackageManager
import android.provider.CalendarContract
import android.webkit.WebView
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

/**
 * Маэстро ұсынған оқиғаны телефон күнтізбесіне тікелей жазу (Google аккаунты болса, Google Calendar-мен синхрондалады).
 * Google тексеруі керек емес: Android өзі «Күнтізбеге рұқсат» сұрайды.
 * Нәтиже: window.__cal(id, ok, мәтін)
 */
object CalendarAdd {
    const val REQ = 77
    private var pending: String? = null

    fun request(a: Activity, web: WebView, json: String) {
        val need = arrayOf("android.permission.READ_CALENDAR", "android.permission.WRITE_CALENDAR")
        if (need.all { a.checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }) insert(a, web, json)
        else { pending = json; a.requestPermissions(need, REQ) }
    }

    fun onPermission(a: Activity, web: WebView, granted: Boolean) {
        val json = pending ?: return
        pending = null
        if (granted) insert(a, web, json)
        else reply(web, JSONObject(json).optString("id"), false, "Күнтізбеге рұқсат берілмеді")
    }

    private fun reply(web: WebView, id: String, ok: Boolean, text: String, eid: Long = -1, start: Long = 0) {
        val q = JSONObject.quote(text)
        web.post { web.evaluateJavascript("window.__cal && window.__cal(${JSONObject.quote(id)}, $ok, $q, $eid, $start)", null) }
    }

    private class Cal(val id: Long, val name: String, val account: String, val type: String)

    private fun calendar(a: Context): Cal? {
        val proj = arrayOf(
            CalendarContract.Calendars._ID, CalendarContract.Calendars.ACCOUNT_TYPE,
            CalendarContract.Calendars.IS_PRIMARY, CalendarContract.Calendars.CALENDAR_DISPLAY_NAME,
            CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL, CalendarContract.Calendars.VISIBLE,
            CalendarContract.Calendars.ACCOUNT_NAME, CalendarContract.Calendars.SYNC_EVENTS,
        )
        var best: Cal? = null
        var score = -1
        a.contentResolver.query(CalendarContract.Calendars.CONTENT_URI, proj, null, null, null)?.use { c ->
            while (c.moveToNext()) {
                if (c.getInt(4) < CalendarContract.Calendars.CAL_ACCESS_CONTRIBUTOR || c.getInt(5) != 1) continue
                val name = c.getString(3) ?: ""
                val acc = c.getString(6) ?: ""
                // Google негізгі күнтізбесі: аты аккаунт атымен бірдей
                val s = (if (c.getString(1) == "com.google") 4 else 0) + (if (c.getInt(2) == 1 || name == acc) 2 else 0) + (if (c.getInt(7) == 1) 1 else 0)
                if (s > score) { score = s; best = Cal(c.getLong(0), name.ifEmpty { "Күнтізбе" }, acc, c.getString(1) ?: "") }
            }
        }
        return best
    }

    private fun granted(a: Context) = a.checkSelfPermission("android.permission.READ_CALENDAR") == PackageManager.PERMISSION_GRANTED

    /** Google-ға бірден жіберу: синхронды қолмен іске қосамыз (Xiaomi т.б. әйтпесе кешіктіреді) */
    private fun syncNow(cal: Cal) {
        if (cal.account.isEmpty() || cal.type.isEmpty() || cal.type == CalendarContract.ACCOUNT_TYPE_LOCAL) return
        try {
            val b = Bundle()
            b.putBoolean(ContentResolver.SYNC_EXTRAS_MANUAL, true)
            b.putBoolean(ContentResolver.SYNC_EXTRAS_EXPEDITED, true)
            ContentResolver.requestSync(Account(cal.account, cal.type), CalendarContract.AUTHORITY, b)
        } catch (_: Exception) {}
    }

    /** Оқиғаны телефонның күнтізбе қосымшасында ашу */
    fun open(a: Activity, eid: Long, start: Long) {
        try {
            val i = Intent(Intent.ACTION_VIEW, ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, eid))
            if (start > 0) i.putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, start)
            a.startActivity(i)
        } catch (_: Exception) {
            try { a.startActivity(Intent(Intent.ACTION_VIEW, CalendarContract.CONTENT_URI.buildUpon().appendPath("time").appendPath(start.toString()).build())) } catch (_: Exception) {}
        }
    }

    /** Маэстро үшін: алдағы/өткен күндердегі оқиғалар (рұқсат болса ғана, сұрамайды) */
    fun events(a: Context, fromDays: Int, toDays: Int): String {
        if (!granted(a)) return JSONObject().put("perm", false).toString()
        val now = System.currentTimeMillis()
        val b = CalendarContract.Instances.CONTENT_URI.buildUpon()
        ContentUris.appendId(b, now + fromDays.coerceIn(-30, 0) * 86_400_000L)
        ContentUris.appendId(b, now + toDays.coerceIn(1, 60) * 86_400_000L)
        val out = JSONArray()
        val f = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US)
        try {
            a.contentResolver.query(b.build(), arrayOf(
                CalendarContract.Instances.TITLE, CalendarContract.Instances.BEGIN, CalendarContract.Instances.END,
                CalendarContract.Instances.ALL_DAY, CalendarContract.Instances.CALENDAR_DISPLAY_NAME, CalendarContract.Instances.EVENT_ID,
            ), null, null, CalendarContract.Instances.BEGIN + " ASC")?.use { c ->
                while (c.moveToNext() && out.length() < 60) {
                    val allDay = c.getInt(3) == 1
                    val fmt = if (allDay) SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC") } else f
                    out.put(JSONObject().put("title", c.getString(0) ?: "").put("start", fmt.format(c.getLong(1)))
                        .put("end", if (allDay) "" else f.format(c.getLong(2))).put("allDay", allDay)
                        .put("calendar", c.getString(4) ?: "").put("id", c.getLong(5)))
                }
            }
        } catch (e: Exception) { return JSONObject().put("error", e.message ?: "қате").toString() }
        return JSONObject().put("perm", true).put("events", out).toString()
    }

    private fun insert(a: Activity, web: WebView, json: String) {
        val o = JSONObject(json)
        val id = o.optString("id")
        try {
            val cal = calendar(a) ?: return reply(web, id, false, "Телефонда жазуға болатын күнтізбе табылмады")
            val date = o.optString("date")
            val time = o.optString("time")
            val v = ContentValues()
            v.put(CalendarContract.Events.CALENDAR_ID, cal.id)
            v.put(CalendarContract.Events.TITLE, o.optString("title").take(200))
            if (o.optString("note").isNotEmpty()) v.put(CalendarContract.Events.DESCRIPTION, o.optString("note").take(2000))
            if (Regex("^\\d{1,2}:\\d{2}$").matches(time)) {
                val f = SimpleDateFormat("yyyy-MM-dd H:mm", Locale.US)
                val start = f.parse("$date $time")!!.time
                val min = o.optInt("minutes", 45).coerceIn(5, 600)
                v.put(CalendarContract.Events.DTSTART, start)
                v.put(CalendarContract.Events.DTEND, start + min * 60_000L)
                v.put(CalendarContract.Events.EVENT_TIMEZONE, TimeZone.getDefault().id)
            } else {
                val f = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC") }
                val start = f.parse(date)!!.time
                v.put(CalendarContract.Events.DTSTART, start)
                v.put(CalendarContract.Events.DTEND, start + 86_400_000L)
                v.put(CalendarContract.Events.ALL_DAY, 1)
                v.put(CalendarContract.Events.EVENT_TIMEZONE, "UTC")
            }
            val uri = a.contentResolver.insert(CalendarContract.Events.CONTENT_URI, v)
                ?: return reply(web, id, false, "Күнтізбеге жазылмады")
            val eid = uri.lastPathSegment!!.toLong()
            // Шынымен жазылғанын тексереміз
            val start = v.getAsLong(CalendarContract.Events.DTSTART)
            val there = a.contentResolver.query(ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, eid),
                arrayOf(CalendarContract.Events._ID), null, null, null)?.use { it.count > 0 } ?: false
            if (!there) return reply(web, id, false, "Күнтізбеге жазылмады (телефон қабылдамады)")
            val remind = o.optInt("remind", -1)
            if (remind >= 0) {
                val r = ContentValues()
                r.put(CalendarContract.Reminders.EVENT_ID, eid)
                r.put(CalendarContract.Reminders.MINUTES, remind.coerceAtMost(10080))
                r.put(CalendarContract.Reminders.METHOD, CalendarContract.Reminders.METHOD_ALERT)
                a.contentResolver.insert(CalendarContract.Reminders.CONTENT_URI, r)
            }
            syncNow(cal)
            reply(web, id, true, cal.name, eid, start)
        } catch (e: Exception) {
            reply(web, id, false, "Күнтізбе қатесі: " + (e.message ?: "белгісіз"))
        }
    }
}
