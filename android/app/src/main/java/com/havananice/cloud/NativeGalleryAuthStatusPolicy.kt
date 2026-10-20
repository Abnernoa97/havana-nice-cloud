package com.havananice.cloud

/**
 * Strictly accepts the Cloudflare /api/auth/status JSON response.
 *
 * An HTTP 200 alone does not grant access: the JSON MUST include the
 * top-level "authenticated":true field. A missing/malformed value is DENIED.
 * Parsing is isolated in pure Kotlin so unit tests can run without Android.
 */
internal object NativeGalleryAuthStatusPolicy {
    // The real endpoint returns a small flat object: configured, authenticated.
    // Never treat a string, an absent field or HTTP success alone as auth.
    private val AUTH_TRUE = Regex("""(?:^|[,{}])\s*"authenticated"\s*:\s*true\s*(?=[,}])""")

    fun permits(httpStatus: Int, contentType: String?, response: String): Boolean {
        if (httpStatus != 200 ||
            contentType?.substringBefore(';')?.trim()?.lowercase() != "application/json" ||
            response.length > 512 || response.isBlank()) return false
        val json = response.trim()
        if (!json.startsWith("{") || !json.endsWith("}")) return false
        return AUTH_TRUE.containsMatchIn(json)
    }
}
