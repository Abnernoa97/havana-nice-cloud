package com.havananice.cloud

/**
 * Fail-closed route policy shared by Android WebView and native image requests.
 * This is a metadata-only classification; the original content/video route
 * can NEVER enter the private thumbnail/preview cache.
 *
 * Pure Kotlin deliberately allows JVM tests without Android Uri stubs.
 */
internal object NativeGalleryRoutePolicy {
    enum class Tier { THUMBNAIL, DISPLAY_PREVIEW }

    fun classify(
        scheme: String?,
        host: String?,
        port: Int,
        expectedHost: String?,
        expectedPort: Int,
        encodedUserInfo: String?,
        fragment: String?,
        encodedPath: String?,
    ): Tier? {
        if (scheme != "https" || host == null || !host.equals(expectedHost, ignoreCase = true)) {
            return null
        }
        if (port != expectedPort || encodedUserInfo != null || fragment != null) return null
        val path = encodedPath ?: return null
        if (path.matches(Regex("^/api/media/[^/]+/thumbnail$"))) return Tier.THUMBNAIL
        if (path.matches(Regex("^/api/media/[^/]+/preview$"))) return Tier.DISPLAY_PREVIEW
        return null
    }
}
