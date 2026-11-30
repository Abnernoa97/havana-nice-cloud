package com.havananice.cloud

import java.util.Locale

/** Same exact admission policy as browser and Worker; no transcoding. */
object NativeAudioPolicy {
    const val MAX_BYTES = 3_000_000_000L
    // Never repeat an audio after its last write became ambiguous.
    fun canRestartExpiredSession(category: String, finalChunkUncertain: Boolean): Boolean =
        category != "audio" || !finalChunkUncertain
    fun canonicalMime(name: String, size: Long, mime: String): String? {
        if (size <= 0L || size > MAX_BYTES || name.contains('/') || name.contains('\\')) return null
        val lower = name.lowercase(Locale.ROOT)
        val expected = when {
            lower.endsWith(".mp3") && lower.length > 4 -> "audio/mpeg"
            lower.endsWith(".m4a") && lower.length > 4 -> "audio/mp4"
            else -> return null
        }
        val type = mime.trim().lowercase(Locale.ROOT)
        if (type.isEmpty() || type == "application/octet-stream") return expected
        val permitted = if (expected == "audio/mp4")
            setOf("audio/mp4", "audio/x-m4a", "audio/m4a", "audio/aac")
        else setOf("audio/mpeg", "audio/mp3", "audio/x-mpeg")
        return expected.takeIf { type in permitted }
    }
}
