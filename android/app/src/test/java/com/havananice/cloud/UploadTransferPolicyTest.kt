package com.havananice.cloud

import org.junit.Assert.assertEquals
import org.junit.Test

class UploadTransferPolicyTest {
    private val mib = 1024L * 1024L

    @Test fun startsConservativelyAndShrinksAfterRetry() {
        assertEquals(2 * mib, UploadTransferPolicy.initialChunkSize(0))
        assertEquals(256 * 1024L, UploadTransferPolicy.initialChunkSize(2))
    }
    @Test fun growsOnFastAcknowledgementsWithinLimit() {
        assertEquals(4 * mib, UploadTransferPolicy.afterAcknowledgement(2 * mib, 800, 2 * mib, 2 * mib))
        assertEquals(8 * mib, UploadTransferPolicy.afterAcknowledgement(8 * mib, 800, 8 * mib, 8 * mib))
    }
    @Test fun slowOrPartialAcknowledgementsShrink() {
        assertEquals(4 * mib, UploadTransferPolicy.afterAcknowledgement(8 * mib, 12_000, 8 * mib, 8 * mib))
        assertEquals(mib, UploadTransferPolicy.afterAcknowledgement(2 * mib, 500, mib, 2 * mib))
        assertEquals(mib / 2, UploadTransferPolicy.afterAcknowledgement(mib, 60_000, mib, mib))
    }
    @Test fun repeatedFailuresStayOnDriveAlignmentAndNeverGoBelow256KiB() {
        var size = 8 * mib
        repeat(10) { size = UploadTransferPolicy.afterFailure(size) }
        assertEquals(256 * 1024L, size)
        assertEquals(mib, UploadTransferPolicy.afterFailure(2 * mib))
        assertEquals(true, UploadTransferPolicy.retryableHttp(503))
        assertEquals(true, UploadTransferPolicy.retryableHttp(429))
        assertEquals(false, UploadTransferPolicy.retryableHttp(401))
        assertEquals(false, UploadTransferPolicy.retryableHttp(404))
    }
    @Test fun largeGalleryVideoCanGrowTo16MiBButAudioAndPhotosCannot() {
        val fast = UploadTransferPolicy.googleChunkCeiling("gallery", "video/mp4", 64 * mib)
        assertEquals(16 * mib, fast)
        assertEquals(8 * mib, UploadTransferPolicy.googleChunkCeiling("gallery", "video/mp4", 64 * mib - 1))
        assertEquals(8 * mib, UploadTransferPolicy.googleChunkCeiling("audio", "video/mp4", 64 * mib))
        assertEquals(8 * mib, UploadTransferPolicy.googleChunkCeiling("gallery", "image/jpeg", 64 * mib))
        assertEquals(16 * mib, UploadTransferPolicy.afterAcknowledgement(8 * mib, 1000, 8 * mib, 8 * mib, fast))
        assertEquals(16 * mib, UploadTransferPolicy.afterAcknowledgement(16 * mib, 1000, 16 * mib, 16 * mib, fast))
        assertEquals(8 * mib, UploadTransferPolicy.afterAcknowledgement(16 * mib, 12_000, 16 * mib, 16 * mib, fast))
        assertEquals(8 * mib, UploadTransferPolicy.afterFailure(16 * mib))
        assertEquals(8 * mib, UploadTransferPolicy.afterAcknowledgement(16 * mib, 1000, 8 * mib, 16 * mib, fast))
        assertEquals(17L, UploadTransferPolicy.nextLength(16 * mib, 17L))
    }

    @Test fun lastChunkMayBeUnalignedAndLargeFilesUseLong() {
        assertEquals(17L, UploadTransferPolicy.nextLength(8 * mib, 17L))
        assertEquals(8 * mib, UploadTransferPolicy.nextLength(8 * mib, 3L * 1024 * mib))
    }
}
