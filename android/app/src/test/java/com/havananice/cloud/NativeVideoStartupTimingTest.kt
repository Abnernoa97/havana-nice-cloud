package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test

class NativeVideoStartupTimingTest {
    @Test fun measuresSingleFirstFramePerVideoWithoutUserInformation() {
        val stats = NativeVideoStartupTiming()
        assertNull(stats.firstFrame(400L))
        stats.begin(1000L)
        assertEquals(185L, stats.firstFrame(1185L))
        assertNull(stats.firstFrame(1800L))
        stats.begin(2000L)
        assertEquals(220L, stats.firstFrame(2220L))
    }

    @Test fun rejectsNegativeInvalidAndUnboundedMeasurements() {
        val stats = NativeVideoStartupTiming()
        stats.begin(-1L)
        assertNull(stats.firstFrame(12L))
        stats.begin(500L)
        assertNull(stats.firstFrame(499L))
        assertNull(stats.firstFrame(600_000L))
        assertEquals(80L, stats.firstFrame(580L))
    }
}
