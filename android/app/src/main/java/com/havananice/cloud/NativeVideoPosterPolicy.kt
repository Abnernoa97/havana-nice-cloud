package com.havananice.cloud

import java.net.URI

/**
 * The authenticated video poster may only be fetched from an existing image
 * endpoint on the same trusted HTTPS cloud origin. In nativePilot, never
 * forward an account cookie to external hosts or Google Drive redirects.
 *
 * Policy checks the *requested* URL. The loader disables automatic redirects
 * and rejects non-200 responses separately.
 */
internal object NativeVideoPosterPolicy {
    fun allow(raw: String, base: String): String? {
        if (raw.isBlank() || base.isBlank()) return null
        return runCatching {
            val origin = URI(base)
            val resolved = origin.resolve(raw)
            if (origin.scheme != "https" || resolved.scheme != "https" ||
                !origin.host.equals(resolved.host, ignoreCase = true) ||
                origin.port != resolved.port ||
                resolved.rawUserInfo != null || resolved.rawFragment != null) {
                return@runCatching null
            }
            if (!resolved.rawPath.orEmpty().matches(
                Regex("^/api/media/[^/]+/(thumbnail|preview)$")
            )) return@runCatching null
            resolved.toString()
        }.getOrNull()
    }
}
