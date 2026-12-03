package com.havananice.cloud

import org.json.JSONObject

internal data class NativeVideoItem(
    val key: String,
    val name: String,
    val url: String,
    val posterUrl: String?,
)

internal data class NativePlaylist(
    val items: List<NativeVideoItem>,
    val index: Int,
)

internal fun parsePlaylist(payload: String): NativePlaylist? {
    return runCatching {
        val root = JSONObject(payload)
        val itemsJson = root.optJSONArray("items") ?: return@runCatching null

        val items = buildList {
            for (index in 0 until itemsJson.length()) {
                val item = itemsJson.optJSONObject(index) ?: continue
                val key = item.optString("key")
                val rawUrl = item.optString("url")
                val rawPoster = item.optString("posterUrl")
                val name = item.optString("name", "VIDEO")

                if (key.isBlank() || rawUrl.isBlank()) continue

                add(
                    NativeVideoItem(
                        key = key,
                        name = name,
                        url = if (rawUrl.startsWith("/")) AppConfig.BASE_URL + rawUrl else rawUrl,
                        posterUrl = rawPoster.takeIf { it.isNotBlank() },
                    ),
                )
            }
        }

        if (items.isEmpty()) return@runCatching null

        NativePlaylist(
            items = items,
            index = root.optInt("index", 0).coerceIn(0, items.lastIndex),
        )
    }.getOrNull()
}
