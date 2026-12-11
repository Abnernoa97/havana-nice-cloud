package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test
import okio.Buffer
import java.io.ByteArrayInputStream
import java.security.MessageDigest

class NativeDrimeDirectTransportTest {
    private val now = 1796950800000L // 2026-12-11 01:00:00 UTC
    private val key = "uploads/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222"
    private val host = "synthetic-lab.r2.cloudflarestorage.com"
    private val scope = sha("https://$host/fixture".toByteArray())
    private val geometry = NativeDrimeDirectGeometry(5L * 1024 * 1024 + 64, 5L * 1024 * 1024)
    private fun sha(b: ByteArray) = MessageDigest.getInstance("SHA-256").digest(b).joinToString("") { "%02x".format(it.toInt() and 255) }
    private fun url() = "https://$host/fixture/$key?partNumber=2&uploadId=test-only&X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=" + "a".repeat(64) + "&X-Amz-Date=20261211T010000Z&X-Amz-Expires=86400&X-Amz-SignedHeaders=host"
    private fun verify(raw: String = url(), time: Long = now) =
        NativeDrimeDirectGrant.verify(raw, key, "test-only", 2, geometry, scope, time)
    @Test fun smallFinalPartUsesExactLengthAndScopedGrant() {
        val mib=1024L*1024
        val g=NativeDrimeDirectGeometry(102400,5*mib)
        assertEquals(1,g.count)
        assertEquals(0L,g.offset(1))
        assertEquals(102400L,g.length(1))
        val grant=NativeDrimeDirectGrant.verify(url().replace("partNumber=2","partNumber=1"),key,"test-only",1,g,scope,now)
        assertEquals(102400L,grant.length)
        assertThrows(IllegalArgumentException::class.java){NativeDrimeDirectGeometry(0,5*mib)}
        assertThrows(IllegalArgumentException::class.java){NativeDrimeDirectGeometry(102400,64*mib)}
    }
    @Test fun decimalTwentyGbGeometry() {
        val g = NativeDrimeDirectGeometry(20_000_000_000L, 64L * 1024 * 1024)
        assertEquals(299, g.count)
        assertEquals(20_000_000_000L, g.offset(299) + g.length(299))
    }
    @Test fun scopedGrantAndRequestDoNotCarryAppCredentials() {
        val g = verify()
        assertEquals(64L, g.length)
        val body = NativeDrimeDirectBody(64, { ByteArrayInputStream(ByteArray(64)) })
        val req = g.request(body, now)
        assertEquals("PUT", req.method)
        assertNull(req.header("Cookie"))
        assertNull(req.header("Authorization"))
        assertFalse(g.toString().contains("X-Amz"))
        assertTrue(body.isOneShot())
    }
    @Test fun rejectsForeignBucketWrongPartAclStaleAndDuplicateSignature() {
        val invalid = listOf(url().replace(host, "other.r2.cloudflarestorage.com"), url().replace("partNumber=2", "partNumber=1"),
            url()+"&x-amz-acl=public-read", url()+"&X-Amz-Signature="+"b".repeat(64), url().replace("uploadId=test-only", "uploadId=other"))
        invalid.forEach { assertThrows(IllegalArgumentException::class.java) { verify(it) } }
        assertThrows(IllegalArgumentException::class.java) { verify(time=now+121000) }
    }
    @Test fun streamsExactSliceAndChecksumsWithoutReadingPastEnd() {
        val data = ByteArray(1024*1024) { (it%251).toByte() }
        val b = NativeDrimeDirectBody(700000, { ByteArrayInputStream(data) })
        val sink = Buffer(); b.writeTo(sink)
        assertEquals(700000L, sink.size)
        assertEquals(sha(data.copyOf(700000)), b.checksum())
        assertArrayEquals(data.copyOf(700000), sink.readByteArray())
    }
    @Test fun shortSourceDoesNotProduceCompletedDigest() {
        val b = NativeDrimeDirectBody(64, { ByteArrayInputStream(ByteArray(63)) })
        assertThrows(java.io.IOException::class.java) { b.writeTo(Buffer()) }
        assertThrows(java.io.IOException::class.java) { b.checksum() }
    }
}
