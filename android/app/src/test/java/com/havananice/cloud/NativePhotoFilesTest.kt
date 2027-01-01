package com.havananice.cloud

import java.io.ByteArrayInputStream
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class NativePhotoFilesTest {
    @get:Rule val temp = TemporaryFolder()

    @Test fun identityIsBoundToAccountRevisionAndKind() {
        val original = NativePhotoIdentity("account", "photo", "revision", "thumbnail")
        assertTrue(original.valid())
        assertNotEquals(original.storageId(), original.copy(accountId = "other").storageId())
        assertNotEquals(original.storageId(), original.copy(revision = "other").storageId())
        assertNotEquals(original.storageId(), original.copy(kind = "preview").storageId())
        assertNotEquals(NativePhotoIdentity("a:b","c","d","preview").storageId(),
            NativePhotoIdentity("a","b:c","d","preview").storageId())
        assertFalse(original.copy(kind = "original").valid())
        assertFalse(original.copy(accountId = "").valid())
    }

    @Test fun verifiesExactBytesBeforePublishingAndKeepsExistingCopies() {
        val root = temp.newFolder()
        val data = byteArrayOf(1, 2, 3, 4)
        val sha = NativePhotoFiles.sha256(data)
        val file = NativePhotoFiles.writeVerified(root, ByteArrayInputStream(data), 4, sha)!!
        assertTrue(NativePhotoFiles.verify(file, 4, sha))
        assertNull(NativePhotoFiles.writeVerified(root, ByteArrayInputStream(data), 3, sha))
        assertNull(NativePhotoFiles.writeVerified(root, ByteArrayInputStream(data), 5, sha))
        assertNull(NativePhotoFiles.writeVerified(root, ByteArrayInputStream(byteArrayOf(0,0,0,0)), 4, sha))
        assertEquals(1, root.listFiles()!!.size)
        assertArrayEquals(data, file.readBytes())
        file.writeBytes(byteArrayOf(0,0,0,0))
        assertFalse(NativePhotoFiles.verify(file, 4, sha))
        assertNull(NativePhotoFiles.resolve(root, "../other"))
    }

    @Test fun smallReadReturnsTheExactVerifiedBytesAndRejectsDamagedOrOversizedBodies() {
        val root=temp.newFolder()
        val data=ByteArray(131072){(it%251).toByte()}
        val sha=NativePhotoFiles.sha256(data)
        val file=NativePhotoFiles.writeVerified(root,ByteArrayInputStream(data),data.size.toLong(),sha)!!
        assertArrayEquals(data,NativePhotoFiles.readVerifiedSmall(root,file.name,"image/jpeg",data.size.toLong(),sha))
        assertNull(NativePhotoFiles.readVerifiedSmall(root,file.name,"video/mp4",data.size.toLong(),sha))
        assertNull(NativePhotoFiles.readVerifiedSmall(root,file.name,"image/jpeg",data.size.toLong()+1,sha))
        assertNull(NativePhotoFiles.readVerifiedSmall(root,"../outside","image/jpeg",data.size.toLong(),sha))
        file.writeBytes(data.copyOf().apply{this[10]=(this[10]+1).toByte()})
        assertNull(NativePhotoFiles.readVerifiedSmall(root,file.name,"image/jpeg",data.size.toLong(),sha))
        file.writeBytes(data+byteArrayOf(1))
        assertNull(NativePhotoFiles.readVerifiedSmall(root,file.name,"image/jpeg",data.size.toLong(),sha))
        file.delete()
        assertNull(NativePhotoFiles.readVerifiedSmall(root,file.name,"image/jpeg",data.size.toLong(),sha))
    }

    @Test fun rejectsSymbolicLinksEvenInsidePrivateRoot() {
        val root = temp.newFolder()
        val data = byteArrayOf(1, 2, 3)
        val file = NativePhotoFiles.writeVerified(root, ByteArrayInputStream(data), 3,
            NativePhotoFiles.sha256(data))!!
        val alias = java.io.File(root, java.util.UUID.randomUUID().toString() + ".photo")
        java.nio.file.Files.createSymbolicLink(alias.toPath(), file.toPath())
        assertNull(NativePhotoFiles.resolve(root, alias.name))
        assertEquals(file, NativePhotoFiles.resolve(root, file.name))
        assertArrayEquals(data, file.readBytes())
    }

    @Test fun reclaimsOnlyOldTemporaryWritesAndPreservesUnindexedPhotos() {
        val root = temp.newFolder()
        val now = System.currentTimeMillis()
        val old = now - 48L * 60 * 60 * 1000
        fun file(suffix: String, time: Long): java.io.File =
            java.io.File(root, java.util.UUID.randomUUID().toString() + suffix).apply {
                writeBytes(byteArrayOf(1))
                assertTrue(setLastModified(time))
            }
        val referenced = file(".photo", old)
        val orphan = file(".photo", old)
        val partial = file(".tmp", old)
        val fresh = file(".tmp", now)
        val unknown = file(".other", old)
        assertEquals(1, NativePhotoFiles.reclaimOrphans(root, setOf(referenced.name), now))
        assertTrue(referenced.exists())
        assertTrue(fresh.exists())
        assertTrue(unknown.exists())
        assertTrue(orphan.exists())
        assertFalse(partial.exists())
        // An empty/recreated index must not authorize deletion on a later pass.
        assertEquals(0, NativePhotoFiles.reclaimOrphans(root, emptySet(), now))
        assertArrayEquals(byteArrayOf(1), referenced.readBytes())
        assertArrayEquals(byteArrayOf(1), orphan.readBytes())
    }

    @Test fun capacityIncludesPendingReservationsAndFreeSpaceReserve() {
        val mib = 1024L * 1024
        val free = 1024 * mib
        assertTrue(NativePhotoFiles.fitsCapacity(100*mib,free,20*mib,8*mib,128*mib))
        assertFalse(NativePhotoFiles.fitsCapacity(100*mib,free,20*mib,9*mib,128*mib))
        assertFalse(NativePhotoFiles.fitsCapacity(0,130*mib,2*mib,1*mib))
        assertTrue(NativePhotoFiles.fitsCapacity(0,131*mib,2*mib,1*mib))
        assertFalse(NativePhotoFiles.fitsCapacity(0,Long.MAX_VALUE,Long.MAX_VALUE,1))
        assertFalse(NativePhotoFiles.fitsCapacity(-1,free,0,1))
        assertFalse(NativePhotoFiles.fitsCapacity(0,free,-1,1))
    }

    @Test fun configurableQuotaPreservesLegacyChoicesAndAllowsFullOfflineLibrary() {
        val mib = 1024L * 1024
        val free = 1024 * mib
        assertTrue(NativePhotoFiles.validQuota(32*mib))
        assertTrue(NativePhotoFiles.validQuota(64*mib))
        assertTrue(NativePhotoFiles.validQuota(128*mib))
        assertTrue(NativePhotoFiles.validQuota(512*mib))
        assertTrue(NativePhotoFiles.validQuota(2L*1024*mib))
        assertTrue(NativePhotoFiles.validQuota(5L*1024*mib))
        assertTrue(NativePhotoFiles.validQuota(10L*1024*mib))
        assertFalse(NativePhotoFiles.validQuota(256*mib))
        assertFalse(NativePhotoFiles.fitsCapacity(40*mib,free,0,1,32*mib))
        assertTrue(NativePhotoFiles.fitsCapacity(30*mib,free,1*mib,1*mib,32*mib))
        assertFalse(NativePhotoFiles.fitsCapacity(30*mib,free,1*mib,2*mib,32*mib))
        assertFalse(NativePhotoFiles.fitsCapacity(0,free,0,1,256*mib))
    }

    @Test fun sharedWriterPreservesOriginalBytesAndHandlesCancellation() {
        val root = temp.newFolder()
        val data = ByteArray(140_000) { (it % 251).toByte() }
        val sha = NativeOfflineFiles.sha256(data)
        val video = NativeOfflineFiles.writeVerified(root, ByteArrayInputStream(data),
            data.size.toLong(), null, 200_000L, NativeOfflineFiles.Kind.VIDEO)!!
        assertEquals(sha, video.sha)
        assertTrue(video.file.name.endsWith(".video"))
        assertArrayEquals(data, video.file.readBytes())
        assertTrue(NativeOfflineFiles.verify(video.file, data.size.toLong(), sha, 200_000L))
        assertNull(NativeOfflineFiles.writeVerified(root, ByteArrayInputStream(data),
            data.size.toLong(), sha, 100L, NativeOfflineFiles.Kind.AUDIO))
        assertNull(NativeOfflineFiles.writeVerified(root, ByteArrayInputStream(data),
            data.size.toLong() - 1, null, 200_000L, NativeOfflineFiles.Kind.AUDIO))
        var checks = 0
        assertNull(NativeOfflineFiles.writeVerified(root, ByteArrayInputStream(data),
            data.size.toLong(), sha, 200_000L, NativeOfflineFiles.Kind.AUDIO) { ++checks < 3 })
        assertEquals(listOf(video.file.name), root.list()!!.toList())
    }

    @Test fun restrictsCopySizeAndMime() {
        val sha = NativePhotoFiles.sha256(byteArrayOf(1))
        assertTrue(NativePhotoFiles.validMetadata("image/jpeg", NativePhotoFiles.MAX_IMAGE_BYTES, sha))
        assertFalse(NativePhotoFiles.validMetadata("image/jpeg", NativePhotoFiles.MAX_IMAGE_BYTES + 1, sha))
        assertFalse(NativePhotoFiles.validMetadata("video/mp4", 1, sha))
        assertFalse(NativePhotoFiles.validMetadata("image/svg+xml", 1, sha))
        assertFalse(NativePhotoFiles.validMetadata("image/jpeg", 0, sha))
    }
}

