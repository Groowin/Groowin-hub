package kz.groowin.hub

import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import android.widget.FrameLayout
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import java.time.LocalDate

/** Виджетті әртүрлі көлемде PNG етіп салады: build/widget-preview/. Дизайнды телефонсыз тексеру үшін. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class WidgetPreviewTest {
    @Test
    @Config(qualifiers = "w392dp-h850dp-xxhdpi")
    fun light() = renderAll("light")

    @Test
    @Config(qualifiers = "w392dp-h850dp-night-xxhdpi")
    fun dark() = renderAll("dark")

    private fun renderAll(theme: String) {
        val ctx = RuntimeEnvironment.getApplication()
        val today = LocalDate.now().toString()
        ctx.getSharedPreferences("groowin", 0).edit()
            .putString("plan", """[{"due":"$today","task":"Физика сабағына дайындық: Ом заңы"},{"due":"$today","task":"ҚМЖ жазу"},{"due":"2000-01-01","task":"Тест тексеру"}]""")
            .putString("w_en", """{"day":"$today","today":4,"streak":12}""")
            .apply()
        val base = HubWidget.data(ctx)
        val long = base.copy(factKicker = "Астрономия", fact = "Галактикамыз Құс жолында жүздеген миллиард жұлдыз бар екені есептелген, Күн соның бірі.")
        val busy = base.copy(pomo = "work", pomoEnd = System.currentTimeMillis() + 24 * 60_000L + 59_000L, pomoDone = 1)
        val empty = base.copy(planCount = 0, late = 0, next = "", streak = 0, pomo = "break", pomoEnd = System.currentTimeMillis() + 4 * 60_000L)

        shot("$theme-1-4x2", HubWidget.render(ctx, base, false).apply(ctx, FrameLayout(ctx)), 360, 178)
        shot("$theme-2-4x2-small-long", HubWidget.render(ctx, long, false).apply(ctx, FrameLayout(ctx)), 300, 140)
        shot("$theme-3-4x2-running", HubWidget.render(ctx, busy, false).apply(ctx, FrameLayout(ctx)), 360, 178)
        shot("$theme-4-4x3-empty-break", HubWidget.render(ctx, empty, false).apply(ctx, FrameLayout(ctx)), 360, 260)
        shot("$theme-5-4x1", HubWidget.render(ctx, base, true).apply(ctx, FrameLayout(ctx)), 360, 80)
    }

    private fun shot(name: String, view: View, wDp: Int, hDp: Int) {
        val ctx = view.context
        val d = ctx.resources.displayMetrics.density
        val w = (wDp * d).toInt()
        val h = (hDp * d).toInt()
        val root = FrameLayout(ctx)
        root.addView(view, FrameLayout.LayoutParams(w, h))
        val ws = View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY)
        val hs = View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.EXACTLY)
        repeat(2) { root.measure(ws, hs); root.layout(0, 0, w, h) }
        val pad = (12 * d).toInt()
        val bmp = Bitmap.createBitmap(w + pad * 2, h + pad * 2, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        c.drawColor(0xFF4A5568.toInt()) // тұсқағаз орнына
        c.translate(pad.toFloat(), pad.toFloat())
        root.draw(c)
        val dir = File("build/widget-preview").apply { mkdirs() }
        File(dir, "$name.png").outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }
}
