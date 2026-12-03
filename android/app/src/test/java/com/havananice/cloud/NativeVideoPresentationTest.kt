package com.havananice.cloud

import org.junit.Assert.assertEquals
import org.junit.Test

class NativeVideoPresentationTest {
    @Test fun durationFormattingPreservesExistingDisplay() {
        assertEquals("0:00", formatTime(-1))
        assertEquals("0:00", formatTime(999))
        assertEquals("0:01", formatTime(1000))
        assertEquals("59:59", formatTime(3599999))
        assertEquals("1:00:00", formatTime(3600000))
        assertEquals("2:01:09", formatTime(7269000))
    }
}
