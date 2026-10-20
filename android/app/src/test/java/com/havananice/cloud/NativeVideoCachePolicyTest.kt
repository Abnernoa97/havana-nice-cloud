package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test

class NativeVideoCachePolicyTest {
    @Test fun isolatesAccountsAndNeverEmbedsSensitiveCookies() {
        val cookieA = "hn_session=test-only-secret-A"
        val cookieB = "hn_session=test-only-secret-B"
        val a = NativeVideoCachePolicy.privateDirectoryName(cookieA)!!
        val b = NativeVideoCachePolicy.privateDirectoryName(cookieB)!!
        assertNotEquals(a,b)
        assertEquals(a,NativeVideoCachePolicy.privateDirectoryName(cookieA))
        assertTrue(a.matches(Regex("hn_video_cache_nativepilot_v2_[a-f0-9]{32}")))
        assertFalse(a.contains("secret"))
        assertFalse(a.contains("hn_session"))
    }

    @Test fun anonymousRequestsMustNotPersistVideoSegments() {
        assertNull(NativeVideoCachePolicy.privateDirectoryName(""))
        assertFalse(NativeVideoCachePolicy.canCache("   "))
        assertEquals(96L * 1024L * 1024L,NativeVideoCachePolicy.MAX_PILOT_SESSION_BYTES)
    }
}
