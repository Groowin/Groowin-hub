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
 * (AdapterViewFlipper: бір карточка, 7 секунд сайын төмен қарай ауысады, оң жақ жиегін бассаң, келесі шығады): жоспар, English күн сөзі, English қатары, бүгінгі мереке не тарихи күн, физика фактісі.
 * Плитканы басса, хабтың сол бөлімі ашылады.
 * Деректер: «Жобаларым» тізімі (Reminders сақтаған "plan") және English прогресі (хаб беретін "w_en").
 */
class HubWidget : AppWidgetProvider() {
    override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) {
        ids.forEach { update(ctx, mgr, it) }
    }

    override fun onReceive(ctx: Context, intent: Intent) {
        super.onReceive(ctx, intent)
        if (intent.action == ACTION_NEXT) {
            try {
                val mgr = AppWidgetManager.getInstance(ctx)
                val ids = mgr.getAppWidgetIds(ComponentName(ctx, HubWidget::class.java))
                val rv = RemoteViews(ctx.packageName, R.layout.widget_stack)
                rv.showNext(R.id.w_stack)
                mgr.partiallyUpdateAppWidget(ids, rv)
            } catch (_: Exception) {}
        }
    }

    companion object {
        private const val HOME = "https://groowin.github.io/Groowin-hub/"
        private const val PREFS = "groowin"
        const val ACTION_NEXT = "kz.groowin.hub.WIDGET_NEXT"

        private val DAYS = arrayOf("Жексенбі", "Дүйсенбі", "Сейсенбі", "Сәрсенбі", "Бейсенбі", "Жұма", "Сенбі")
        private val MONTHS = arrayOf("қаңтар", "ақпан", "наурыз", "сәуір", "мамыр", "маусым", "шілде", "тамыз", "қыркүйек", "қазан", "қараша", "желтоқсан")
        // «сала|факт»: әртүрлі ғылым салаларынан қысқа, тексерілген фактілер
        private val FACTS = arrayOf(
            "Астрономия|Жарық Күннен Жерге шамамен 8 минут 20 секундта жетеді.",
            "Астрономия|Венерада тәулік жылдан ұзағырақ: 243 Жер тәулігі, ал жылы 225.",
            "Астрономия|Сатурнның орташа тығыздығы судан аз: ол суға салса қалқыр еді.",
            "Астрономия|Нейтрондық жұлдыздың бір шай қасығы миллиардтаған тонна тартады.",
            "Биология|Сегізаяқтың үш жүрегі бар.",
            "Биология|Адам миында шамамен 86 миллиард нейрон бар.",
            "Биология|Көк кит: салмағы 150 тоннаға дейін жететін ең ірі жануар.",
            "Биология|Өсімдік жасыл көрінеді: хлорофилл жасыл жарықты шағылыстырады.",
            "Химия|Алмаз бен графит екеуі де таза көміртектен тұрады.",
            "Химия|Банан сәл радиоактивті: құрамында калий-40 бар.",
            "Химия|Бал дұрыс сақталса бүлінбейді: мыңдаған жыл жатса да жарамды.",
            "Физика|Су 4 °C-та ең тығыз болады, сондықтан мұз судың бетінде қалқиды.",
            "Физика|Айдан Жерге жарық шамамен 1,3 секундта жетеді.",
            "Физика|Дыбыс вакуумда таралмайды: оған ауа не су сияқты орта керек.",
            "Геология|Жер бетіндегі судың шамамен 97%-ы тұзды мұхиттарда.",
            "Геология|Жер жыл сайын 4 см-ге дейін жылжитын тектоникалық плиталардан тұрады.",
            "Медицина|Ересек адамда 206 сүйек бар, ал сәбиде үш жүзден астам.",
            "Медицина|Жүрек тәулігіне шамамен 100 000 рет соғады.",
            "Медицина|Әр адамның саусақ ізі бірегей, егіздерде де ұқсамайды.",
            "Технология|1969 жылы ARPANET арқылы алғашқы хабар жіберілді: «LO».",
            "Технология|Байқоңыр: әлемдегі алғашқы ғарыш айлағы, 1957 жылы осыдан Спутник ұшты.",
            "Математика|Жай сандар шексіз көп: бұл Евклид дәлелдеген.",
            "Математика|Кібісе жыл болады, себебі Жер Күнді 365,25 тәулікте айналады.",
            "Экология|Орегондағы бал саңырауқұлағы шамамен 10 км² алып жатқан ең ірі тірі ағзалардың бірі."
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

        data class Page(val ic: Int, val kicker: String, val title: String, val sub: String, val bg: Int, val path: String)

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
                out.add(Page(R.drawable.w_i_plan, head, title, next?.let { "Келесі: ${it.second}" } ?: "Жоспарыңды аш", R.drawable.w_pg_plan, "#plan"))
            } else {
                out.add(Page(R.drawable.w_i_plan, head, "Бүгін жоспар бос", "Маэстроға күн жоспарын құрғыз", R.drawable.w_pg_plan, "#plan"))
            }

            // 2) English күн сөзі
            try {
                val ws = en.optJSONArray("words")
                val from = en.optString("from")
                if (ws != null && ws.length() > 0 && from.isNotEmpty()) {
                    val off = java.time.temporal.ChronoUnit.DAYS.between(java.time.LocalDate.parse(from), java.time.LocalDate.now()).toInt()
                    val o = ws.getJSONObject(((off % ws.length()) + ws.length()) % ws.length())
                    out.add(Page(R.drawable.w_i_word, "English · күн сөзі", o.getString("en"), o.getString("kk"), R.drawable.w_pg_en, "english/"))
                }
            } catch (_: Exception) {}

            // 3) English қатары
            if (streak > 0) out.add(Page(R.drawable.w_i_fire, "English · қатар", "$streak күн қатар", if (enToday > 0) "Бүгінгі жұмыс бітті ✓" else "Бүгін 5 минут жетеді", R.drawable.w_pg_streak, "english/"))

            // 4) Мереке не тарихи күн
            val k = "%02d-%02d".format(cal.get(Calendar.MONTH) + 1, cal.get(Calendar.DAY_OF_MONTH))
            Morning.HOLIDAYS[k]?.let { out.add(Page(R.drawable.w_i_star, "Бүгін мереке", it, head, R.drawable.w_pg_day, "#maestro=" + Uri.encode("Бүгінгі мереке туралы айтып бер"))) }
            Morning.HISTORY[k]?.let { out.add(Page(R.drawable.w_i_hist, "Тарихта бүгін", it, "Маэстродан сұра", R.drawable.w_pg_day, "#maestro=" + Uri.encode("Бүгін тарихта не болған? $it"))) }

            // 5) Әртүрлі саладан екі қысқа ғылыми факт (күн сайын ауысады)
            val doy = cal.get(Calendar.DAY_OF_YEAR)
            val bgs = intArrayOf(R.drawable.w_pg_fact, R.drawable.w_pg_fact2, R.drawable.w_pg_fact3)
            for (n in 0..1) {
                val f = FACTS[(doy * 2 + n * 11) % FACTS.size].split("|")
                out.add(Page(R.drawable.w_i_sci, "Білесің бе? · ${f[0]}", f[1], "", bgs[(doy + n) % 3], "#maestro=" + Uri.encode("Осы туралы қызықты толығырақ айтып бер: " + f[1])))
            }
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
            val nx = PendingIntent.getBroadcast(ctx, 7101, Intent(ctx, HubWidget::class.java).setAction(ACTION_NEXT), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            rv.setOnClickPendingIntent(R.id.w_next, nx)
            mgr.updateAppWidget(id, rv)
        }

        fun url(path: String) = HOME + path
    }
}

/** StackView беттерін береді: әр бет өз түсімен */
class HubStackService : RemoteViewsService() {
    override fun onGetViewFactory(intent: Intent): RemoteViewsFactory = Factory(applicationContext)

    private class Factory(val ctx: Context) : RemoteViewsFactory {
        private var items: List<HubWidget.Companion.Page> = emptyList()
        override fun onCreate() { items = HubWidget.pages(ctx) }
        override fun onDataSetChanged() { items = HubWidget.pages(ctx) }
        override fun onDestroy() {}
        override fun getCount() = items.size
        override fun getViewAt(pos: Int): RemoteViews {
            val p = items[pos]
            val v = RemoteViews(ctx.packageName, R.layout.w_page)
            v.setInt(R.id.w_page, "setBackgroundResource", p.bg)
            v.setImageViewResource(R.id.w_ic, p.ic)
            v.setTextViewText(R.id.w_k, p.kicker)
            v.setTextViewText(R.id.w_t, p.title)
            v.setTextViewText(R.id.w_s, p.sub)
            val long = p.title.length > 40
            v.setTextViewTextSize(R.id.w_t, android.util.TypedValue.COMPLEX_UNIT_SP, if (long) 12f else 15f)
            v.setInt(R.id.w_t, "setMaxLines", if (long) 3 else 2)
            v.setViewVisibility(R.id.w_s, if (long || p.sub.isEmpty()) android.view.View.GONE else android.view.View.VISIBLE)
            v.setOnClickFillInIntent(R.id.w_page, Intent().setData(Uri.parse(HubWidget.url(p.path))))
            return v
        }
        override fun getLoadingView(): RemoteViews? = null
        override fun getViewTypeCount() = 1
        override fun getItemId(position: Int) = position.toLong()
        override fun hasStableIds() = false
    }
}
