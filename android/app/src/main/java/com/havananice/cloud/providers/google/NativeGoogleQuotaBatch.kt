package com.havananice.cloud

/** Per-worker, Google-only best-effort quota refresh policy. No queue, HTTP,
 * credentials or persistence. Only confirmed registrations are observed.
 */
internal class NativeGoogleQuotaBatch {
    private val accounts = linkedSetOf<String>()
    private var files = 0
    private var bytes = 0L
    private var startedAt = 0L

    fun record(accountId: String?, confirmedBytes: Long, now: Long) {
        if (accountId.isNullOrBlank()) return
        if (accounts.isEmpty()) startedAt = now
        accounts.add(accountId)
        files = (files + 1).coerceAtMost(MAX_FILES)
        bytes += confirmedBytes.coerceIn(0L, MAX_BYTES - bytes)
    }

    /** Check only between transfers; never interrupt a file or schedule a timer. */
    fun takeDue(now: Long, force: Boolean = false): List<String> {
        if (accounts.isEmpty()) return emptyList()
        if (!force && files < MAX_FILES && bytes < MAX_BYTES && now - startedAt < MAX_AGE_MS) {
            return emptyList()
        }
        val result = accounts.toList()
        accounts.clear()
        files = 0
        bytes = 0L
        startedAt = 0L
        return result
    }

    companion object {
        private const val MAX_FILES = 8
        private const val MAX_BYTES = 64L * 1024 * 1024
        private const val MAX_AGE_MS = 30_000L
    }
}
