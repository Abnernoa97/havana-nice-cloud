package com.havananice.cloud

import java.io.File
import java.util.UUID

/**
 * App-private, Android-managed cache: thumbnails ONLY, never originals, previews,
 * videos, public DCIM/Pictures/Downloads or user databases. Android can evict it.
 *
 * Cache key is derived from full request URL + current cookie fingerprint.
 * Session changes purge this engine's own directory, never existing WebView,
 * Smart Offline Sync, Media3, uploads, photos or Android gallery.
 */
internal class NativeGalleryThumbCache(
    private val root: File,
    private val maxBytes: Long = 48L * 1024 * 1024,
    // Keep verified thumbnails warm between album visits without changing
    // the 48 MiB private limit. Session changes still revoke old entries.
    private val ttlMs: Long = 5L * 60L * 1000L,
    private val now: () -> Long = System::currentTimeMillis,
    private val maxEntryBytes: Int = MAX_THUMBNAIL_BYTES,
) {
    private var activeSession: String? = null

    @Synchronized
    fun setSession(cookieFingerprint: String) {
        if (activeSession != null && activeSession != cookieFingerprint) {
            root.listFiles()?.filter { it.isFile && it.name.endsWith(".thumb") }?.forEach { it.delete() }
        }
        activeSession = cookieFingerprint
    }

    /**
     * An explicit user logout can erase ONLY this engine's image entries.
     * This does not clear Android app data, WebView caches, offline-sync data,
     * original photos, media/video segments or the official app's storage.
     * Concurrent downloads for the old session cannot write after revocation.
     */
    @Synchronized
    fun clearOwnEntriesOnLogout() {
        activeSession = null
        root.listFiles()?.asSequence()
            ?.filter { it.isFile && (it.name.endsWith(".thumb") ||
                (it.name.startsWith(".") && it.name.endsWith(".tmp"))) }
            ?.forEach { it.delete() }
    }

    @Synchronized
    fun read(key: String, session: String): ByteArray? {
        if (activeSession != session) return null
        val file = entry(key)
        if (!file.isFile) return null
        val age = now() - file.lastModified()
        if (age < 0L || age > ttlMs ||
            file.length() !in 1L..maxEntryBytes.toLong()) {
            file.delete()
            return null
        }
        return runCatching {
            file.readBytes()
        }.getOrNull()
    }

    @Synchronized
    fun write(key: String, bytes: ByteArray, session: String) {
        if (activeSession != session) return
        if (bytes.isEmpty() || bytes.size > maxEntryBytes) return
        if (!root.exists() && !root.mkdirs()) return
        val target = entry(key)
        val temp = File(root, ".${UUID.randomUUID()}.tmp")
        runCatching {
            temp.writeBytes(bytes)
            if (!temp.renameTo(target)) {
                temp.delete()
                return
            }
            target.setLastModified(now())
            evict()
        }.onFailure {
            temp.delete()
        }
    }

    private fun entry(key: String): File {
        // SHA-256 hex only. Never allow caller-provided file paths.
        require(key.matches(Regex("[0-9a-f]{64}"))) { "Invalid native thumbnail key" }
        return File(root, "$key.thumb")
    }

    private fun evict() {
        val files = root.listFiles()?.filter { it.isFile && it.name.endsWith(".thumb") }
            ?.sortedBy { it.lastModified() } ?: return
        var total = files.sumOf { it.length() }
        for (file in files) {
            val expired = now() - file.lastModified() > ttlMs
            if (expired || total > maxBytes) {
                total -= file.length()
                file.delete()
            }
        }
    }

    companion object {
        const val MAX_THUMBNAIL_BYTES = 3 * 1024 * 1024
    }
}
