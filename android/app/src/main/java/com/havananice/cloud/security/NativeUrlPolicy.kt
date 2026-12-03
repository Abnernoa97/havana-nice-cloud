package com.havananice.cloud

import java.net.URI
import org.json.JSONObject

/** Canonical origin and media routes shared by native bridges. */
object NativeUrlPolicy {
    private val origin = URI(AppConfig.BASE_URL)
    private fun parse(value: String): URI? = runCatching { URI(value) }.getOrNull()
    private fun https(uri: URI): Boolean =
        uri.scheme.equals("https", true) && uri.host != null &&
        uri.rawUserInfo == null && (uri.port == -1 || uri.port == 443)
    fun isCloudOrigin(value: String): Boolean =
        parse(value)?.let { https(it) && it.host.equals(origin.host, true) } == true
    fun isGoogleAuthorization(value: String): Boolean =
        parse(value)?.let { https(it) && it.host.equals("accounts.google.com", true) } == true
    fun isExternalHttps(value: String): Boolean = parse(value)?.let(::https) == true

    fun mediaUrl(value: String, allowAudio: Boolean = false, downloadOnly: Boolean = false, thumbnail: Boolean = false): String? {
        if (value.startsWith("//") || value.contains('\\')) return null
        val absolute = if (value.startsWith("/")) AppConfig.BASE_URL + value else value
        val uri = parse(absolute) ?: return null
        if (!isCloudOrigin(absolute) || uri.rawFragment != null) return null
        val path = uri.rawPath ?: return null
        val category = if (allowAudio) "(media|audio)" else "media"
        val action = if (thumbnail) "thumbnail" else "content"
        if (!Regex("^/api/$category/[^/]+/$action$").matches(path)) return null
        if (downloadOnly && uri.rawQuery != "download=1") return null
        return absolute
    }

    fun isValidVideoPlaylist(payload: String): Boolean = runCatching {
        val items = JSONObject(payload).getJSONArray("items")
        items.length() > 0 && (0 until items.length()).all { index ->
            val item = items.getJSONObject(index)
            mediaUrl(item.optString("url")) != null &&
                (item.optString("posterUrl").isBlank() || mediaUrl(item.optString("posterUrl"), thumbnail = true) != null)
        }
    }.getOrDefault(false)
}
