package com.havananice.cloud

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeDrimePosterTimeTest {
    @Test fun alternateFramesAreDistinctInsideClipAndBounded() {
        for (duration in listOf(-1L, 0L, 199L))
            assertTrue(NativeDrimeThumbnail.posterSampleTimesUs(duration).isEmpty())
        assertEquals(listOf(50_000L, 100_000L, 150_000L), NativeDrimeThumbnail.posterSampleTimesUs(200L))
        assertEquals(listOf(250_000L, 500_000L, 750_000L), NativeDrimeThumbnail.posterSampleTimesUs(1000L))
        assertEquals(listOf(1_000_000L, 2_000_000L, 3_000_000L), NativeDrimeThumbnail.posterSampleTimesUs(4000L))
        assertEquals(listOf(1_000_000L, 10_000_000L, 30_000_000L), NativeDrimeThumbnail.posterSampleTimesUs(Long.MAX_VALUE))
        for (duration in 200L..10_000L) {
            val times = NativeDrimeThumbnail.posterSampleTimesUs(duration)
            assertTrue(times.size <= 3 && times.distinct() == times)
            assertTrue(times.all { it > 0 && it < duration * 1000L && it <= 30_000_000L })
        }
    }
}
