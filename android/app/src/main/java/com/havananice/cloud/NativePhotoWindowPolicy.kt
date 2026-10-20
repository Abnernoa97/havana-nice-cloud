package com.havananice.cloud

/**
 * Plans the native photo viewer's working set WITHOUT fetching, decoding or
 * storing anything. It never schedules speculative network requests.
 *
 * A viewer may prepare at most the current photo and its immediate photo
 * neighbors, and only for the explicitly authenticated account. A video in
 * the sequence is not silently downloaded or decoded as a photo.
 *
 * This pure Kotlin planner is deliberately inert until a native viewer
 * controller has been implemented and visually verified.
 */
internal object NativePhotoWindowPolicy {
    data class Item(
        val key: String,
        val accountId: String,
        val version: String,
        val mimeType: String,
        val isTrashed: Boolean = false,
    )

    data class Plan(
        val active: Item?,
        val adjacent: List<Item>,
    ) {
        val all: List<Item> get() = listOfNotNull(active) + adjacent
    }

    fun plan(
        playlist: List<Item>,
        index: Int,
        verifiedAccountId: String,
    ): Plan {
        if (verifiedAccountId.isBlank() || index !in playlist.indices) {
            return Plan(active = null, adjacent = emptyList())
        }

        fun eligible(item: Item?): Boolean =
            item != null &&
                item.key.isNotBlank() &&
                item.accountId == verifiedAccountId &&
                item.version.isNotBlank() &&
                item.mimeType.lowercase().startsWith("image/") &&
                !item.isTrashed

        val current = playlist[index].takeIf(::eligible)
            ?: return Plan(active = null, adjacent = emptyList())
        val adjacent = buildList {
            val visited = mutableSetOf(current.key)
            for (position in listOf(index - 1, index + 1)) {
                val candidate = playlist.getOrNull(position) ?: continue
                if (eligible(candidate) && visited.add(candidate.key)) add(candidate)
            }
        }
        return Plan(active = current, adjacent = adjacent)
    }
}
