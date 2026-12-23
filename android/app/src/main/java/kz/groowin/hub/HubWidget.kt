package kz.groowin.hub

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.util.SizeF
import android.view.View
import android.widget.RemoteViews
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar

/**
 * Үй экранының виджеті: хаб стиліндегі дашборд.
 * Үстінде күн мен English қатары, ортада помодоро мен бүгінгі жоспар, астында ғылыми факт не мереке.
 * Сырғыту жоқ: бәрі бірден көрінеді. Төмен (4x1) виджетте тек помодоро мен жоспар.
 * Деректер: «Жобаларым» тізімі (Reminders сақтаған "plan") және English прогресі (хаб беретін "w_en").
 */
class HubWidget : AppWidgetProvider() {
    override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) {
        ids.forEach { update(ctx, mgr, it) }
        // Виджет 30 минут сайын жаңарады: сол сәтте келмей қалған хабарламаны да тексереміз
        val pr = try { goAsync() } catch (e: Exception) { null }
        Thread { try { Wake.run(ctx, false) } catch (e: Exception) {}; pr?.finish() }.start()
    }

    /** Виджет көлемі өзгергенде макет қайта таңдалады (Android 11 және ескі) */
    override fun onAppWidgetOptionsChanged(ctx: Context, mgr: AppWidgetManager, id: Int, opts: android.os.Bundle?) {
        super.onAppWidgetOptionsChanged(ctx, mgr, id, opts)
        try { update(ctx, mgr, id) } catch (_: Exception) {}
    }

    /** Көлемге сай макет; minHeight (dp): осы биіктіктен бастап қолданылады */
    enum class Size(val layout: Int, val minHeight: Float) {
        TINY(R.layout.widget_compact, 40f),     // өте төмен: тек таймер мен қадам саны
        COMPACT(R.layout.widget_compact, 68f),
        MID(R.layout.widget_mid, 115f),
        FULL(R.layout.widget_dash, 176f),
    }

    /** Виджетте көрсетілетін бүгінгі деректер */
    data class Data(
        val date: String,
        val streak: Int,
        val planCount: Int,
        val late: Int,
        val next: String,
        val pomo: String,       // idle | work | break
        val pomoEnd: Long,
        val pomoDone: Int,
        val factKicker: String,
        val fact: String,
        val factAsk: String,
    )

    companion object {
        private const val HOME = "https://groowin.github.io/Groowin-hub/"
        private const val PREFS = "groowin"
        private val DAYS = arrayOf("Жексенбі", "Дүйсенбі", "Сейсенбі", "Сәрсенбі", "Бейсенбі", "Жұма", "Сенбі")
        private val MONTHS = arrayOf("қаңтар", "ақпан", "наурыз", "сәуір", "мамыр", "маусым", "шілде", "тамыз", "қыркүйек", "қазан", "қараша", "желтоқсан")

        /** Деректер өзгергенде (жоспар, English, помодоро) барлық виджетті жаңартамыз */
        fun refresh(ctx: Context) {
            try {
                val mgr = AppWidgetManager.getInstance(ctx)
                mgr.getAppWidgetIds(ComponentName(ctx, HubWidget::class.java)).forEach { update(ctx, mgr, it) }
            } catch (_: Exception) {}
        }

        fun data(ctx: Context): Data {
            val sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val cal = Calendar.getInstance()
            val t = "%04d-%02d-%02d".format(cal.get(Calendar.YEAR), cal.get(Calendar.MONTH) + 1, cal.get(Calendar.DAY_OF_MONTH))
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

            // Астыңғы жолақ: бүгін мереке не тарихи күн болса сол, болмаса қысқа факт (күн сайын ауысады)
            val key = "%02d-%02d".format(cal.get(Calendar.MONTH) + 1, cal.get(Calendar.DAY_OF_MONTH))
            val holiday = Morning.HOLIDAYS[key]
            val history = Morning.HISTORY[key]
            val kicker: String; val fact: String; val ask: String
            if (holiday != null) {
                kicker = "Мереке"; fact = holiday; ask = "Бүгінгі мереке туралы айтып бер"
            } else if (history != null) {
                kicker = "Тарихта бүгін"; fact = history; ask = "Бүгін тарихта не болған? $history"
            } else {
                val all = Facts.ALL
                val start = (cal.get(Calendar.DAY_OF_YEAR) * 7) % all.size
                var pick = all[start]
                for (j in all.indices) { val c = all[(start + j) % all.size]; if (c.substringAfter("|").length <= 80) { pick = c; break } }
                kicker = pick.substringBefore("|"); fact = pick.substringAfter("|")
                ask = "Осы туралы қызықты толығырақ айтып бер: $fact"
            }

            return Data(
                date = "${DAYS[cal.get(Calendar.DAY_OF_WEEK) - 1]}, ${cal.get(Calendar.DAY_OF_MONTH)} ${MONTHS[cal.get(Calendar.MONTH)]}",
                streak = en.optInt("streak"),
                planCount = today + late,
                late = late,
                next = next?.second ?: "",
                pomo = if (Pomodoro.running(ctx)) Pomodoro.phase(ctx) else "idle",
                pomoEnd = Pomodoro.end(ctx),
                pomoDone = Pomodoro.count(ctx),
                factKicker = kicker,
                fact = fact,
                factAsk = ask,
            )
        }

        /** Бір макетті деректермен толтыру (көлемге сай үш макет) */
        fun render(ctx: Context, d: Data, size: Size): RemoteViews {
            val rv = RemoteViews(ctx.packageName, size.layout)

            // Помодоро
            val running = d.pomo != "idle"
            val rest = d.pomo == "break"
            rv.setInt(R.id.p_root, "setBackgroundResource", if (rest) R.drawable.w_tile_green else R.drawable.w_tile_coral)
            rv.setTextViewText(R.id.p_k, if (running) "Жұмыс · ${d.pomoDone + 1}" else "Помодоро")
            rv.setViewVisibility(R.id.p_k, if (rest) View.GONE else View.VISIBLE)
            rv.setViewVisibility(R.id.p_k_rest, if (rest) View.VISIBLE else View.GONE)
            if (running) {
                rv.setViewVisibility(R.id.p_t, View.GONE)
                rv.setViewVisibility(R.id.p_chr, View.VISIBLE)
                rv.setChronometerCountDown(R.id.p_chr, true)
                rv.setChronometer(R.id.p_chr, SystemClock.elapsedRealtime() + (d.pomoEnd - System.currentTimeMillis()), null, true)
            } else {
                rv.setViewVisibility(R.id.p_chr, View.GONE)
                rv.setViewVisibility(R.id.p_t, View.VISIBLE)
                rv.setTextViewText(R.id.p_t, "25:00")
            }
            rv.setImageViewResource(R.id.p_go, when { rest -> R.drawable.w_i_stop_rest; running -> R.drawable.w_i_stop; else -> R.drawable.w_i_play })
            rv.setContentDescription(R.id.p_root, if (running) "Помодоро жүріп жатыр. Тоқтату үшін бас" else "Помодороны бастау")
            rv.setOnClickPendingIntent(R.id.p_root, PendingIntent.getBroadcast(ctx, 9203,
                Intent(ctx, PomoReceiver::class.java).setAction(Pomodoro.ACTION_TOGGLE),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))

            // Жоспар
            val value = if (d.planCount > 0) "${d.planCount} қадам" else "Бос күн"
            val sub = when {
                d.planCount > 0 && d.late > 0 -> "${d.late} кешікті · ${d.next}"
                d.next.isNotEmpty() -> d.next
                else -> "Жоспар құрайық"
            }
            rv.setTextViewText(R.id.a_t, value)
            rv.setTextViewText(R.id.a_s, sub)
            rv.setContentDescription(R.id.a_root, "Жоспар: $value. $sub")
            rv.setOnClickPendingIntent(R.id.a_root, open(ctx, "#plan", 7210))

            if (size == Size.TINY) {
                rv.setViewVisibility(R.id.a_k, View.GONE)
                rv.setViewVisibility(R.id.a_s, View.GONE)
                rv.setViewVisibility(R.id.p_k, View.GONE)
                rv.setViewVisibility(R.id.p_k_rest, View.GONE)
                rv.setViewVisibility(R.id.p_go, View.GONE)
            }
            if (size == Size.FULL) {
                rv.setTextViewText(R.id.h_date, d.date)
                rv.setOnClickPendingIntent(R.id.h_date, open(ctx, "", 7211))
                rv.setTextViewText(R.id.h_streak, if (d.streak > 0) "${d.streak} күн" else "English")
                rv.setContentDescription(R.id.h_pill, if (d.streak > 0) "English: ${d.streak} күн қатар" else "Groowin English")
                rv.setOnClickPendingIntent(R.id.h_pill, open(ctx, "english/", 7212))
            }
            if (size == Size.MID || size == Size.FULL) {
                rv.setTextViewText(R.id.c_k, d.factKicker)
                rv.setTextViewText(R.id.c_t, d.fact)
                rv.setContentDescription(R.id.c_root, "${d.factKicker}: ${d.fact}")
                rv.setOnClickPendingIntent(R.id.c_root, open(ctx, "#maestro=" + Uri.encode(d.factAsk), 7213))
            }
            return rv
        }

        fun update(ctx: Context, mgr: AppWidgetManager, id: Int) {
            Pomodoro.sync(ctx)
            val d = data(ctx)
            val rv = if (Build.VERSION.SDK_INT >= 31) {
                // Android 12+: лаунчер нақты көлемге қарай өзі таңдайды
                RemoteViews(Size.values().associate { SizeF(180f, it.minHeight) to render(ctx, d, it) })
            } else {
                val h = mgr.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0)
                render(ctx, d, if (h <= 0) Size.FULL else Size.values().lastOrNull { h >= it.minHeight } ?: Size.TINY)
            }
            mgr.updateAppWidget(id, rv)
        }

        private fun open(ctx: Context, path: String, code: Int): PendingIntent {
            val i = Intent(Intent.ACTION_VIEW, Uri.parse(url(path))).setClass(ctx, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            return PendingIntent.getActivity(ctx, code, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        }

        fun url(path: String) = HOME + path
    }
}
