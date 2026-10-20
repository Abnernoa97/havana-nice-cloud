package com.havananice.cloud

import java.io.ByteArrayOutputStream
import java.io.InputStream

/**
 * Delivers upstream image bytes to WebView immediately as it reads them.
 * A small copy is retained only if the FULL response finishes successfully
 * and fits the private-thumbnail limit. No partial image is ever cached.
 *
 * No coroutines, Android UI work, network requests or public-gallery access.
 */
internal class NativeGalleryStreamingBody(
    private val source: InputStream,
    private val maxCacheBytes: Int,
    private val onComplete: (ByteArray) -> Unit,
    private val onClose: () -> Unit,
) : InputStream() {
    private var collected: ByteArrayOutputStream? = ByteArrayOutputStream()
    private var closed = false

    override fun read(): Int {
        if (closed) return -1
        val result = try {
            source.read()
        } catch (error: Throwable) {
            finish(completed = false)
            throw error
        }
        if (result < 0) {
            finish(completed = true)
        } else {
            val buffer = collected
            if (buffer != null) {
                if (buffer.size() < maxCacheBytes) buffer.write(result)
                else collected = null
            }
        }
        return result
    }

    override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
        if (closed) return -1
        if (length == 0) return 0
        val result = try {
            source.read(buffer, offset, length)
        } catch (error: Throwable) {
            finish(completed = false)
            throw error
        }
        if (result < 0) {
            finish(completed = true)
        } else if (result > 0) {
            val stored = collected
            if (stored != null) {
                if (stored.size() + result <= maxCacheBytes) {
                    stored.write(buffer, offset, result)
                } else {
                    collected = null
                }
            }
        }
        return result
    }

    override fun close() = finish(completed = false)

    private fun finish(completed: Boolean) {
        if (closed) return
        closed = true
        val bytes = if (completed) collected?.toByteArray()?.takeIf { it.isNotEmpty() } else null
        collected = null
        try {
            source.close()
        } finally {
            try {
                if (bytes != null) onComplete(bytes)
            } finally {
                onClose()
            }
        }
    }
}
