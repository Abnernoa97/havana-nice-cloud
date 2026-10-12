package com.havananice.cloud

/**
 * A failure during an offline video open cannot establish that the video codec
 * is unsupported. Distinguish network recovery from a decoder failure observed
 * with a validated Internet connection. Pure, side-effect-free logic.
 */
internal enum class VideoFailureKind {
    OFFLINE,
    CONNECTION,
    CODEC_LIMIT,
    STALLED,
    OTHER,
}

internal object VideoPlaybackRecovery {
    fun classify(
        hasValidatedInternet: Boolean,
        networkError: Boolean,
        decoderError: Boolean,
        softwareFallbackAttempted: Boolean,
    ): VideoFailureKind {
        if (!hasValidatedInternet) return VideoFailureKind.OFFLINE
        if (networkError) return VideoFailureKind.CONNECTION
        if (decoderError && softwareFallbackAttempted) return VideoFailureKind.CODEC_LIMIT
        return VideoFailureKind.OTHER
    }

    fun shouldAutoRetryAfterReconnect(
        failure: VideoFailureKind,
        internetRestored: Boolean,
        alreadyRetried: Boolean,
    ): Boolean =
        (failure == VideoFailureKind.OFFLINE || failure == VideoFailureKind.CONNECTION) &&
            internetRestored && !alreadyRetried
}
