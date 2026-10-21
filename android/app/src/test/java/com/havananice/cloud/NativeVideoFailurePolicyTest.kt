package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test

class NativeVideoFailurePolicyTest {
    private fun decision(code: Int? = null, message: String = "", retried: Boolean = false) =
        NativeVideoFailurePolicy.classify(code, message, retried)

    @Test fun authenticationDoesNotRetryAsAnUnauthenticatedNetworkRequest() {
        assertEquals(NativeVideoFailurePolicy.Action.REAUTHENTICATE, decision(401))
        assertEquals(NativeVideoFailurePolicy.Action.REAUTHENTICATE, decision(403))
    }

    @Test fun missingVideoIsDistinctFromTransientNetworkError() {
        assertEquals(NativeVideoFailurePolicy.Action.FILE_MISSING, decision(404))
        assertEquals(NativeVideoFailurePolicy.Action.FILE_MISSING, decision(410))
        assertEquals(NativeVideoFailurePolicy.Action.THROTTLED_WAIT, decision(429))
        assertEquals(NativeVideoFailurePolicy.Action.RETRY_NETWORK_ONCE, decision(503))
        assertEquals(NativeVideoFailurePolicy.Action.MANUAL_DIAGNOSIS, decision(503, retried = true))
    }

    @Test fun cloudflareRetryAfterSuppressesRepeatRequestOnQuotaExceeded() {
        assertEquals(
            NativeVideoFailurePolicy.Action.THROTTLED_WAIT,
            NativeVideoFailurePolicy.classify(
                httpStatus=503, retryAfterHeader="3600",
            ),
        )
        assertEquals(
            NativeVideoFailurePolicy.Action.THROTTLED_WAIT,
            NativeVideoFailurePolicy.classify(
                httpStatus=502, retryAfterHeader="Wed, 21 Oct 2026 00:00:00 GMT",
            ),
        )
        assertEquals(
            NativeVideoFailurePolicy.Action.RETRY_NETWORK_ONCE,
            NativeVideoFailurePolicy.classify(httpStatus=503, retryAfterHeader=null),
        )
        assertEquals(
            NativeVideoFailurePolicy.Action.RETRY_NETWORK_ONCE,
            NativeVideoFailurePolicy.classify(httpStatus=503, retryAfterHeader=" "),
        )
    }

    @Test fun knownVivoHevcHdrCapabilityErrorDoesNotLoopRecreatingPlayer() {
        assertEquals(
            NativeVideoFailurePolicy.Action.DEVICE_DECODER_UNSUPPORTED,
            decision(message = "MediaCodecVideoRenderer: video/hevc, BT2020, 10bit; format_supported=NO_EXCEEDS_CAPABILITIES")
        )
        assertEquals(
            NativeVideoFailurePolicy.Action.DEVICE_DECODER_UNSUPPORTED,
            decision(message = "Decoder unsupported for video/hevc HDR 10bit")
        )
    }

    @Test fun releasedCodecSurfaceRecoveryIsBoundedToOneAttempt() {
        val error = "MediaCodec.setOutputSurface on codec in Released state"
        assertEquals(NativeVideoFailurePolicy.Action.REBUILD_PLAYER_ONCE, decision(message=error))
        assertEquals(NativeVideoFailurePolicy.Action.MANUAL_DIAGNOSIS,
            decision(message=error, retried=true))
    }

    @Test fun unidentifiedFailuresNeverInventAnAutomaticFix() {
        assertEquals(NativeVideoFailurePolicy.Action.MANUAL_DIAGNOSIS, decision())
        assertEquals(NativeVideoFailurePolicy.Action.MANUAL_DIAGNOSIS,
            decision(message="Unknown data source error: cannot load movie"))
    }
}
