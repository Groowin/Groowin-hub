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
    /** Жоғарғы блокты түртсе, келесі карточка шығады */
    override fun onReceive(ctx: Context, intent: Intent) {
        if (intent.action == NEXT) {
            val sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            sp.edit().putInt("w_idx", sp.getInt("w_idx", 0) + 1).apply()
            refresh(ctx)
            return
        }
        super.onReceive(ctx, intent)
    }

    override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) {
        ids.forEach { update(ctx, mgr, it) }
    }

    override fun onAppWidgetOptionsChanged(ctx: Context, mgr: AppWidgetManager, id: Int, opts: Bundle) {
        update(ctx, mgr, id)
    }

    companion object {
        private const val HOME = "https://groowin.github.io/Groowin-hub/"
        private const val PREFS = "groowin"
        const val NEXT = "kz.groowin.hub.WIDGET_NEXT"

        private val DAYS = arrayOf("Жексенбі", "Дүйсенбі", "Сейсенбі", "Сәрсенбі", "Бейсенбі", "Жұма", "Сенбі")
        private val MONTHS = arrayOf("қаңтар", "ақпан", "наурыз", "сәуір", "мамыр", "маусым", "шілде", "тамыз", "қыркүйек", "қазан", "қараша", "желтоқсан")
        // Күн сайын бір дерек: физика фактілері (виджет карточкасы)
        private val FACTS = arrayOf(
            "Жарық Күннен Жерге шамамен 8 минут 20 секундта жетеді.",
            "Дыбыс ауада 20 °C-та шамамен 343 м/с жылдамдықпен таралады.",
            "Су 4 °C-та ең тығыз болады, сондықтан мұз судың бетінде қалқиды.",
            "Айда еркін түсу үдеуі Жердегіден шамамен 6 есе кем: 1,62 м/с².",
            "Ең төменгі температура — абсолюттік нөл: −273,15 °C.",
            "Вакуумда жарық жылдамдығы шамамен 300 000 км/с.",
            "Дыбыс вакуумда таралмайды: оған ауа не су сияқты орта керек.",
            "Ом заңы: I = U / R. Кернеу өссе, ток та өседі.",
            "Электр тогы өткізгіш төңірегінде магнит өрісін туғызады (Эрстед, 1820).",
            "Радуга күн сәулесінің су тамшыларында сынуы мен шағылуынан түзіледі.",
            "Күн жүйесіндегі массаның шамамен 99,8%-ы Күнде.",
            "Таулы жерде қысым аз, сондықтан су 100 °C-тан төмен қайнайды.",
            "Адам көзі тек 380–750 нм аралығындағы жарықты көреді.",
            "Ньютонның 1-заңы: күш әсер етпесе, дене тыныштықта не бірқалыпты қозғалады.",
            "Жинағыш линза жарықты бір нүктеге жинап, кескін құрады.",
            "Ауасыз жерде мыс пен қауырсын бірдей жылдамдықпен түседі.",
            "Атом ядросы атомнан шамамен 100 000 есе кіші.",
            "Найзағайдың температурасы шамамен 30 000 °C: Күн бетінен бірнеше есе ыстық.",
            "Экваторда Жер беті айналу салдарынан шамамен 465 м/с жылдамдықпен қозғалады."
        )

        /** Деректер өзгергенде (жоспар, English) барлық виджетті жаңартамыз */
        fun refresh(ctx: Context) {
            try {
                val mgr = AppWidgetManager.getInstance(ctx)
                mgr.getAppWidgetIds(ComponentName(ctx, HubWidget::class.java)).forEach { update(ctx, mgr, it) }
            } catch (_: Exception) {}
        }

        private data class Info(val today: Int, val late: Int, val next: String?, val streak: Int, val enToday: Int, val word: Pair<String, String>?)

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
            // English: хаб алдағы 7 күннің сөзін береді, күнге қарап таңдаймыз
            var word: Pair<String, String>? = null
            try {
                val ws = en.optJSONArray("words")
                val from = en.optString("from")
                if (ws != null && ws.length() > 0 && from.isNotEmpty()) {
                    val off = java.time.temporal.ChronoUnit.DAYS.between(java.time.LocalDate.parse(from), java.time.LocalDate.now()).toInt()
                    val o = ws.getJSONObject(((off % ws.length()) + ws.length()) % ws.length())
                    word = o.getString("en") to o.getString("kk")
                }
            } catch (_: Exception) {}
            return Info(today, late, next?.second, en.optInt("streak"), enToday, word)
        }

        private fun open(ctx: Context, path: String, code: Int): PendingIntent {
            val i = Intent(Intent.ACTION_VIEW, Uri.parse(HOME + path), ctx, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            return PendingIntent.getActivity(ctx, code, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        }

        private data class Card(val title: String, val sub: String)

        private fun head(): String {
            val c = Calendar.getInstance()
            val h = c.get(Calendar.HOUR_OF_DAY)
            val hi = when { h < 5 -> "Қайырлы түн"; h < 12 -> "Қайырлы таң"; h < 18 -> "Қайырлы күн"; else -> "Қайырлы кеш" }
            return "$hi · ${DAYS[c.get(Calendar.DAY_OF_WEEK) - 1]}, ${c.get(Calendar.DAY_OF_MONTH)} ${MONTHS[c.get(Calendar.MONTH)]}"
        }

        /** Бүгінгі деректерден карточкалар тізімі: жоспар, English сөзі, English қатары, физика фактісі */
        private fun cards(d: Info): List<Card> {
            val out = mutableListOf<Card>()
            val due = d.today + d.late
            if (due > 0 || d.next != null) {
                val t = when {
                    d.late > 0 && d.today > 0 -> "Бүгін ${d.today} қадам, ${d.late} кешікті"
                    d.late > 0 -> "${d.late} қадам кешікті"
                    d.today > 0 -> "Бүгін ${d.today} қадам"
                    else -> "Жақын қадам"
                }
                out.add(Card(t, d.next?.let { "Келесі: $it" } ?: "Жоспарыңды аш"))
            }
            d.word?.let { out.add(Card("${it.first} — ${it.second}", "Күн сөзі · English")) }
            if (d.streak > 0) out.add(Card("${d.streak} күн қатар", if (d.enToday > 0) "English: бүгінгі жұмыс бітті ✓" else "English: бүгін 5 минут жетеді"))
            val day = Calendar.getInstance().get(Calendar.DAY_OF_YEAR)
            out.add(Card("Білесің бе?", FACTS[day % FACTS.size]))
            if (due == 0) out.add(0, Card("Бүгін жоспар бос", "Маэстроға жоспар құрғыз"))
            return out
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
                val list = cards(d)
                val sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                // Өзі 2 сағат сайын ауысады, түртсе бірден келесіге өтеді
                val slot = (System.currentTimeMillis() / (2 * 3600 * 1000L)).toInt()
                val c = list[((slot + sp.getInt("w_idx", 0)) % list.size + list.size) % list.size]
                v.setTextViewText(R.id.w_head, head())
                v.setTextViewText(R.id.w_status, c.title)
                v.setTextViewText(R.id.w_next, c.sub)
                val next = Intent(ctx, HubWidget::class.java).setAction(NEXT)
                v.setOnClickPendingIntent(R.id.w_top, PendingIntent.getBroadcast(ctx, 7105, next, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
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
