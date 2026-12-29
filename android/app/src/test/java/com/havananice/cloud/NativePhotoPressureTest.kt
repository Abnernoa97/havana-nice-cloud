package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.nio.file.Files

class NativePhotoPressureTest {
    private val mib = 1024L * 1024

    @Test fun stageAndFinalMustFitAlongsideReservations() {
        val incoming = 10 * mib
        val reserved = 8 * mib
        val reserve = NativePhotoFiles.FREE_RESERVE_BYTES
        val used = 32 * mib
        val quota = NativePhotoFiles.DEFAULT_QUOTA_BYTES
        val oldGateFree = reserve + reserved + incoming
        assertTrue(NativePhotoFiles.fitsCapacity(used, oldGateFree, reserved, incoming, quota))
        assertFalse(NativePhotoFiles.fitsCapacity(used, oldGateFree + incoming - 1,
            reserved, incoming, quota, incoming))
        assertTrue(NativePhotoFiles.fitsCapacity(used, oldGateFree + incoming,
            reserved, incoming, quota, incoming))
        assertFalse(NativePhotoFiles.fitsCapacity(used, Long.MAX_VALUE, reserved,
            incoming, used, incoming))
    }

    @Test fun pressureCleanupPreservesVerifiedBodiesAndOnlyReclaimsOldTemporaryFiles() {
        val root = Files.createTempDirectory("hn-photo-pressure").toFile()
        try {
            val now = System.currentTimeMillis()
            val old = now - 48L * 60 * 60 * 1000
            fun body(name: String, age: Long): File = File(root, name).apply {
                writeText(name)
                check(setLastModified(age))
            }
            val confirmed = body("11111111-1111-1111-1111-111111111111.photo", old)
            val orphan = body("22222222-2222-2222-2222-222222222222.photo", old)
            val stale = body("33333333-3333-3333-3333-333333333333.tmp", old)
            val recent = body("44444444-4444-4444-4444-444444444444.tmp", now)
            val protected = body("55555555-5555-5555-5555-555555555555.tmp", old)
            val hash = NativePhotoFiles.sha256(confirmed.readBytes())
            assertEquals(1, NativePhotoFiles.reclaimOrphans(root, setOf(confirmed.name, protected.name), now))
            assertTrue(NativePhotoFiles.verify(confirmed, confirmed.length(), hash))
            assertTrue(orphan.isFile)
            assertTrue(recent.isFile)
            assertTrue(protected.isFile)
            assertFalse(stale.exists())
        } finally { root.deleteRecursively() }
    }
}
