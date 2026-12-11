package com.havananice.cloud

import org.junit.Assert.assertEquals
import org.junit.Test

class NativeDrimePosterTimeTest {
    @Test fun alternateFrameIsInsideClipAndBounded() {
        for (duration in listOf(-1L, 0L, 199L))
            assertEquals(0L, NativeDrimeThumbnail.posterSampleTimeUs(duration))
        assertEquals(50_000L, NativeDrimeThumbnail.posterSampleTimeUs(200L))
        assertEquals(250_000L, NativeDrimeThumbnail.posterSampleTimeUs(1000L))
        assertEquals(1_000_000L, NativeDrimeThumbnail.posterSampleTimeUs(4000L))
        assertEquals(1_000_000L, NativeDrimeThumbnail.posterSampleTimeUs(Long.MAX_VALUE))
    }
}
