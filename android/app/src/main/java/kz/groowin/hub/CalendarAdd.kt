package kz.groowin.hub

import android.app.Activity
import android.content.ContentValues
import android.content.pm.PackageManager
import android.provider.CalendarContract
import android.webkit.WebView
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

    private fun reply(web: WebView, id: String, ok: Boolean, text: String) {
        val q = JSONObject.quote(text)
        web.post { web.evaluateJavascript("window.__cal && window.__cal(${JSONObject.quote(id)}, $ok, $q)", null) }
    }

    private fun calendarId(a: Activity): Pair<Long, String>? {
        val proj = arrayOf(
            CalendarContract.Calendars._ID, CalendarContract.Calendars.ACCOUNT_TYPE,
            CalendarContract.Calendars.IS_PRIMARY, CalendarContract.Calendars.CALENDAR_DISPLAY_NAME,
            CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL, CalendarContract.Calendars.VISIBLE,
        )
        var best: Pair<Long, String>? = null
        var score = -1
        a.contentResolver.query(CalendarContract.Calendars.CONTENT_URI, proj, null, null, null)?.use { c ->
            while (c.moveToNext()) {
                if (c.getInt(4) < CalendarContract.Calendars.CAL_ACCESS_CONTRIBUTOR || c.getInt(5) != 1) continue
                val s = (if (c.getString(1) == "com.google") 2 else 0) + (if (c.getInt(2) == 1) 1 else 0)
                if (s > score) { score = s; best = c.getLong(0) to (c.getString(3) ?: "Күнтізбе") }
            }
        }
        return best
    }

    private fun insert(a: Activity, web: WebView, json: String) {
        val o = JSONObject(json)
        val id = o.optString("id")
        try {
            val cal = calendarId(a) ?: return reply(web, id, false, "Телефонда жазуға болатын күнтізбе табылмады")
            val date = o.optString("date")
            val time = o.optString("time")
            val v = ContentValues()
            v.put(CalendarContract.Events.CALENDAR_ID, cal.first)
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
            val remind = o.optInt("remind", -1)
            if (remind >= 0) {
                val r = ContentValues()
                r.put(CalendarContract.Reminders.EVENT_ID, uri.lastPathSegment!!.toLong())
                r.put(CalendarContract.Reminders.MINUTES, remind.coerceAtMost(10080))
                r.put(CalendarContract.Reminders.METHOD, CalendarContract.Reminders.METHOD_ALERT)
                a.contentResolver.insert(CalendarContract.Reminders.CONTENT_URI, r)
            }
            reply(web, id, true, cal.second)
        } catch (e: Exception) {
            reply(web, id, false, "Күнтізбе қатесі: " + (e.message ?: "белгісіз"))
        }
    }
}
