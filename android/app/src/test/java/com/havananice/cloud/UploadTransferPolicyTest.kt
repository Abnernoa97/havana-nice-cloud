package com.havananice.cloud

import org.junit.Assert.assertEquals
import org.junit.Test

class UploadTransferPolicyTest {
    private val mib = 1024L * 1024L

    @Test fun startsConservativelyAndShrinksAfterRetry() {
        assertEquals(2 * mib, UploadTransferPolicy.initialChunkSize(0))
        assertEquals(mib, UploadTransferPolicy.initialChunkSize(2))
    }
    @Test fun growsOnFastAcknowledgementsWithinLimit() {
        assertEquals(4 * mib, UploadTransferPolicy.afterAcknowledgement(2 * mib, 800, 2 * mib, 2 * mib))
        assertEquals(8 * mib, UploadTransferPolicy.afterAcknowledgement(8 * mib, 800, 8 * mib, 8 * mib))
    }
    @Test fun slowOrPartialAcknowledgementsShrink() {
        assertEquals(4 * mib, UploadTransferPolicy.afterAcknowledgement(8 * mib, 12_000, 8 * mib, 8 * mib))
        assertEquals(mib, UploadTransferPolicy.afterAcknowledgement(2 * mib, 500, mib, 2 * mib))
        assertEquals(mib, UploadTransferPolicy.afterAcknowledgement(mib, 60_000, mib, mib))
    }
    @Test fun lastChunkMayBeUnalignedAndLargeFilesUseLong() {
        assertEquals(17L, UploadTransferPolicy.nextLength(8 * mib, 17L))
        assertEquals(8 * mib, UploadTransferPolicy.nextLength(8 * mib, 3L * 1024 * mib))
    }
}
