package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test

/** Guardrails for image-only interception without real data or network access. */
class NativeGalleryRoutePolicyTest {
    private fun tier(
        path: String,
        scheme: String? = "https",
        host: String? = "havana-nice-cloud.soloaplicaciones97.workers.dev",
        port: Int = -1,
        userInfo: String? = null,
        fragment: String? = null,
    ) = NativeGalleryRoutePolicy.classify(
        scheme = scheme,
        host = host,
        port = port,
        expectedHost = "havana-nice-cloud.soloaplicaciones97.workers.dev",
        expectedPort = -1,
        encodedUserInfo = userInfo,
        fragment = fragment,
        encodedPath = path,
    )

    @Test fun existingThumbnailAndDisplayPreviewAreOnlyAllowedResources() {
        assertEquals(NativeGalleryRoutePolicy.Tier.THUMBNAIL,
            tier("/api/media/synthetic-item/thumbnail"))
        assertEquals(NativeGalleryRoutePolicy.Tier.DISPLAY_PREVIEW,
            tier("/api/media/synthetic-item/preview"))
        for (path in listOf(
            "/api/media/synthetic-item/content", // original and video NEVER cached
            "/api/media/synthetic-item/preview/extra",
            "/api/media/synthetic-item",
            "/api/media/synthetic-item/download",
            "/api/media/synthetic-item/thumbnail/extra",
            "/api/media//preview",
            "/api/auth/login",
            "/api/bootstrap",
            "/api/media/synthetic-item/thumbnail/../../content",
        )) {
            assertNull("Must never intercept $path", tier(path))
        }
    }

    @Test fun rejectsForeignOrUnsafeNetworkOrigins() {
        assertNull(tier("/api/media/k/preview", scheme = "http"))
        assertNull(tier("/api/media/k/preview", host = "other.example"))
        assertNull(tier("/api/media/k/preview", host = "havana-nice-cloud.soloaplicaciones97.workers.dev.attacker.test"))
        assertNull(tier("/api/media/k/thumbnail", port = 443))
        assertNull(tier("/api/media/k/preview", userInfo = "alice:secret"))
        assertNull(tier("/api/media/k/preview", fragment = "secret"))
    }
}
