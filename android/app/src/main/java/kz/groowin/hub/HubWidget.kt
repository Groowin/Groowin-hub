package kz.groowin.hub

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.SizeF
import android.widget.RemoteViews
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar

/**
 * Үй экранының виджеті: төрт плитка (Маэстро, Жоспар, English, Терең зерттеу).
 * Кең түрінде (4x2) жоғарыда күн, бүгінгі қадам саны және келесі қадам тұрады.
 * Деректер: «Жобаларым» тізімі (Reminders сақтаған "plan") және English прогресі (хаб беретін "w_en").
 * Плитка басылса, хабтың сол бөлімі ашылады.
 */
class HubWidget : AppWidgetProvider() {
    override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) {
        ids.forEach { update(ctx, mgr, it) }
    }

    override fun onAppWidgetOptionsChanged(ctx: Context, mgr: AppWidgetManager, id: Int, opts: Bundle) {
        update(ctx, mgr, id)
    }

    companion object {
        private const val HOME = "https://groowin.github.io/Groowin-hub/"
        private const val PREFS = "groowin"

        /** Деректер өзгергенде (жоспар, English) барлық виджетті жаңартамыз */
        fun refresh(ctx: Context) {
            try {
                val mgr = AppWidgetManager.getInstance(ctx)
                mgr.getAppWidgetIds(ComponentName(ctx, HubWidget::class.java)).forEach { update(ctx, mgr, it) }
            } catch (_: Exception) {}
        }

        private data class Info(val today: Int, val late: Int, val next: String?, val streak: Int, val enToday: Int)

        private fun day(c: Calendar) = "%04d-%02d-%02d".format(c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH))

        private fun info(ctx: Context): Info {
            val sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val t = day(Calendar.getInstance())
            var today = 0; var late = 0
            var next: Pair<String, String>? = null
            val list = try { JSONArray(sp.getString("plan", "[]")) } catch (_: Exception) { JSONArray() }
            for (i in 0 until list.length()) {
                val o = list.optJSONObject(i) ?: continue
                val due = o.optString("due"); val task = o.optString("task").trim()
                if (task.isEmpty() || due.isEmpty()) continue
                if (due == t) today++ else if (due < t) late++
                if (next == null || due < next.first) next = due to task
            }
            val en = try { JSONObject(sp.getString("w_en", "{}") ?: "{}") } catch (_: Exception) { JSONObject() }
            // English күні өтіп кетсе, бүгінгі сан нөлге түседі
            val enToday = if (en.optString("day") == t) en.optInt("today") else 0
            return Info(today, late, next?.second, en.optInt("streak"), enToday)
        }

        private fun open(ctx: Context, path: String, code: Int): PendingIntent {
            val i = Intent(Intent.ACTION_VIEW, Uri.parse(HOME + path), ctx, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            return PendingIntent.getActivity(ctx, code, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        }

        private fun views(ctx: Context, layout: Int, d: Info, wide: Boolean): RemoteViews {
            val v = RemoteViews(ctx.packageName, layout)
            val due = d.today + d.late
            v.setTextViewText(R.id.w_sub_maestro, "Сұрақ қой")
            v.setTextViewText(R.id.w_sub_plan, when {
                d.late > 0 -> "${d.late} кешікті"
                d.today > 0 -> "Бүгін ${d.today}"
                else -> "Бүгін бос"
            })
            v.setTextViewText(R.id.w_sub_en, when {
                d.enToday > 0 && d.streak > 0 -> "${d.streak} күн қатар ✓"
                d.streak > 0 -> "${d.streak} күн · бүгін әлі"
                else -> "5 минут"
            })
            v.setTextViewText(R.id.w_sub_deep, if (wide) "Интернеттен ізде" else "Ізде")
            if (wide) {
                v.setTextViewText(R.id.w_status, when {
                    due == 0 -> "Бүгін жоспар бос"
                    d.late > 0 && d.today > 0 -> "Бүгін ${d.today} қадам, ${d.late} кешікті"
                    d.late > 0 -> "${d.late} қадам кешікті"
                    else -> "Бүгін ${d.today} қадам"
                })
                v.setTextViewText(R.id.w_next, d.next?.let { "Келесі: $it" } ?: "Маэстроға жоспар құрғыз")
            }
            v.setOnClickPendingIntent(R.id.w_go_maestro, open(ctx, "#maestro", 7101))
            v.setOnClickPendingIntent(R.id.w_go_plan, open(ctx, "#plan", 7102))
            v.setOnClickPendingIntent(R.id.w_go_en, open(ctx, "english/", 7103))
            v.setOnClickPendingIntent(R.id.w_go_deep, open(ctx, "#deep", 7104))
            return v
        }

        fun update(ctx: Context, mgr: AppWidgetManager, id: Int) {
            val d = info(ctx)
            val small = views(ctx, R.layout.widget_small, d, false)
            val row = views(ctx, R.layout.widget_row, d, false)
            val wide = views(ctx, R.layout.widget_wide, d, true)
            val rv = if (Build.VERSION.SDK_INT >= 31) {
                RemoteViews(mapOf(SizeF(100f, 100f) to small, SizeF(230f, 60f) to row, SizeF(230f, 150f) to wide))
            } else {
                val o = mgr.getAppWidgetOptions(id)
                val w = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250)
                val h = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 180)
                if (w < 230) small else if (h < 150) row else wide
            }
            mgr.updateAppWidget(id, rv)
        }
    }
}
