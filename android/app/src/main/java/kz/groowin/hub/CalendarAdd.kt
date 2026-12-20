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

    /** Профильдегі «Қосу»: тек рұқсат сұрау (оқиғасыз) */
    fun askOnly(a: Activity, web: WebView) {
        if (has(a)) { perm(web, true); return }
        pending = null
        a.requestPermissions(arrayOf("android.permission.READ_CALENDAR", "android.permission.WRITE_CALENDAR"), REQ)
    }
    fun has(a: Context) = granted(a) && a.checkSelfPermission("android.permission.WRITE_CALENDAR") == PackageManager.PERMISSION_GRANTED
    private fun perm(web: WebView, ok: Boolean) { web.post { web.evaluateJavascript("window.__perm && window.__perm('calendar', $ok)", null) } }

    fun onPermission(a: Activity, web: WebView, granted: Boolean) {
        perm(web, granted)
        val json = pending ?: return
        pending = null
        if (granted) insert(a, web, json)
        else reply(web, JSONObject(json).optString("id"), false, "Күнтізбеге рұқсат берілмеді")
    }

    private fun reply(web: WebView, id: String, ok: Boolean, text: String, eid: Long = -1, start: Long = 0, alarm: Long = 0) {
        val q = JSONObject.quote(text)
        web.post { web.evaluateJavascript("window.__cal && window.__cal(${JSONObject.quote(id)}, $ok, $q, $eid, $start, $alarm)", null) }
    }

    /** Google-ға жетті ме: _SYNC_ID пайда болса — серверде бар */
    private fun syncState(a: Context, eid: Long): String {
        var calId = -1L
        var syncId: String? = null
        var exists = false
        a.contentResolver.query(ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, eid),
            arrayOf(CalendarContract.Events.CALENDAR_ID, CalendarContract.Events._SYNC_ID, CalendarContract.Events.DELETED), null, null, null)?.use { c ->
            if (c.moveToFirst()) { exists = c.getInt(2) == 0; calId = c.getLong(0); syncId = c.getString(1) }
        }
        if (!exists) return "gone"
        if (!syncId.isNullOrEmpty()) return "synced"
        val cal = calById(a, calId) ?: return "local"
        if (cal.type != "com.google") return "local"
        if (!ContentResolver.getMasterSyncAutomatically()) return "master_off"
        val acc = Account(cal.account, cal.type)
        if (!ContentResolver.getSyncAutomatically(acc, CalendarContract.AUTHORITY)) return "cal_sync_off"
        return "pending"
    }

    private fun calById(a: Context, id: Long): Cal? {
        a.contentResolver.query(ContentUris.withAppendedId(CalendarContract.Calendars.CONTENT_URI, id),
            arrayOf(CalendarContract.Calendars.CALENDAR_DISPLAY_NAME, CalendarContract.Calendars.ACCOUNT_NAME, CalendarContract.Calendars.ACCOUNT_TYPE), null, null, null)?.use { c ->
            if (c.moveToFirst()) return Cal(id, c.getString(0) ?: "", c.getString(1) ?: "", c.getString(2) ?: "")
        }
        return null
    }

    /** Диагностика: телефонда қандай күнтізбелер бар, Groowin қосқан оқиғалар қай күйде */
    fun debug(a: Context): String {
        val o = JSONObject()
        o.put("read", a.checkSelfPermission("android.permission.READ_CALENDAR") == PackageManager.PERMISSION_GRANTED)
        o.put("write", a.checkSelfPermission("android.permission.WRITE_CALENDAR") == PackageManager.PERMISSION_GRANTED)
        o.put("masterSync", ContentResolver.getMasterSyncAutomatically())
        if (!granted(a)) return o.toString()
        val cals = JSONArray()
        try {
            a.contentResolver.query(CalendarContract.Calendars.CONTENT_URI, arrayOf(
                CalendarContract.Calendars._ID, CalendarContract.Calendars.CALENDAR_DISPLAY_NAME, CalendarContract.Calendars.ACCOUNT_NAME,
                CalendarContract.Calendars.ACCOUNT_TYPE, CalendarContract.Calendars.VISIBLE, CalendarContract.Calendars.SYNC_EVENTS,
                CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL, CalendarContract.Calendars.IS_PRIMARY,
            ), null, null, null)?.use { c ->
                while (c.moveToNext()) {
                    val type = c.getString(3) ?: ""
                    val acc = c.getString(2) ?: ""
                    val x = JSONObject().put("id", c.getLong(0)).put("name", c.getString(1) ?: "").put("account", acc).put("type", type)
                        .put("visible", c.getInt(4) == 1).put("syncEvents", c.getInt(5) == 1).put("access", c.getInt(6)).put("primary", c.getInt(7) == 1)
                    if (type.isNotEmpty() && acc.isNotEmpty() && type != CalendarContract.ACCOUNT_TYPE_LOCAL)
                        try { x.put("autoSync", ContentResolver.getSyncAutomatically(Account(acc, type), CalendarContract.AUTHORITY)) } catch (_: Exception) {}
                    cals.put(x)
                }
            }
        } catch (e: Exception) { o.put("error", e.message) }
        o.put("calendars", cals)
        o.put("chosen", calendar(a)?.id ?: -1)
        val evs = JSONArray()
        val f = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US)
        val ids = a.getSharedPreferences("groowin", Context.MODE_PRIVATE).getString("cal_ids", "") ?: ""
        ids.split(",").filter { it.isNotBlank() }.takeLast(5).forEach { s ->
            val eid = s.toLongOrNull() ?: return@forEach
            val e = JSONObject().put("id", eid)
            a.contentResolver.query(ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, eid),
                arrayOf(CalendarContract.Events.TITLE, CalendarContract.Events.DTSTART, CalendarContract.Events.CALENDAR_ID), null, null, null)?.use { c ->
                if (c.moveToFirst()) e.put("title", c.getString(0) ?: "").put("start", f.format(c.getLong(1))).put("calendar", c.getLong(2))
            }
            e.put("state", try { syncState(a, eid) } catch (x: Exception) { "?" })
            evs.put(e)
        }
        o.put("events", evs)
        return o.toString()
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
        // Google-ға жетпеген оқиғаны Google Calendar «табылмады» дейді: онда сол күнді ашамыз
        val st = try { syncState(a, eid) } catch (_: Exception) { "?" }
        if (st != "synced" && st != "local" && start > 0) {
            try { a.startActivity(Intent(Intent.ACTION_VIEW, CalendarContract.CONTENT_URI.buildUpon().appendPath("time").appendPath(start.toString()).build())); return } catch (_: Exception) {}
        }
        try {
            val i = Intent(Intent.ACTION_VIEW, ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, eid))
            if (start > 0) i.putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, start)
            a.startActivity(i)
        } catch (_: Exception) {
            try { a.startActivity(Intent(Intent.ACTION_VIEW, CalendarContract.CONTENT_URI.buildUpon().appendPath("time").appendPath(start.toString()).build())) } catch (_: Exception) {}
        }
    }

    /** Сенімді жол: күнтізбе қосымшасының өз «Жаңа оқиға» терезесі толтырылып ашылады, қолданушы «Сақтау» басады.
     *  Google Calendar өзі сақтағандықтан, міндетті түрде Google-ға жетеді. eid > 0 болса, біздің жазбаны алдымен өшіреміз (екі рет болмасын). */
    fun insertIntent(a: Activity, json: String) {
        val o = JSONObject(json)
        val eid = o.optLong("eid", -1)
        if (eid > 0 && has(a)) try {
            a.contentResolver.delete(ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, eid), null, null)
            Alarms.cancel(a, "cal$eid")
        } catch (_: Exception) {}
        val date = o.optString("date")
        val time = o.optString("time")
        val i = Intent(Intent.ACTION_INSERT).setData(CalendarContract.Events.CONTENT_URI)
            .putExtra(CalendarContract.Events.TITLE, o.optString("title").take(200))
        if (o.optString("note").isNotEmpty()) i.putExtra(CalendarContract.Events.DESCRIPTION, o.optString("note").take(2000))
        try {
            if (Regex("^\\d{1,2}:\\d{2}$").matches(time)) {
                val start = SimpleDateFormat("yyyy-MM-dd H:mm", Locale.US).parse("$date $time")!!.time
                i.putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, start)
                i.putExtra(CalendarContract.EXTRA_EVENT_END_TIME, start + o.optInt("minutes", 45).coerceIn(5, 600) * 60_000L)
            } else if (date.isNotEmpty()) {
                val start = SimpleDateFormat("yyyy-MM-dd", Locale.US).parse(date)!!.time
                i.putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, start).putExtra(CalendarContract.EXTRA_EVENT_ALL_DAY, true)
            }
        } catch (_: Exception) {}
        try { a.startActivity(i) } catch (_: Exception) {}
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
            val sp = a.getSharedPreferences("groowin", Context.MODE_PRIVATE)
            sp.edit().putString("cal_ids", ((sp.getString("cal_ids", "") ?: "").split(",").filter { it.isNotBlank() }.takeLast(9) + eid.toString()).joinToString(",")).apply()
            // Хабарландыруды Groowin өзі шығарады (күнтізбе қосымшасына тәуелсіз, екі рет келмейді)
            var alarm = 0L
            val remind = o.optInt("remind", 15)
            if (remind >= 0 && v.getAsInteger(CalendarContract.Events.ALL_DAY) != 1) {
                val at = start - remind.coerceAtMost(10080) * 60_000L
                if (at > System.currentTimeMillis()) {
                    val r = JSONObject(Alarms.set(a, JSONObject().put("id", "cal$eid").put("title", o.optString("title"))
                        .put("text", (if (remind > 0) "$remind минуттан кейін басталады · " else "Қазір басталады · ") + SimpleDateFormat("HH:mm", Locale.US).format(start)).put("at", at).toString()))
                    if (r.optBoolean("ok")) alarm = at
                }
            }
            syncNow(cal)
            reply(web, id, true, cal.name, eid, start, alarm)
            // 25 с және 90 с кейін Google-ға жетті ме, тексереміз
            for (ms in longArrayOf(25_000, 90_000)) web.postDelayed({
                val st = try { syncState(a, eid) } catch (e: Exception) { "?" }
                web.evaluateJavascript("window.__calSync && window.__calSync(${JSONObject.quote(id)}, ${JSONObject.quote(st)})", null)
            }, ms)
        } catch (e: Exception) {
            reply(web, id, false, "Күнтізбе қатесі: " + (e.message ?: "белгісіз"))
        }
    }
}
