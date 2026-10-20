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
    private val ttlMs: Long = 45_000L,
    private val now: () -> Long = System::currentTimeMillis,
) {
    private var activeSession: String? = null

    @Synchronized
    fun setSession(cookieFingerprint: String) {
        if (activeSession != null && activeSession != cookieFingerprint) {
            root.listFiles()?.filter { it.isFile }?.forEach { it.delete() }
        }
        activeSession = cookieFingerprint
    }

    @Synchronized
    fun read(key: String): ByteArray? {
        val file = entry(key)
        if (!file.isFile) return null
        if (now() - file.lastModified() !in 0..ttlMs ||
            file.length() !in 1..MAX_THUMBNAIL_BYTES.toLong()) {
            file.delete()
            return null
        }
        return runCatching {
            file.readBytes().also { file.setLastModified(now()) }
        }.getOrNull()
    }

    @Synchronized
    fun write(key: String, bytes: ByteArray) {
        if (bytes.isEmpty() || bytes.size > MAX_THUMBNAIL_BYTES) return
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
