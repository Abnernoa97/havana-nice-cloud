package com.havananice.cloud

import java.io.ByteArrayOutputStream
import java.io.IOException
import okhttp3.HttpUrl.Companion.toHttpUrl
import org.json.JSONObject

internal class NativeOriginalUnauthorized : IOException()

/** Canonical authenticated catalog matcher for download and local open.
 * No stale cached response or client-supplied catalog can authorize playback. */
internal class NativeOriginalAuthorization(
    private val network: NativeOfflineNetwork,
    private val wifiOnly: Boolean,
    private val shouldContinue: () -> Boolean
) {
    fun currentSession(binding: String): String {
        val cookie = network.sessionCookie() ?: throw NativeOriginalUnauthorized()
        if (NativeOriginalSelection.fingerprint(cookie) != binding) throw NativeOriginalUnauthorized()
        return cookie
    }

    fun matchesCatalog(media: NativeOriginalMedia, binding: String): Boolean =
        readCatalogItem(media.kind, media.mediaKey, binding)?.storageId() == media.storageId()

    fun readCatalogItem(mediaKind: NativeOfflineFiles.Kind, mediaKey: String, binding: String): NativeOriginalMedia? {
        val cookie = currentSession(binding)
        val kind = when (mediaKind) {
            NativeOfflineFiles.Kind.VIDEO -> "video"
            NativeOfflineFiles.Kind.AUDIO -> "audio"
            else -> return null
        }
        val url = AppConfig.BASE_URL.toHttpUrl().newBuilder()
            .addPathSegments("api/catalog/item").addQueryParameter("kind",kind)
            .addQueryParameter("key",mediaKey).build()
        network.client(40,wifiOnly).newCall(network.request(url.toString(),cookie).build())
            .execute().use { response ->
                if (response.code in listOf(401,403)) throw NativeOriginalUnauthorized()
                if (response.code != 200) throw IOException("catalog_item_unavailable")
                val body = response.body ?: throw IOException("catalog_item_missing")
                val data = body.byteStream().use { input ->
                    val out = ByteArrayOutputStream()
                    val buffer = ByteArray(4096)
                    while (true) {
                        if (!shouldContinue()) throw IOException("network_changed")
                        val read = input.read(buffer)
                        if (read < 0) break
                        if (read == 0 || out.size() + read > 32768) throw IOException("catalog_item_invalid")
                        out.write(buffer,0,read)
                    }
                    JSONObject(out.toString("UTF-8"))
                }
                if (!shouldContinue() || currentSession(binding) != cookie) throw IOException("catalog_session_changed")
                if (!data.has("item")) throw IOException("catalog_item_invalid")
                if (data.isNull("item")) return null
                val row = data.optJSONObject("item") ?: throw IOException("catalog_item_invalid")
                if (row.optString("key") != mediaKey) throw IOException("catalog_item_invalid")
                return NativeOriginalSelection.parse(mediaKind,row)
            }
    }

    /** Only a complete, fresh catalog is evidence of absence. A malformed
     * item or duplicate key makes the snapshot inconclusive, never empty. */
    fun catalog(kind: NativeOfflineFiles.Kind, binding: String): Map<String,String?> =
        catalogMedia(kind,binding).mapValues { it.value?.storageId() }

    fun catalogMedia(kind: NativeOfflineFiles.Kind, binding: String): Map<String,NativeOriginalMedia?> {
        val endpoint = if (kind == NativeOfflineFiles.Kind.AUDIO) "/api/audio" else "/api/bootstrap"
        val cookie = currentSession(binding)
        network.client(40,wifiOnly).newCall(network.request(AppConfig.BASE_URL + endpoint,cookie).build())
            .execute().use { response ->
                if (response.code in listOf(401,403)) throw NativeOriginalUnauthorized()
                if (response.code != 200) throw IOException("catalog_unavailable")
                val body = response.body ?: throw IOException("catalog_missing")
                val raw = body.byteStream().use { input ->
                    val out = ByteArrayOutputStream()
                    val buffer = ByteArray(64 * 1024)
                    while (true) {
                        if (!shouldContinue()) throw IOException("network_changed")
                        val read = input.read(buffer)
                        if (read < 0) break
                        if (read == 0 || out.size() + read > 16 * 1024 * 1024)
                            throw IOException("catalog_too_large")
                        out.write(buffer,0,read)
                    }
                    out.toString("UTF-8")
                }
                val items = JSONObject(raw).getJSONArray("items")
                val catalog = linkedMapOf<String,NativeOriginalMedia?>()
                for (index in 0 until items.length()) {
                    val item = items.optJSONObject(index) ?: throw IOException("catalog_invalid")
                    val key = item.optString("key").takeIf { it.isNotBlank() && it != "null" }
                        ?: throw IOException("catalog_key_invalid")
                    if (catalog.containsKey(key)) throw IOException("catalog_duplicate_key")
                    catalog[key] = NativeOriginalSelection.parse(kind,item)
                }
                if (!shouldContinue() || currentSession(binding) != cookie) throw IOException("catalog_session_changed")
                return catalog
            }
    }

}
