package com.havananice.cloud

/**
 * Blocks the *old* authenticated cookie fingerprint immediately on a direct
 * logout action. A fresh login with a different fingerprint may resume native
 * read-through caching after a new authenticated upstream image response.
 *
 * This is process-local protection against in-flight writes/repaints, not a
 * substitute for server-side token revocation.
 */
internal class NativePhotoLogoutGuard {
    private var blockedSession: String? = null

    @Synchronized
    fun block(fingerprint: String) {
        if (fingerprint.isNotBlank()) blockedSession = fingerprint
    }

    @Synchronized
    fun allows(fingerprint: String): Boolean =
        fingerprint.isNotBlank() && blockedSession != fingerprint
}
