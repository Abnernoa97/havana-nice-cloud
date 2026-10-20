package com.havananice.cloud

/**
 * Private, non-public Media3 cache policy for the isolated Android pilot.
 * The production 1.1.13 player and its existing cache remain untouched.
 *
 * An HTTP URL alone cannot safely identify authenticated video bytes:
 * two accounts could request the same URL with different permissions.
 * Therefore video segments are stored only with a session-scoped directory.
 *
 * Never store the raw cookie, account ID, URL or video filename in the path.
 * No authentication cookie => native pilot reads videos from network only.
 */
internal object NativeVideoCachePolicy {
    const val MAX_PILOT_SESSION_BYTES = 96L * 1024L * 1024L

    fun privateDirectoryName(cookieHeader: String): String? {
        if (cookieHeader.isBlank()) return null
        val hashed = NativeGalleryImageIdentity.session(cookieHeader)
        return "hn_video_cache_nativepilot_v2_${hashed.take(32)}"
    }

    fun canCache(cookieHeader: String) = privateDirectoryName(cookieHeader) != null
}
