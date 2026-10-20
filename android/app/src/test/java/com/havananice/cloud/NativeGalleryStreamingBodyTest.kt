package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.IOException
import java.io.InputStream

/** JVM-only synthetic streams; no device data and no network. */
class NativeGalleryStreamingBodyTest {
    @Test fun firstByteIsDeliveredBeforeFullDownloadAndCacheWaitsUntilEof() {
        val original = ByteArray(12_000) { (it % 251).toByte() }
        var received: ByteArray? = null
        var closed = false
        var consumed = 0
        val source = object : InputStream() {
            override fun read(): Int =
                if (consumed < original.size) original[consumed++].toInt() and 255 else -1
            override fun read(bytes: ByteArray, offset: Int, length: Int): Int {
                if (consumed == original.size) return -1
                val chunk = minOf(length, 256, original.size - consumed)
                System.arraycopy(original, consumed, bytes, offset, chunk)
                consumed += chunk
                return chunk
            }
            override fun close() { closed = true }
        }
        val stream = NativeGalleryStreamingBody(
            source, original.size, { received = it }, {},
        )
        val buffer = ByteArray(512)
        assertEquals(256, stream.read(buffer))
        assertEquals(256, consumed)
        assertNull("Native must not wait for whole thumbnail to display first bytes", received)
        val output = java.io.ByteArrayOutputStream()
        output.write(buffer, 0, 256)
        while (true) {
            val n = stream.read(buffer)
            if (n < 0) break
            output.write(buffer, 0, n)
        }
        assertArrayEquals(original, output.toByteArray())
        assertArrayEquals(original, received)
        assertTrue(closed)
    }

    @Test fun closingPartialImageNeverPollutesCache() {
        var cached = 0
        var closed = 0
        val stream = NativeGalleryStreamingBody(
            ByteArrayInputStream(ByteArray(1024)),
            2048,
            { cached++ }, { closed++ },
        )
        assertEquals(100, stream.read(ByteArray(100)))
        stream.close()
        stream.close()
        assertEquals(0, cached)
        assertEquals(1, closed)
    }

    @Test fun oversizedImageStillStreamsButDoesNotFillPrivateCache() {
        var cached = 0
        val stream = NativeGalleryStreamingBody(
            ByteArrayInputStream(ByteArray(4097) { 42 }),
            4096,
            { cached++ }, {},
        )
        assertEquals(4097, stream.readBytes().size)
        assertEquals(0, cached)
    }

    @Test fun networkReadFailureClosesAndNeverCachesTruncatedThumbnail() {
        var cached = 0
        var closed = 0
        var emitted = false
        val broken = object : InputStream() {
            override fun read(): Int {
                if (!emitted) { emitted = true; return 17 }
                throw IOException("test-only interrupted stream")
            }
            override fun close() { closed++ }
        }
        val stream = NativeGalleryStreamingBody(broken, 300, { cached++ }, {})
        assertEquals(17, stream.read())
        assertThrows(IOException::class.java) { stream.read() }
        assertEquals(1, closed)
        assertEquals(0, cached)
    }

    @Test fun exactlyAtCacheLimitIsAllowed() {
        var content: ByteArray? = null
        val stream = NativeGalleryStreamingBody(
            ByteArrayInputStream(byteArrayOf(1, 2, 3, 4)),
            4,
            { content = it }, {},
        )
        assertEquals(4, stream.readBytes().size)
        assertArrayEquals(byteArrayOf(1, 2, 3, 4), content)
    }
}
