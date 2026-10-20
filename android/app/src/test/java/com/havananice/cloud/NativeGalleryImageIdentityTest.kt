package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test

class NativeGalleryImageIdentityTest {
    private val preview = NativeGalleryRoutePolicy.Tier.DISPLAY_PREVIEW
    private val thumb = NativeGalleryRoutePolicy.Tier.THUMBNAIL

    @Test fun sameSessionAndVersionReusesExactSameCacheEntry() {
        val a = NativeGalleryImageIdentity.session("session=authenticated-fixture")
        val url = "https://example.test/api/media/fake-photo/preview?v=2026-10-20"
        assertEquals(
            NativeGalleryImageIdentity.imageKey(preview, a, url),
            NativeGalleryImageIdentity.imageKey(preview, a, url),
        )
        assertEquals(64, a.length)
    }

    @Test fun accountVersionAndImageTierAreAlwaysIsolated() {
        val a = NativeGalleryImageIdentity.session("session=user-A")
        val b = NativeGalleryImageIdentity.session("session=user-B")
        val u1 = "https://example.test/api/media/fake-photo/preview?v=1"
        val u2 = "https://example.test/api/media/fake-photo/preview?v=2"
        val first = NativeGalleryImageIdentity.imageKey(preview, a, u1)
        assertNotEquals(first, NativeGalleryImageIdentity.imageKey(preview, b, u1))
        assertNotEquals(first, NativeGalleryImageIdentity.imageKey(preview, a, u2))
        assertNotEquals(first, NativeGalleryImageIdentity.imageKey(thumb, a, u1))
        assertFalse(first.contains("user-A"))
        assertFalse(first.contains("fake-photo"))
    }

    @Test fun refusesMissingAuthAndInvalidFingerprint() {
        assertThrows(IllegalArgumentException::class.java) {
            NativeGalleryImageIdentity.session("")
        }
        assertThrows(IllegalArgumentException::class.java) {
            NativeGalleryImageIdentity.imageKey(preview, "not-a-sha256", "/preview")
        }
    }
}
