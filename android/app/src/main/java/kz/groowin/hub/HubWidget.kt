package kz.groowin.hub

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.widget.RemoteViews
import android.widget.RemoteViewsService
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar

/**
 * Үй экранының виджеті: бір ұзын көлденең плитка, ішінде бір функция. Саусақпен сырғытса, келесі шығады
 * (ListView, әр элемент виджет биіктігіндей: артындағылары көрінбейді): жоспар, English күн сөзі, English қатары, бүгінгі мереке не тарихи күн, физика фактісі.
 * Плитканы басса, хабтың сол бөлімі ашылады.
 * Деректер: «Жобаларым» тізімі (Reminders сақтаған "plan") және English прогресі (хаб беретін "w_en").
 */
class HubWidget : AppWidgetProvider() {
    override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) {
        ids.forEach { update(ctx, mgr, it) }
    }

    override fun onAppWidgetOptionsChanged(ctx: Context, mgr: AppWidgetManager, id: Int, opts: android.os.Bundle) {
        update(ctx, mgr, id)
        mgr.notifyAppWidgetViewDataChanged(id, R.id.w_stack)
    }

    companion object {
        private const val HOME = "https://groowin.github.io/Groowin-hub/"
        private const val PREFS = "groowin"

        private val DAYS = arrayOf("Жексенбі", "Дүйсенбі", "Сейсенбі", "Сәрсенбі", "Бейсенбі", "Жұма", "Сенбі")
        private val MONTHS = arrayOf("қаңтар", "ақпан", "наурыз", "сәуір", "мамыр", "маусым", "шілде", "тамыз", "қыркүйек", "қазан", "қараша", "желтоқсан")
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
                val ids = mgr.getAppWidgetIds(ComponentName(ctx, HubWidget::class.java))
                ids.forEach { update(ctx, mgr, it) }
                if (ids.isNotEmpty()) mgr.notifyAppWidgetViewDataChanged(ids, R.id.w_stack)
            } catch (_: Exception) {}
        }

        data class Page(val ic: String, val kicker: String, val title: String, val sub: String, val bg: Int, val path: String)

        private fun day(c: Calendar) = "%04d-%02d-%02d".format(c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH))

        /** Бүгінгі деректерден бет-плиткалар тізімі */
        fun pages(ctx: Context): List<Page> {
            val sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val cal = Calendar.getInstance()
            val t = day(cal)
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
            val enToday = if (en.optString("day") == t) en.optInt("today") else 0
            val streak = en.optInt("streak")
            val out = mutableListOf<Page>()

            // 1) Жоспар
            val head = "${DAYS[cal.get(Calendar.DAY_OF_WEEK) - 1]}, ${cal.get(Calendar.DAY_OF_MONTH)} ${MONTHS[cal.get(Calendar.MONTH)]}"
            if (today + late > 0) {
                val title = when {
                    late > 0 && today > 0 -> "Бүгін $today қадам, $late кешікті"
                    late > 0 -> "$late қадам кешікті"
                    else -> "Бүгін $today қадам"
                }
                out.add(Page("📅", head, title, next?.let { "Келесі: ${it.second}" } ?: "Жоспарыңды аш", R.drawable.w_pg_plan, "#plan"))
            } else {
                out.add(Page("📅", head, "Бүгін жоспар бос", "Маэстроға күн жоспарын құрғыз", R.drawable.w_pg_plan, "#plan"))
            }

            // 2) English күн сөзі
            try {
                val ws = en.optJSONArray("words")
                val from = en.optString("from")
                if (ws != null && ws.length() > 0 && from.isNotEmpty()) {
                    val off = java.time.temporal.ChronoUnit.DAYS.between(java.time.LocalDate.parse(from), java.time.LocalDate.now()).toInt()
                    val o = ws.getJSONObject(((off % ws.length()) + ws.length()) % ws.length())
                    out.add(Page("🔤", "English · күн сөзі", o.getString("en"), o.getString("kk"), R.drawable.w_pg_en, "english/"))
                }
            } catch (_: Exception) {}

            // 3) English қатары
            if (streak > 0) out.add(Page("🔥", "English · қатар", "$streak күн қатар", if (enToday > 0) "Бүгінгі жұмыс бітті ✓" else "Бүгін 5 минут жетеді", R.drawable.w_pg_streak, "english/"))

            // 4) Мереке не тарихи күн
            val k = "%02d-%02d".format(cal.get(Calendar.MONTH) + 1, cal.get(Calendar.DAY_OF_MONTH))
            Morning.HOLIDAYS[k]?.let { out.add(Page("🎉", "Бүгін мереке", it, head, R.drawable.w_pg_day, "#maestro=" + Uri.encode("Бүгінгі мереке туралы айтып бер"))) }
            Morning.HISTORY[k]?.let { out.add(Page("📜", "Тарихта бүгін", it, "Маэстродан сұра", R.drawable.w_pg_day, "#maestro=" + Uri.encode("Бүгін тарихта не болған? $it"))) }

            // 5) Физика фактісі
            out.add(Page("⚛️", "Білесің бе?", FACTS[cal.get(Calendar.DAY_OF_YEAR) % FACTS.size], "Физика", R.drawable.w_pg_fact, "#maestro"))
            return out
        }

        fun update(ctx: Context, mgr: AppWidgetManager, id: Int) {
            val rv = RemoteViews(ctx.packageName, R.layout.widget_stack)
            val svc = Intent(ctx, HubStackService::class.java)
                .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id)
            svc.data = Uri.parse(svc.toUri(Intent.URI_INTENT_SCHEME))
            rv.setRemoteAdapter(R.id.w_stack, svc)
            rv.setEmptyView(R.id.w_stack, R.id.w_empty)
            val tpl = Intent(Intent.ACTION_VIEW).setClass(ctx, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            val fl = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
            rv.setPendingIntentTemplate(R.id.w_stack, PendingIntent.getActivity(ctx, 7100, tpl, fl))
            mgr.updateAppWidget(id, rv)
        }

        fun url(path: String) = HOME + path
    }
}

/** StackView беттерін береді: әр бет өз түсімен */
class HubStackService : RemoteViewsService() {
    override fun onGetViewFactory(intent: Intent): RemoteViewsFactory =
        Factory(applicationContext, intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID))

    private class Factory(val ctx: Context, val wid: Int) : RemoteViewsFactory {
        private var items: List<HubWidget.Companion.Page> = emptyList()
        private var hDp = 68
        private fun load() {
            items = HubWidget.pages(ctx)
            try {
                val o = AppWidgetManager.getInstance(ctx).getAppWidgetOptions(wid)
                val port = ctx.resources.configuration.orientation != android.content.res.Configuration.ORIENTATION_LANDSCAPE
                val h = o.getInt(if (port) AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT else AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0)
                if (h >= 40) hDp = h
            } catch (_: Exception) {}
        }
        override fun onCreate() { load() }
        override fun onDataSetChanged() { load() }
        override fun onDestroy() {}
        override fun getCount() = items.size
        override fun getViewAt(pos: Int): RemoteViews {
            val p = items[pos]
            val v = RemoteViews(ctx.packageName, R.layout.w_page)
            if (Build.VERSION.SDK_INT >= 31) v.setViewLayoutHeight(R.id.w_item, hDp.toFloat(), android.util.TypedValue.COMPLEX_UNIT_DIP)
            v.setInt(R.id.w_page, "setBackgroundResource", p.bg)
            v.setTextViewText(R.id.w_ic, p.ic)
            v.setTextViewText(R.id.w_k, p.kicker)
            v.setTextViewText(R.id.w_t, p.title)
            v.setTextViewText(R.id.w_s, p.sub)
            val long = p.title.length > 44
            v.setTextViewTextSize(R.id.w_t, android.util.TypedValue.COMPLEX_UNIT_SP, if (long) 12f else 14f)
            v.setInt(R.id.w_t, "setMaxLines", if (long) 3 else 2)
            v.setViewVisibility(R.id.w_s, if (long || p.sub.isEmpty()) android.view.View.GONE else android.view.View.VISIBLE)
            v.setTextViewText(R.id.w_n, "${pos + 1}/${items.size}")
            v.setOnClickFillInIntent(R.id.w_page, Intent().setData(Uri.parse(HubWidget.url(p.path))))
            return v
        }
        override fun getLoadingView(): RemoteViews? = null
        override fun getViewTypeCount() = 1
        override fun getItemId(position: Int) = position.toLong()
        override fun hasStableIds() = false
    }
}
