package com.havananice.cloud

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class VideoPlaybackRecoveryTest {
    @Test fun offlineNeverBecomesCodecDiagnosis() {
        assertEquals(
            VideoFailureKind.OFFLINE,
            VideoPlaybackRecovery.classify(
                hasValidatedInternet = false, networkError = false,
                decoderError = true, softwareFallbackAttempted = true,
            ),
        )
    }

    @Test fun connectionFailureAndTimeoutRemainRetryable() {
        assertEquals(
            VideoFailureKind.CONNECTION,
            VideoPlaybackRecovery.classify(
                hasValidatedInternet = true, networkError = true,
                decoderError = false, softwareFallbackAttempted = false,
            ),
        )
    }

    @Test fun unsupportedHdrIsConfirmedOnlyAfterSoftwareFallback() {
        assertEquals(
            VideoFailureKind.OTHER,
            VideoPlaybackRecovery.classify(
                hasValidatedInternet = true, networkError = false,
                decoderError = true, softwareFallbackAttempted = false,
            ),
        )
        assertEquals(
            VideoFailureKind.CODEC_LIMIT,
            VideoPlaybackRecovery.classify(
                hasValidatedInternet = true, networkError = false,
                decoderError = true, softwareFallbackAttempted = true,
            ),
        )
    }

    @Test fun nonNetworkErrorIsNotTreatedAsOffline() {
        assertEquals(
            VideoFailureKind.OTHER,
            VideoPlaybackRecovery.classify(
                hasValidatedInternet = true, networkError = false,
                decoderError = false, softwareFallbackAttempted = true,
            ),
        )
    }

    @Test fun onlyNetworkFailuresCanAutoRetryOnce() {
        for (kind in listOf(VideoFailureKind.OFFLINE, VideoFailureKind.CONNECTION)) {
            assertTrue(VideoPlaybackRecovery.shouldAutoRetryAfterReconnect(kind, true, false))
            assertFalse(VideoPlaybackRecovery.shouldAutoRetryAfterReconnect(kind, false, false))
            assertFalse(VideoPlaybackRecovery.shouldAutoRetryAfterReconnect(kind, true, true))
        }
        for (kind in listOf(VideoFailureKind.CODEC_LIMIT, VideoFailureKind.STALLED, VideoFailureKind.OTHER)) {
            assertFalse(VideoPlaybackRecovery.shouldAutoRetryAfterReconnect(kind, true, false))
        }
    }
}
