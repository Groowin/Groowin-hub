package kz.groowin.hub

import android.content.Context
import android.location.Address
import android.location.Geocoder
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

/** Мекенжайды координатаға айналдыру: телефонның өз Geocoder-і (кілтсіз, тегін) */
object Places {
    /** Тек қаланың өзін тапса («Орал»), мекенжай табылмады деп есептейміз: әйтпесе жол қала ортасына сызылады */
    fun precise(a: Address): Boolean =
        !a.thoroughfare.isNullOrBlank() || !a.premises.isNullOrBlank() ||
            (!a.featureName.isNullOrBlank() && a.featureName != a.locality && a.featureName != a.adminArea && a.featureName != a.subAdminArea && a.featureName != a.countryName)

    @Suppress("DEPRECATION")
    fun find(ctx: Context, q: String, city: String, lat: Double, lon: Double): JSONArray {
        val out = JSONArray()
        if (!Geocoder.isPresent()) return out
        val g = Geocoder(ctx, Locale("ru", "KZ"))
        val near = try { g.getFromLocationName("$q, $city", 5, lat - 0.4, lon - 0.6, lat + 0.4, lon + 0.6) } catch (e: Exception) { null }
        var list = near.orEmpty().filter(::precise)
        if (list.isEmpty()) list = (try { g.getFromLocationName(q, 5) } catch (e: Exception) { null }).orEmpty().filter { precise(it) && it.countryCode == "KZ" }
        list.distinctBy { it.getAddressLine(0) }.take(4).forEach {
            out.put(JSONObject().put("name", it.getAddressLine(0) ?: it.featureName).put("lat", it.latitude).put("lon", it.longitude))
        }
        return out
    }
}
