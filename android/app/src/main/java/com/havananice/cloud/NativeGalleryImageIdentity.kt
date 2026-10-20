package com.havananice.cloud

import java.security.MessageDigest

/**
 * One deterministic identity contract for native WebView streaming and native
 * BitmapFactory photo rendering. No tokens/cookies are ever written to disk.
 * Exact URL includes the source's ?v= revision; different accounts or image
 * revisions can never share the same private cache entry.
 */
internal object NativeGalleryImageIdentity {
    fun session(cookieHeader: String): String {
        require(cookieHeader.isNotBlank()) { "Authenticated cookie required" }
        return hash(cookieHeader)
    }

    fun imageKey(
        tier: NativeGalleryRoutePolicy.Tier,
        sessionFingerprint: String,
        exactUrl: String,
    ): String {
        require(sessionFingerprint.matches(Regex("[0-9a-f]{64}")))
        require(exactUrl.isNotBlank())
        return hash("hn-native-image-v2|${tier.name}|$sessionFingerprint|$exactUrl")
    }

    private fun hash(value: String): String = MessageDigest.getInstance("SHA-256")
        .digest(value.toByteArray(Charsets.UTF_8))
        .joinToString("") { "%02x".format(it) }
}
