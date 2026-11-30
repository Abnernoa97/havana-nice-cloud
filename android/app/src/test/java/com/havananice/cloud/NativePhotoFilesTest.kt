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

    @Test fun restrictsCopySizeAndMime() {
        val sha = NativePhotoFiles.sha256(byteArrayOf(1))
        assertTrue(NativePhotoFiles.validMetadata("image/jpeg", NativePhotoFiles.MAX_IMAGE_BYTES, sha))
        assertFalse(NativePhotoFiles.validMetadata("image/jpeg", NativePhotoFiles.MAX_IMAGE_BYTES + 1, sha))
        assertFalse(NativePhotoFiles.validMetadata("video/mp4", 1, sha))
        assertFalse(NativePhotoFiles.validMetadata("image/svg+xml", 1, sha))
        assertFalse(NativePhotoFiles.validMetadata("image/jpeg", 0, sha))
    }
}
