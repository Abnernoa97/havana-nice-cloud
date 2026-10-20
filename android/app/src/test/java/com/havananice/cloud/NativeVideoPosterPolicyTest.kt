package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test

class NativeVideoPosterPolicyTest {
    private val origin = "https://example.test/"

    @Test fun acceptsOnlyExistingSameOriginPreviewEndpoints() {
        assertEquals(
            "https://example.test/api/media/fixture/thumbnail?v=2",
            NativeVideoPosterPolicy.allow("/api/media/fixture/thumbnail?v=2",origin),
        )
        assertEquals(
            "https://example.test/api/media/fixture/preview",
            NativeVideoPosterPolicy.allow("https://example.test/api/media/fixture/preview",origin),
        )
    }

    @Test fun neverSendsSessionCookiesToForeignOrUntrustedPoster() {
        for (s in listOf(
            "https://drive.google.com/sensitive", "https://external.invalid/image.jpg",
            "https://example.test.attacker.invalid/api/media/a/preview",
            "http://example.test/api/media/a/preview",
            "https://example.test:443/api/media/a/preview",
            "/api/media/a/content",
            "/api/media/a/thumbnail/../../content",
            "/api/media/a/preview#fragment",
            "https://user:secret@example.test/api/media/a/preview",
        )) {
            assertNull("Must not load poster from $s", NativeVideoPosterPolicy.allow(s,origin))
        }
    }
}
