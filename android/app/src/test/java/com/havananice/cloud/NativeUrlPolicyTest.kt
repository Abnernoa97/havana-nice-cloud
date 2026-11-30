package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test

class NativeUrlPolicyTest {
    @Test fun exactOriginAndMediaRoute() {
        val base = AppConfig.BASE_URL
        assertTrue(NativeUrlPolicy.isCloudOrigin(base + "/"))
        assertFalse(NativeUrlPolicy.isCloudOrigin(base + ".evil.example/"))
        assertFalse(NativeUrlPolicy.isCloudOrigin("https://evil.example@" + java.net.URI(base).host))
        assertFalse(NativeUrlPolicy.isCloudOrigin(base.replace("https:", "http:")))
        assertFalse(NativeUrlPolicy.isCloudOrigin(base + ":444"))
        assertEquals(base + "/api/audio/a/content?download=1",
            NativeUrlPolicy.mediaUrl("/api/audio/a/content?download=1", allowAudio = true, downloadOnly = true))
        assertEquals(base + "/api/media/a%2Fb%3F/content?download=1",
            NativeUrlPolicy.mediaUrl("/api/media/a%2Fb%3F/content?download=1", downloadOnly = true))
        assertEquals(base + "/api/media/a/content?hn_native_cache_recovery=20261012",
            NativeUrlPolicy.mediaUrl("/api/media/a/content?hn_native_cache_recovery=20261012"))
        assertNull(NativeUrlPolicy.mediaUrl("/api/audio/a/content"))
        assertNull(NativeUrlPolicy.mediaUrl("//evil.example/api/media/a/content"))
        assertNull(NativeUrlPolicy.mediaUrl("https://evil.example/api/media/a/content"))
        assertNull(NativeUrlPolicy.mediaUrl("/api/auth/status"))
        assertNull(NativeUrlPolicy.mediaUrl("/api/media/a/content", downloadOnly = true))
        assertTrue(NativeUrlPolicy.isGoogleAuthorization("https://accounts.google.com/o/oauth2/v2/auth"))
        assertFalse(NativeUrlPolicy.isGoogleAuthorization("https://accounts.google.com.evil.example/"))
    }
}
