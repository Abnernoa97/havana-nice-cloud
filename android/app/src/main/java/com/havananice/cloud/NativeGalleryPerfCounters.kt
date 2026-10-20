package com.havananice.cloud

/**
 * Ephemeral native media counters, never persisted and never tied to a user.
 * No URL, file ID, photo name, cookie, account or access token may enter here.
 *
 * Counts refer only to nativePilot image requests; they are not FPS values,
 * and "network started" is not equivalent to a photo becoming visible.
 */
internal object NativeGalleryPerfCounters {
    private var thumbnailHits = 0L
    private var thumbnailMisses = 0L
    private var previewHits = 0L
    private var previewMisses = 0L
    private var upstreamFailures = 0L
    private var upstreamFirstByteSamples = 0L
    private var upstreamFirstByteElapsedMs = 0L

    @Synchronized
    fun cacheResult(tier: NativeGalleryRoutePolicy.Tier, hit: Boolean) {
        when (tier) {
            NativeGalleryRoutePolicy.Tier.THUMBNAIL ->
                if (hit) thumbnailHits++ else thumbnailMisses++
            NativeGalleryRoutePolicy.Tier.DISPLAY_PREVIEW ->
                if (hit) previewHits++ else previewMisses++
        }
    }

    @Synchronized
    fun firstByte(elapsedMs: Long) {
        if (elapsedMs < 0 || elapsedMs > 120_000L) return
        upstreamFirstByteSamples++
        upstreamFirstByteElapsedMs += elapsedMs
    }

    @Synchronized
    fun upstreamFailure() { upstreamFailures++ }

    @Synchronized
    fun report(): String = buildString {
        appendLine("HAVANA CLOUD NATIVE MEDIA — PILOT METRICS (RAM ONLY)")
        appendLine("thumbnail cache hit/miss: $thumbnailHits/$thumbnailMisses")
        appendLine("preview cache hit/miss: $previewHits/$previewMisses")
        appendLine("upstream errors: $upstreamFailures")
        appendLine("first-byte samples: $upstreamFirstByteSamples")
        appendLine("mean upstream first-byte ms: " +
            if (upstreamFirstByteSamples > 0)
                upstreamFirstByteElapsedMs / upstreamFirstByteSamples
            else "N/A")
        appendLine("Not FPS. No media IDs, URLs, cookies, names or credentials recorded.")
    }

    @Synchronized
    fun reset() {
        thumbnailHits=0
        thumbnailMisses=0
        previewHits=0
        previewMisses=0
        upstreamFailures=0
        upstreamFirstByteSamples=0
        upstreamFirstByteElapsedMs=0
    }
}
