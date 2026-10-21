package com.havananice.cloud

import java.net.URI

/**
 * Pilot-only, network-free admission policy for the future visible swipe host.
 *
 * The native Canvas receives ONLY versioned preview URLs from the existing
 * HTTPS origin; it cannot accept originals, videos, arbitrary WebView URLs,
 * images from another origin or unverified adjacent frames.
 *
 * This object does NOT claim that a URL is authorized: the existing
 * NativePhotoBitmapEngine must independently enforce cookie/session freshness
 * and read the bytes from the authenticated private preview cache.
 */
internal object NativePilotSwipeWindowPolicy {
    data class Window(
        val selected: String,
        val previous: String?,
        val next: String?,
        val viewportHeight: Double,
        val topInset: Double,
        val bottomInset: Double,
    ) {
        val topFraction: Double get() = topInset / viewportHeight
        val bottomFraction: Double get() = bottomInset / viewportHeight
    }

    private val PREVIEW_PATH = Regex("^/api/media/[^/]+/preview$")

    fun validate(
        origin: String,
        selected: String?,
        previous: String?,
        next: String?,
        viewportHeight: Double,
        topInset: Double,
        bottomInset: Double,
        viewerVisible: Boolean,
        modalVisible: Boolean,
    ): Window? {
        if (!viewerVisible || modalVisible ||
            !viewportHeight.isFinite() || viewportHeight !in 200.0..4000.0 ||
            !topInset.isFinite() || !bottomInset.isFinite() ||
            topInset < 0.0 || bottomInset < 0.0 ||
            topInset > viewportHeight * 0.35 ||
            bottomInset > viewportHeight * 0.35 ||
            topInset + bottomInset >= viewportHeight * 0.7
        ) return null

        val selectedUrl = eligibleUrl(origin, selected) ?: return null
        val beforeUrl = eligibleUrl(origin, previous)?.takeUnless { it == selectedUrl }
        val afterUrl = eligibleUrl(origin, next)?.takeUnless {
            it == selectedUrl || it == beforeUrl
        }
        return Window(
            selectedUrl, beforeUrl, afterUrl, viewportHeight, topInset, bottomInset,
        )
    }

    private fun eligibleUrl(origin: String, raw: String?): String? {
        if (raw.isNullOrBlank() || raw.length > 2048) return null
        val base = runCatching { URI(origin) }.getOrNull() ?: return null
        val url = runCatching { URI(raw) }.getOrNull() ?: return null
        if (base.scheme != "https" || url.scheme != "https" ||
            base.host.isNullOrBlank() || url.host == null ||
            !base.host.equals(url.host, ignoreCase = true) ||
            base.port != url.port || url.rawUserInfo != null ||
            url.rawFragment != null || !url.isAbsolute ||
            !PREVIEW_PATH.matches(url.rawPath.orEmpty())
        ) return null
        // A version is required to prevent stale/ambiguous neighboring pixels.
        val versions = url.rawQuery.orEmpty().split("&").filter { it.startsWith("v=") }
        if (versions.size != 1 || versions.single().length <= 2) return null
        return raw
    }
}

/**
 * Cancels an entire decoded window atomically on gallery changes, logout or
 * a new DOM snapshot. An asynchronous bitmap callback is valid only for its
 * exact lease and one of the three expected frame URLs.
 */
internal class NativePilotSwipeWindowLease {
    private var generation = 0L
    private var window: NativePilotSwipeWindowPolicy.Window? = null

    fun begin(next: NativePilotSwipeWindowPolicy.Window?): Long {
        generation++
        window = next
        return generation
    }

    fun accepts(token: Long, url: String): Boolean {
        val candidate = window ?: return false
        return token == generation &&
            (candidate.selected == url || candidate.previous == url || candidate.next == url)
    }

    fun neighbor(
        token: Long,
        destination: NativePilotSwipePhysics.Destination,
        decodedUrls: Set<String>,
    ): String? {
        val candidate = window ?: return null
        if (token != generation || candidate.selected !in decodedUrls) return null
        val target = when (destination) {
            NativePilotSwipePhysics.Destination.PREVIOUS -> candidate.previous
            NativePilotSwipePhysics.Destination.NEXT -> candidate.next
            NativePilotSwipePhysics.Destination.CURRENT -> null
        }
        return target?.takeIf { it in decodedUrls }
    }

    fun invalidate() {
        begin(null)
    }
}
