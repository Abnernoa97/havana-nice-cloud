package com.havananice.cloud

/**
 * Short-lived proof that this *current cookie session* has recently received
 * a successful authenticated image response from the cloud.
 *
 * A cookie fingerprint proves local identity, NOT live authorization.
 * Therefore private thumbnail/preview cache is only re-used after a current
 * 200 image response; an expired proof falls back to the original secure
 * network request. This is NOT offline synchronization authorization.
 *
 * This bounded freshness guard is a pilot safety improvement, NOT immediate
 * server-side logout revocation; production needs an explicit live session
 * check/revocation signal before shipping.
 */
internal class NativeGallerySessionFreshness(
    private val nowElapsedMs: () -> Long,
    private val validMs: Long = 20_000L,
) {
    private var session: String? = null
    private var validatedAtMs: Long? = null

    @Synchronized
    fun recentlyAuthorized(candidate: String): Boolean {
        val t = validatedAtMs ?: return false
        val age = nowElapsedMs() - t
        return candidate.isNotBlank() && session == candidate &&
            age in 0L..validMs
    }

    @Synchronized
    fun verifiedByAuthenticatedResponse(candidate: String) {
        if (candidate.isBlank()) return
        session = candidate
        validatedAtMs = nowElapsedMs()
    }

    @Synchronized
    fun revoke(candidate: String) {
        if (session == candidate) {
            validatedAtMs = null
            session = null
        }
    }

    @Synchronized
    fun invalidateAll() {
        session = null
        validatedAtMs = null
    }
}
