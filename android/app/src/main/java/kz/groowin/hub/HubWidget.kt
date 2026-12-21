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
 * (ListView: әр карточка виджет биіктігіндей, сырғытады; оң жиегіндегі «›» келесіге жылжытады): жоспар, English күн сөзі, English қатары, бүгінгі мереке не тарихи күн, физика фактісі.
 * Плитканы басса, хабтың сол бөлімі ашылады.
 * Деректер: «Жобаларым» тізімі (Reminders сақтаған "plan") және English прогресі (хаб беретін "w_en").
 */
class HubWidget : AppWidgetProvider() {
    override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) {
        ids.forEach { update(ctx, mgr, it) }
    }

    /** Виджет көлемі өзгергенде (4x1 ↔ 4x2) карточкалар қайта салынады */
    override fun onAppWidgetOptionsChanged(ctx: Context, mgr: AppWidgetManager, id: Int, opts: android.os.Bundle?) {
        super.onAppWidgetOptionsChanged(ctx, mgr, id, opts)
        try { mgr.notifyAppWidgetViewDataChanged(id, R.id.w_stack) } catch (_: Exception) {}
    }

    override fun onReceive(ctx: Context, intent: Intent) {
        super.onReceive(ctx, intent)
        if (intent.action == ACTION_NEXT) {
            try {
                val mgr = AppWidgetManager.getInstance(ctx)
                val ids = mgr.getAppWidgetIds(ComponentName(ctx, HubWidget::class.java))
                val sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                val n = pages(ctx).size.coerceAtLeast(1)
                val idx = (sp.getInt("w_idx", 0) + 1) % n
                sp.edit().putInt("w_idx", idx).apply()
                val rv = RemoteViews(ctx.packageName, R.layout.widget_stack)
                rv.setScrollPosition(R.id.w_stack, idx)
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
            "Экология|Орегондағы бал саңырауқұлағы шамамен 10 км² алып жатқан ең ірі тірі ағзалардың бірі.",
            "Астрономия|Күн жүйесіндегі ең биік тау: Марстағы Олимп, биіктігі шамамен 22 км.",
            "Астрономия|Юпитердегі Үлкен қызыл дақ: Жерден үлкен дауыл, ғасырлар бойы жалғасуда.",
            "Астрономия|Күннің массасы Күн жүйесі массасының шамамен 99,8%-ын құрайды.",
            "Астрономия|Ай жыл сайын Жерден шамамен 3,8 см алыстап барады.",
            "Астрономия|Меркурий Күнге ең жақын, бірақ ең ыстық планета емес: ең ыстығы Венера.",
            "Астрономия|Күн жарығының бір фотоны Күн ішінен шығуға мыңдаған жыл жұмсайды.",
            "Астрономия|Галактикамыз Құс жолында жүздеген миллиард жұлдыз бар.",
            "Астрономия|Уран «бүйірімен жатып» айналады: осі шамамен 98° еңкейген.",
            "Биология|Адам денесінде жасушадан гөрі микроб аз емес, шамасы бірдей санда.",
            "Биология|Жираф мойнында да адамдағыдай жеті омыртқа бар, тек олар өте ұзын.",
            "Биология|Ара бір рет шаншыса, өледі, ал ұя ішіндегі ана ара бірнеше жыл өмір сүреді.",
            "Биология|Дельфиндер бір-бірін ысқырық «аттарымен» шақырады.",
            "Биология|Түйенің өркешінде су емес, май жиналады.",
            "Биология|Қарақұс пен қарлығаш мыңдаған км қашықтыққа қоныс аударады.",
            "Биология|Адам көзі бірнеше миллион түсті ажырата алады.",
            "Биология|Қан тамырларының жалпы ұзындығы шамамен 100 000 км-ге жетеді.",
            "Биология|Бактериялар жер бетінде 3,5 миллиард жылдан бері өмір сүріп келеді.",
            "Химия|Алтын ауада тотықпайды, сондықтан мыңдаған жыл жарқырап тұрады.",
            "Химия|Периодтық кестені 1869 жылы Дмитрий Менделеев құрастырды.",
            "Химия|Су молекуласында екі сутек пен бір оттек атомы бар: H₂O.",
            "Химия|Сынап бөлме температурасында сұйық болатын жалғыз металл.",
            "Химия|Ауаның шамамен 78%-ы азот, ал оттек шамамен 21%.",
            "Химия|Көмірқышқыл газы жер атмосферасында өте аз, шамамен 0,04%.",
            "Химия|Натрий суға түссе, қатты әрекеттеседі: сондықтан оны мұнайда сақтайды.",
            "Химия|Ең жеңіл элемент: сутек, ол Ғаламдағы ең көп таралған элемент.",
            "Физика|Жарық жылдамдығы вакуумда шамамен 300 000 км/с.",
            "Физика|Ең төменгі температура: абсолюттік нөл, −273,15 °C.",
            "Физика|Радуга күн сәулесінің су тамшыларында сынуы мен шағылуынан пайда болады.",
            "Физика|Найзағайдың температурасы Күн бетінен бірнеше есе жоғары болуы мүмкін.",
            "Физика|Ом заңы: I = U / R. Кернеу өссе, ток та өседі.",
            "Физика|Ауасыз жерде мыс пен қауырсын бірдей жылдамдықпен түседі.",
            "Физика|Магнит өрісін электр тогы да туғызады: мұны Эрстед 1820 жылы тапты.",
            "Физика|Дыбыс суда ауадағыдан шамамен 4 есе жылдам таралады.",
            "Геология|Жердің ішкі ядросы Күн бетіндей ыстық, шамамен 5 000 °C-тан асады.",
            "Геология|Эверест жыл сайын бірнеше миллиметрге өседі, өйткені плиталар жақындап келеді.",
            "Геология|Каспий: әлемдегі ең үлкен көл, бірақ оны «теңіз» деп атайды.",
            "Геология|Мұз қабаттары Жердегі тұщы судың көп бөлігін сақтайды.",
            "Геология|Жер сілкінісін сейсмограф тіркейді, оның шкаласы логарифмдік.",
            "Геология|Алмаз Жердің жүздеген км тереңдігінде, үлкен қысымда түзіледі.",
            "Медицина|Бауыр өз-өзін қалпына келтіре алатын жалғыз ішкі ағза.",
            "Медицина|Пенициллинді 1928 жылы Александр Флеминг кездейсоқ тапты.",
            "Медицина|Адам тәулігіне шамамен 20 000 рет тыныс алады.",
            "Медицина|Сүйек бірнеше жыл ішінде өзін толық жаңартады.",
            "Медицина|Қан тобы төртеу: I, II, III, IV, ал резус теріс не оң болады.",
            "Медицина|Тері: адамдағы ең үлкен мүше, ауданы шамамен 2 м².",
            "Медицина|Вакцинаның алғашқы идеясын 1796 жылы Эдуард Дженнер ұсынды.",
            "Технология|Алғашқы веб-сайт 1991 жылы жарыққа шықты.",
            "Технология|Ғаламтор кабельдерінің көбі мұхит түбімен төселген.",
            "Технология|Қазіргі смартфон Аполлон-11 компьютерінен миллиондаған есе қуатты.",
            "Технология|GPS жұмыс істеуі үшін спутниктер салыстырмалылық теориясын ескереді.",
            "Технология|Бинарлық жүйеде компьютер тек 0 мен 1 арқылы есептейді.",
            "Технология|Юрий Гагарин 1961 жылы 12 сәуірде алғаш рет ғарышқа ұшты.",
            "Технология|«Қазсат» спутниктері Қазақстанның байланысы мен жер бақылауына қызмет етеді.",
            "Математика|π санының ондық жазылуы шексіз және қайталанбайды.",
            "Математика|Нөл саны үнді математиктері арқылы кең тарады.",
            "Математика|Фибоначчи тізбегі: 1, 1, 2, 3, 5, 8, 13... әр сан алдыңғы екеуінің қосындысы.",
            "Математика|Үшбұрыш бұрыштарының қосындысы жазық бетте әрқашан 180°.",
            "Математика|Әл-Хорезми есімінен «алгоритм» сөзі шыққан.",
            "Математика|Ең кіші жай сан: 2, және ол жалғыз жұп жай сан.",
            "Экология|Бір ағаш жылына жүздеген литр су буландырады.",
            "Экология|Арал теңізі XX ғасырдың екінші жартысында қатты тартылды.",
            "Экология|Пластик бөтелке табиғатта жүздеген жыл ыдырайды.",
            "Тарих|Ұлы Жібек жолы Қытайды Еуропамен жалғастырған, Қазақстан жері арқылы өткен.",
            "Тарих|Әл-Фараби «Екінші ұстаз» атанған, ол Отырарда туған.",
            "Тарих|Алтын адам: сақ жауынгерінің алтын киімі, 1969 жылы Есік қорғанынан табылған.",
            "Тарих|Қазақ хандығы 1465 жылы Керей мен Жәнібек хандардан бастау алады.",
            "Тарих|Абай Құнанбайұлының «Қара сөздері» 45 тараудан тұрады.",
            "Тарих|Қазақстан 1991 жылы 16 желтоқсанда тәуелсіздігін жариялады.",
            "Тіл|Қазақ жазуында 42 әріп бар, бұл кирилл жазуындағы нұсқа.",
            "Тіл|Әлемде 7 000-ға жуық тіл бар, олардың жартысы жойылу қаупінде.",
            "Тіл|Ағылшын тілінде ең жиі қолданылатын сөз: «the».",
            "Психология|Ұйқы кезінде ми естелікті ретке келтіріп, жадқа бекітеді.",
            "Психология|Қайталау аралығын ұлғайту (spaced repetition) жаттауды жақсартады.",
            "Психология|Қысқа үзілістер зейінді сақтап, шаршауды азайтады: сондықтан помодоро жұмыс істейді."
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

        data class Page(val ic: Int, val kicker: String, val title: String, val sub: String, val bg: Int, val path: String, val pomoEnd: Long = 0L)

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

            // 4б) Помодоро: бассаң, автоматты жүреді
            val ph = Pomodoro.phase(ctx)
            if (Pomodoro.running(ctx)) {
                val work = ph == "work"
                out.add(Page(R.drawable.w_i_timer, if (work) "Помодоро · жұмыс" else "Помодоро · үзіліс", "", "Бассаң, тоқтайды", if (work) R.drawable.w_pg_pomo else R.drawable.w_pg_fact, "#pomo", Pomodoro.end(ctx)))
            } else {
                out.add(Page(R.drawable.w_i_timer, "Помодоро", "Бас: 25 минут шоғырлан", "Содан 5 минут үзіліс, өзі жүре береді", R.drawable.w_pg_pomo, "#pomo"))
            }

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

/** Виджет карточкаларын береді: әр карточка виджет биіктігіндей, өз түсімен */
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
            // Виджет биік болса (4x2 және одан үлкен), үлкен әріпті карточка; төмен болса, ықшам
            val big = hDp >= 100
            val v = RemoteViews(ctx.packageName, if (big) R.layout.w_page_l else R.layout.w_page)
            if (Build.VERSION.SDK_INT >= 31) v.setViewLayoutHeight(R.id.w_item, hDp.toFloat(), android.util.TypedValue.COMPLEX_UNIT_DIP)
            v.setInt(R.id.w_page, "setBackgroundResource", p.bg)
            v.setImageViewResource(R.id.w_ic, p.ic)
            v.setTextViewText(R.id.w_k, p.kicker)
            v.setTextViewText(R.id.w_n, "${pos + 1}/${items.size}")
            v.setTextViewText(R.id.w_t, p.title)
            v.setTextViewText(R.id.w_s, p.sub)
            val n = p.title.length
            // Виджет биік болған сайын жазу да өседі: бос орын қалмайды
            val k = (hDp / 130f).coerceIn(1f, 1.8f)
            val sp = android.util.TypedValue.COMPLEX_UNIT_SP
            val base = if (big) (if (n <= 30) 28f else if (n <= 60) 22f else 18f) else (if (n <= 28) 17f else if (n <= 45) 14f else 12f)
            v.setTextViewTextSize(R.id.w_t, sp, if (big) base * k else base)
            if (big) {
                v.setTextViewTextSize(R.id.w_k, sp, 14f * k.coerceAtMost(1.35f))
                v.setTextViewTextSize(R.id.w_s, sp, 16f * k.coerceAtMost(1.4f))
                v.setTextViewTextSize(R.id.w_chr, sp, 52f * k)
            }
            v.setInt(R.id.w_t, "setMaxLines", if (big) (if (hDp >= 150) 5 else 3) else if (n > 45) 3 else 2)
            // Төмен виджетте ұзын тақырыптың астына кіші жолды сыйғызбаймыз
            val subOk = p.sub.isNotEmpty() && (if (big) (hDp >= 150 || n <= 30) else n <= 28)
            v.setViewVisibility(R.id.w_s, if (subOk) android.view.View.VISIBLE else android.view.View.GONE)
            if (p.pomoEnd > 0) {
                v.setViewVisibility(R.id.w_t, android.view.View.GONE)
                v.setViewVisibility(R.id.w_chr, android.view.View.VISIBLE)
                v.setChronometerCountDown(R.id.w_chr, true)
                v.setChronometer(R.id.w_chr, android.os.SystemClock.elapsedRealtime() + (p.pomoEnd - System.currentTimeMillis()), "%s", true)
            } else {
                v.setViewVisibility(R.id.w_t, android.view.View.VISIBLE)
                v.setViewVisibility(R.id.w_chr, android.view.View.GONE)
            }
            v.setContentDescription(R.id.w_page, listOf(p.kicker, p.title, p.sub).filter { it.isNotEmpty() }.joinToString(". "))
            v.setOnClickFillInIntent(R.id.w_page, Intent().setData(Uri.parse(HubWidget.url(p.path))))
            return v
        }
        override fun getLoadingView(): RemoteViews? = null
        override fun getViewTypeCount() = 2
        override fun getItemId(position: Int) = position.toLong()
        override fun hasStableIds() = false
    }
}
