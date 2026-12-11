package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test

class NativeDrimePolicyTest {
    @Test fun capacityReadmissionNeverMovesConfirmedOrUncertainFiles() {
        val item = QueueItem("id", "batch", 287, 288, "content://file", "video.mp4",
            2_200_000_000L, "video/mp4", null, "ROOT")
        assertTrue(NativeDrimePolicy.canReadmitUnstartedGoogle(item))
        for (protected in listOf(
            item.copy(uploadedBytes = 1), item.copy(sessionUrl = "session"),
            item.copy(accountId = "account"), item.copy(remoteId = "file"),
            item.copy(nativeUploadKey = "key"), item.copy(finalChunkUncertain = true),
            item.copy(storageProvider = "drime"), item.copy(drimeSha256 = "a".repeat(64)),
            item.copy(category = "audio"), item.copy(size = 20_000_000_001L)
        )) assertFalse(NativeDrimePolicy.canReadmitUnstartedGoogle(protected))
    }

    @Test fun capacityWakeOnlyForUnstartedQueuedItems() {
        val queued = QueueItem("id", "batch", 287, 288, "content://file", "video.mp4",
            2_200_000_000L, "video/mp4", null, "ROOT",
            error = "Google Drive no tiene espacio suficiente. Se comprobará Drime Cloud.")
        assertTrue(UploadScheduler.canWakeCapacityQueue(listOf(queued)))
        assertTrue(UploadScheduler.canWakeCapacityQueue(listOf(queued.copy(error = "Drime: recuperación pendiente; el servidor no admitió el archivo."))))
        assertFalse(UploadScheduler.canWakeCapacityQueue(emptyList()))
        assertFalse(UploadScheduler.canWakeCapacityQueue(listOf(queued.copy(state = "UPLOADING"))))
        assertFalse(UploadScheduler.canWakeCapacityQueue(listOf(queued.copy(error = null))))
        assertFalse(UploadScheduler.canWakeCapacityQueue(listOf(queued, queued.copy(sessionUrl = "active", uploadedBytes = 1))))
        assertFalse(UploadScheduler.canWakeCapacityQueue(listOf(queued.copy(storageProvider = "drime"))))
    }

    @Test fun directRecoveryWakePreservesStartedQueueAndRejectsMixedOrRunningWork() {
        val direct = QueueItem("id", "batch", 42, 116, "content://file", "video.mp4",
            80_000_000L, "video/mp4", null, "ROOT", uploadedBytes = 5L*1024*1024,
            storageProvider = "drime", drimeDirectV2 = true, drimeSha256 = "a".repeat(64),
            error = "Drime: recuperación pendiente de confirmación remota.")
        val fresh = direct.copy(id = "next", storageProvider = "auto", drimeDirectV2 = false,
            drimeSha256 = null, uploadedBytes = 0L, error = null)
        assertTrue(UploadScheduler.canWakeDirectQueue(listOf(direct, fresh)))
        assertFalse(UploadScheduler.canWakeDirectQueue(listOf(fresh)))
        assertFalse(UploadScheduler.canWakeDirectQueue(listOf(direct.copy(state = "UPLOADING"), fresh)))
        assertFalse(UploadScheduler.canWakeDirectQueue(listOf(direct, fresh.copy(storageProvider = "google"))))
        assertFalse(UploadScheduler.canWakeDirectQueue(listOf(direct, fresh.copy(category = "audio"))))
        assertFalse(UploadScheduler.canWakeDirectQueue(listOf(direct.copy(drimeDirectV2 = false))))
        assertFalse(UploadScheduler.canWakeDirectQueue(listOf(direct.copy(drimeSha256 = null))))
        assertFalse(UploadScheduler.canWakeDirectQueue(listOf(direct.copy(sessionUrl = "legacy"))))
        assertFalse(UploadScheduler.canWakeDirectQueue(listOf(direct.copy(uploadedBytes = direct.size + 1))))
    }

    @Test fun boundedPartsAndProviderIsolation() {
        val p = NativeDrimePolicy.PART_BYTES.toLong()
        assertEquals(1, NativeDrimePolicy.parts(p))
        assertEquals(2, NativeDrimePolicy.parts(p + 64))
        assertEquals(64, NativeDrimePolicy.partLength(p + 64, 2))
        assertTrue(NativeDrimePolicy.eligible("gallery", "a.mp4", p, "video/mp4", null, "ROOT"))
        assertFalse(NativeDrimePolicy.eligible("audio", "a.mp3", p, "audio/mpeg", null, "ROOT"))
        assertFalse(NativeDrimePolicy.eligible("gallery", "../a.mp4", p, "video/mp4", null, "ROOT"))
        assertTrue(NativeDrimePolicy.canFallback(true, false, false, false))
        assertFalse(NativeDrimePolicy.canFallback(false, false, false, false))
        assertFalse(NativeDrimePolicy.canFallback(true, false, true, false))
        assertFalse(NativeDrimePolicy.canFallback(true, null, false, false))
        assertTrue(NativeDrimePolicy.validReceipt("drime:abc", "drime", "drime:primary", "abc", 123L, 123L, "sha", "sha", "1"))
        assertFalse(NativeDrimePolicy.validReceipt("drime:abc", "google", "drime:primary", "abc", 123L, 123L, "sha", "sha", "1"))
    }
}
