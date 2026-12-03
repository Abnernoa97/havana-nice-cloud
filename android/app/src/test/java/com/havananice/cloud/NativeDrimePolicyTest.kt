package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test

class NativeDrimePolicyTest {
    @Test fun boundedPartsAndProviderIsolation() {
        val p = NativeDrimePolicy.PART_BYTES.toLong()
        assertEquals(1, NativeDrimePolicy.parts(p))
        assertEquals(2, NativeDrimePolicy.parts(p + 64))
        assertEquals(64, NativeDrimePolicy.partLength(p + 64, 2))
        assertTrue(NativeDrimePolicy.eligible("gallery", "a.mp4", p, "video/mp4", null, "ROOT"))
        assertFalse(NativeDrimePolicy.eligible("audio", "a.mp3", p, "audio/mpeg", null, "ROOT"))
        assertFalse(NativeDrimePolicy.eligible("gallery", "../a.mp4", p, "video/mp4", null, "ROOT"))
        assertTrue(NativeDrimePolicy.canFallback(true, false, false, false))
        assertFalse(NativeDrimePolicy.canFallback(false, false, false, false))
        assertFalse(NativeDrimePolicy.canFallback(true, false, true, false))
        assertFalse(NativeDrimePolicy.canFallback(true, null, false, false))
        assertTrue(NativeDrimePolicy.validReceipt("drime:abc", "drime", "drime:primary", "abc", 123L, 123L, "sha", "sha", "1"))
        assertFalse(NativeDrimePolicy.validReceipt("drime:abc", "google", "drime:primary", "abc", 123L, 123L, "sha", "sha", "1"))
    }
}
