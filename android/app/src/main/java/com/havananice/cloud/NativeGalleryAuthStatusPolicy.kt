package com.havananice.cloud

/**
 * Strictly accepts the Cloudflare /api/auth/status JSON response.
 *
 * An HTTP 200 alone does not grant access: the JSON MUST include the
 * top-level "authenticated":true field. A missing/malformed value is DENIED.
 * Parsing is isolated in pure Kotlin so unit tests can run without Android.
 */
internal object NativeGalleryAuthStatusPolicy {
    // The deployed endpoint returns a FLAT, tiny JSON object with these two
    // boolean keys. A nested or duplicate "authenticated" must never grant
    // authorization if the real top-level property is false. A future schema
    // change fails closed until reviewed.
    private val AUTH_TRUE = Regex(
        """^\{\s*(?:"configured"\s*:\s*(?:true|false)\s*,\s*"authenticated"\s*:\s*true|"authenticated"\s*:\s*true\s*,\s*"configured"\s*:\s*(?:true|false)|"authenticated"\s*:\s*true)\s*\}$"""
    )

    fun permits(httpStatus: Int, contentType: String?, response: String): Boolean {
        if (httpStatus != 200 ||
            contentType?.substringBefore(';')?.trim()?.lowercase() != "application/json" ||
            response.length > 512 || response.isBlank()) return false
        val json = response.trim()
        if (!json.startsWith("{") || !json.endsWith("}")) return false
        return AUTH_TRUE.matches(json)
    }
}
