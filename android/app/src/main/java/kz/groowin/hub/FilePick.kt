package kz.groowin.hub

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import android.util.Base64
import android.webkit.WebView
import org.json.JSONObject

/**
 * Маэстроға құжат беру: жүйенің файл таңдау терезесі (Google Drive, Жүктеулер, т.б.).
 * Google тексеруі керек емес: қолданушы өзі таңдаған бір файлды ғана оқимыз.
 * Google Docs (виртуал файл) .docx не мәтін болып экспортталады.
 * Нәтиже: window.__file(атауы, mime, base64) не window.__file(null, қате)
 */
object FilePick {
    const val REQ = 91
    private const val MAX = 6 * 1024 * 1024
    private val TYPES = arrayOf(
        "text/*", "application/pdf", "application/json",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/vnd.google-apps.document",
    )

    fun pick(a: Activity) {
        // CATEGORY_OPENABLE қоспаймыз: әйтпесе Google Docs файлдары таңдалмайды
        val i = Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES, TYPES)
        try { a.startActivityForResult(i, REQ) } catch (_: Exception) {}
    }

    fun onResult(a: Activity, web: WebView, ok: Boolean, data: Intent?) {
        val uri = data?.data
        if (!ok || uri == null) return send(web, null, null, "")
        Thread {
            try {
                var name = "құжат"
                a.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c -> if (c.moveToFirst()) name = c.getString(0) ?: name }
                var mime = a.contentResolver.getType(uri) ?: ""
                val bytes = if (virtual(a, uri)) {
                    // Google Docs: қолдау бар түрге айналдырамыз
                    val offered = a.contentResolver.getStreamTypes(uri, "*/*")?.toList() ?: emptyList()
                    val want = listOf("text/plain", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/pdf").firstOrNull { it in offered }
                        ?: throw Exception("бұл файл түрін оқи алмаймын")
                    mime = want
                    a.contentResolver.openTypedAssetFileDescriptor(uri, want, null)!!.createInputStream().use { read(it) }
                } else a.contentResolver.openInputStream(uri)!!.use { read(it) }
                send(web, name, mime, Base64.encodeToString(bytes, Base64.NO_WRAP))
            } catch (e: Exception) {
                send(web, null, null, e.message ?: "оқылмады")
            }
        }.start()
    }

    private fun virtual(a: Activity, uri: Uri): Boolean = try {
        DocumentsContract.isDocumentUri(a, uri) && (a.contentResolver.query(uri, arrayOf(DocumentsContract.Document.COLUMN_FLAGS), null, null, null)?.use { c ->
            c.moveToFirst() && (c.getInt(0) and DocumentsContract.Document.FLAG_VIRTUAL_DOCUMENT) != 0
        } ?: false)
    } catch (_: Exception) { false }

    private fun read(s: java.io.InputStream): ByteArray {
        val out = java.io.ByteArrayOutputStream()
        val buf = ByteArray(65536)
        while (true) {
            val n = s.read(buf)
            if (n < 0) break
            out.write(buf, 0, n)
            if (out.size() > MAX) throw Exception("файл тым үлкен (6 МБ-тан аз болсын)")
        }
        return out.toByteArray()
    }

    private fun send(web: WebView, name: String?, mime: String?, data: String) {
        web.post {
            val js = if (name == null) "window.__file && window.__file(null, null, ${JSONObject.quote(data)})"
            else "window.__file && window.__file(${JSONObject.quote(name)}, ${JSONObject.quote(mime ?: "")}, ${JSONObject.quote(data)})"
            web.evaluateJavascript(js, null)
        }
    }
}
