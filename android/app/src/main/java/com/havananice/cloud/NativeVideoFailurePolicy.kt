package com.havananice.cloud

/**
 * Media3 error-routing policy; metadata only and NO automatic retry.
 *
 * The caller can later make a bounded decision with Media3's exact error
 * code and HTTP status. Only the nativePilot viewer should activate this
 * after functional/visual review; current production player is untouched.
 */
internal object NativeVideoFailurePolicy {
    enum class Action {
        REAUTHENTICATE,
        FILE_MISSING,
        RETRY_NETWORK_ONCE,
        THROTTLED_WAIT,
        DEVICE_DECODER_UNSUPPORTED,
        REBUILD_PLAYER_ONCE,
        MANUAL_DIAGNOSIS,
    }

    fun classify(
        httpStatus: Int? = null,
        diagnostic: String = "",
        retryAlreadyAttempted: Boolean = false,
        retryAfterHeader: String? = null,
    ): Action {
        when (httpStatus) {
            401, 403 -> return Action.REAUTHENTICATE
            404, 410 -> return Action.FILE_MISSING
            429 -> return Action.THROTTLED_WAIT
            408, 500, 502, 503, 504 -> {
                // Cloudflare may return 503 with Retry-After until the daily
                // quota reset. Retrying after 650ms would only double the
                // request load while no playback could possibly recover.
                if (!retryAfterHeader.isNullOrBlank()) return Action.THROTTLED_WAIT
                return if (retryAlreadyAttempted) Action.MANUAL_DIAGNOSIS
                else Action.RETRY_NETWORK_ONCE
            }
        }
        val message = diagnostic.lowercase()
        if (
            message.contains("no_exceeds_capabilities") ||
            message.contains("format_exceeds_capabilities") ||
            message.contains("hevc") && message.contains("unsupported") ||
            message.contains("decoder") && message.contains("unsupported")
        ) return Action.DEVICE_DECODER_UNSUPPORTED
        if (
            message.contains("setoutputsurface") &&
            message.contains("released state")
        ) {
            return if (retryAlreadyAttempted) Action.MANUAL_DIAGNOSIS
            else Action.REBUILD_PLAYER_ONCE
        }
        return Action.MANUAL_DIAGNOSIS
    }
}
