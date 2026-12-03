package com.havananice.cloud

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeAudioPolicyTest {
    @Test fun expiredSessionOnlyRestartsWhenSafe() {
        assertFalse(NativeAudioPolicy.canRestartExpiredSession("audio", true))
        assertTrue(NativeAudioPolicy.canRestartExpiredSession("audio", false))
        assertFalse(NativeAudioPolicy.canRestartExpiredSession("gallery", true))
        assertTrue(NativeAudioPolicy.canRestartExpiredSession("gallery", false))
    }

    @Test fun exactLimitAndCanonicalMime() {
        assertEquals("audio/mp4", NativeAudioPolicy.canonicalMime("Track.M4A", 3_000_000_000L, "audio/x-m4a"))
        assertEquals("audio/mpeg", NativeAudioPolicy.canonicalMime("Track.mp3", 1L, "application/octet-stream"))
        assertNull(NativeAudioPolicy.canonicalMime("Track.mp3", 3_000_000_001L, "audio/mpeg"))
        assertNull(NativeAudioPolicy.canonicalMime("Track.m4a", 5L, "video/mp4"))
        assertNull(NativeAudioPolicy.canonicalMime("Track.wav", 5L, "audio/wav"))
        assertNull(NativeAudioPolicy.canonicalMime("../Track.mp3", 5L, "audio/mpeg"))
        assertNull(NativeAudioPolicy.canonicalMime("Track.mp3", 0L, "audio/mpeg"))
    }
}
