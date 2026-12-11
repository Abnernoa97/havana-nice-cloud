package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test
import org.junit.Rule
import org.junit.rules.TemporaryFolder
import java.util.UUID
import java.io.IOException

class NativeDrimeDirectUploadTest {
    @get:Rule val temp = TemporaryFolder()
    private val id = UUID.randomUUID().toString()
    private val item = QueueItem(id, "batch", 0, 1, "content://fixture/1", "test.mp4",
        6L*1024*1024, "video/mp4", null, "Root", storageProvider = "auto")
    @Test fun pilotNeverMigratesExistingSessionsOrOutsideGeometry() {
        assertTrue(NativeDrimeDirectUpload.eligible(item))
        for (excluded in listOf(item.copy(storageProvider="google"), item.copy(storageProvider="drime"),
            item.copy(drimeDirectV2=true), item.copy(drimeSha256="a".repeat(64)),
            item.copy(uploadedBytes=1), item.copy(finalChunkUncertain=true), item.copy(sessionUrl="old"),
            item.copy(nativeUploadKey="old"), item.copy(accountId="old"), item.copy(remoteId="old"),
            item.copy(size=1), item.copy(size=129L*1024*1024), item.copy(category="audio")))
            assertFalse(NativeDrimeDirectUpload.eligible(excluded))
    }
    @Test fun ownerSurvivesRestartAndMissingOrCorruptProofNeverRotates() {
        val path = temp.root
        assertThrows(IOException::class.java){ DirectUploadProof(path,id).readOrCreate(false) }
        val first = DirectUploadProof(path,id).readOrCreate(true)
        assertTrue(first.matches(Regex("[a-f0-9]{64}")))
        assertEquals(first,DirectUploadProof(path,id).readOrCreate(false))
        assertEquals(first,DirectUploadProof(path,id).readOrCreate(true))
        assertNotEquals(first,DirectUploadProof(path,UUID.randomUUID().toString()).readOrCreate(true))
        java.io.File(path,"owner-$id").writeText("broken")
        assertThrows(IOException::class.java){ DirectUploadProof(path,id).readOrCreate(true) }
        assertEquals("broken",java.io.File(path,"owner-$id").readText())
    }

    @Test fun geometryChosenOnceAndOldSessionsKeepFiveMiB() {
        val mib=1024L*1024
        assertEquals(5*mib,NativeDrimeDirectUpload.preferredPartBytes(64*mib-1))
        assertEquals(64*mib,NativeDrimeDirectUpload.preferredPartBytes(64*mib))
        assertEquals(64*mib,NativeDrimeDirectUpload.preferredPartBytes(128*mib))
        val legacy=item.copy(size=128*mib,storageProvider="drime",drimeDirectV2=true)
        assertEquals(5*mib,legacy.drimeDirectPartBytes)
        assertEquals(26,NativeDrimeDirectGeometry(legacy.size,legacy.drimeDirectPartBytes).count)
        assertEquals(2,NativeDrimeDirectGeometry(legacy.size,64*mib).count)
    }

    @Test fun practicalCeilingDoesNotExpandUnverifiedPilot() {
        assertEquals(10_000_000_000L,NativeDrimeDirectUpload.MAX_NEW_BYTES)
        assertEquals(128L*1024*1024,NativeDrimeDirectUpload.VERIFIED_PILOT_BYTES)
        assertFalse(NativeDrimeDirectUpload.eligible(item.copy(size=10_000_000_001L)))
        assertFalse(NativeDrimeDirectUpload.eligible(item.copy(size=10_000_000_000L)))
    }
}
