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

        // Өлшемге қарай макетті лаунчер сияқты таңдаймыз
        fun size(h: Int) = HubWidget.Size.values().last { h >= it.minHeight }
        listOf(
            Triple("1-4x2", base, 360 to 178),
            Triple("2-small-long", long, 300 to 140),
            Triple("3-running", busy, 360 to 178),
            Triple("4-empty-break", empty, 360 to 260),
            Triple("5-4x1", base, 360 to 80),
            Triple("6-edge-full", long, 300 to 176),
            Triple("7-edge-mid", busy, 300 to 115),
            Triple("8-edge-tiny", busy, 250 to 52),
            Triple("9-edge-compact", base, 250 to 68),
        ).forEach { (name, d, wh) ->
            val (w, h) = wh
            shot("$theme-$name", HubWidget.render(ctx, d, size(h)).apply(ctx, FrameLayout(ctx)), w, h)
        }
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
