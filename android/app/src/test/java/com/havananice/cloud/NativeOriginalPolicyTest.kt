package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test

class NativeOriginalPolicyTest {
    @Test fun privateGrantMayLoseNetworkButNeverResumeOnUnvalidatedConnection() {
        val online=NativeOriginalPlayback.ConnectionWindow("wifi")
        assertTrue(online.allows("wifi"))
        assertTrue(online.allows(null))
        assertTrue(online.allows(null))
        assertFalse(online.allows("wifi"))
        assertFalse(online.allows(null))
        val direct=NativeOriginalPlayback.ConnectionWindow("wifi")
        assertFalse(direct.allows("mobile"))
        assertFalse(direct.allows("wifi"))
        val offline=NativeOriginalPlayback.ConnectionWindow(null)
        assertTrue(offline.allows(null))
        assertFalse(offline.allows("wifi"))
        assertFalse(offline.allows(null))
    }
    @Test fun quotaAndPhysicalReservationsAreIndependentAndOverflowSafe() {
        val mib = NativeOriginalPolicy.MIB
        val quota = 512*mib
        val reserve = NativePhotoFiles.FREE_RESERVE_BYTES
        assertTrue(NativeOriginalPolicy.fits(300*mib,100*mib,112*mib,quota,
            reserve+212*mib+50*mib,50*mib))
        assertFalse(NativeOriginalPolicy.fits(300*mib,100*mib,113*mib,quota,
            Long.MAX_VALUE,0))
        assertFalse(NativeOriginalPolicy.fits(0,100*mib,100*mib,quota,
            reserve+200*mib,1))
        assertFalse(NativeOriginalPolicy.fits(0,0,Long.MAX_VALUE,quota,Long.MAX_VALUE,0))
        assertFalse(NativeOriginalPolicy.fits(0,0,1,quota,Long.MAX_VALUE,Long.MAX_VALUE))
        assertFalse(NativeOriginalPolicy.fits(0,0,1,quota,-1,0))
        assertFalse(NativeOriginalPolicy.validQuota(10L*NativeOriginalPolicy.GIB))
    }
    @Test fun retentionIsMeasuredFromVerifiedCommit() {
        val start = 1700000000000L
        for (hours in listOf(24,48,72)) {
            assertEquals(start+hours*3600000L,NativeOriginalPolicy.expiresAt(start,hours))
        }
        for (hours in listOf(24,48,72)) {
            assertEquals(NativeOriginalPolicy.PERMANENT_EXPIRY,NativeOriginalPolicy.receiptExpiry(start,hours,false,true))
            assertEquals(NativeOriginalPolicy.PERMANENT_EXPIRY,NativeOriginalPolicy.receiptExpiry(start,hours,true,false))
            assertEquals(start+hours*3600000L,NativeOriginalPolicy.receiptExpiry(start,hours,false,false))
        }
        assertFalse(NativeOriginalPolicy.validHours(0))
        assertFalse(NativeOriginalPolicy.validHours(96))
    }
    @Test fun reconciliationRequiresPositiveEvidenceAndPreservesAmbiguousRows() {
        val id = "a".repeat(64)
        assertFalse(NativeOriginalPolicy.revoked(id,"key",mapOf("key" to id)))
        assertFalse(NativeOriginalPolicy.revoked(id,"key",mapOf("key" to null)))
        assertTrue(NativeOriginalPolicy.revoked(id,"key",mapOf("key" to "b".repeat(64))))
        assertTrue(NativeOriginalPolicy.revoked(id,"key",emptyMap()))
    }
    @Test fun maintenanceUsesOnlyDistinctSavedKeysInBoundedBatches() {
        val keys = (1..400).map { "key-"+it }
        val reads = mutableListOf<List<String>>()
        val revisions = mutableListOf<String?>()
        val result = NativeOriginalPolicy.maintenanceCatalog(keys + keys.take(8)) { batch, revision ->
            reads.add(batch); revisions.add(revision)
            NativeOriginalPolicy.MaintenanceBatch("rev-1",batch.map {
                NativeOriginalPolicy.MaintenanceRow(it,true,"id-"+it)
            })
        }
        assertEquals(keys,reads.flatten())
        assertEquals(listOf(64,64,64,64,64,64,16),reads.map { it.size })
        assertEquals(listOf(null,"rev-1","rev-1","rev-1","rev-1","rev-1","rev-1"),revisions)
        assertEquals(400,result.size)
        assertTrue(keys.none { NativeOriginalPolicy.revoked("id-"+it,it,result) })
        assertTrue(NativeOriginalPolicy.maintenanceCatalog(emptyList()) { _,_ ->
            error("unexpected request")
        }.isEmpty())
    }
    @Test fun maintenancePreservesAmbiguityAndRevokesOnlyDefinitiveAbsenceOrChangedIdentity() {
        val result = NativeOriginalPolicy.maintenanceCatalog(listOf("present","ambiguous","absent","changed")) { _,_ ->
            NativeOriginalPolicy.MaintenanceBatch("r",listOf(
                NativeOriginalPolicy.MaintenanceRow("present",true,"same"),
                NativeOriginalPolicy.MaintenanceRow("ambiguous",true,null),
                NativeOriginalPolicy.MaintenanceRow("absent",false,null),
                NativeOriginalPolicy.MaintenanceRow("changed",true,"new")))
        }
        assertFalse(NativeOriginalPolicy.revoked("same","present",result))
        assertFalse(NativeOriginalPolicy.revoked("old","ambiguous",result))
        assertTrue(NativeOriginalPolicy.revoked("old","absent",result))
        assertTrue(NativeOriginalPolicy.revoked("old","changed",result))
    }
    @Test fun maintenanceRejectsIncompleteDuplicateUnexpectedAndMixedRevisionResponses() {
        val keys = (1..65).map { "key-"+it }
        for (failure in listOf("missing","duplicate","unexpected","revision","absentIdentity","transport")) {
            try {
                NativeOriginalPolicy.maintenanceCatalog(keys) { batch, prior ->
                    var rows = batch.map { NativeOriginalPolicy.MaintenanceRow(it,true,"id") }
                    if (prior == null) {
                        if (failure == "missing") rows = rows.dropLast(1)
                        if (failure == "duplicate") rows = rows.dropLast(1) + rows.first()
                        if (failure == "unexpected") rows = rows.dropLast(1) + NativeOriginalPolicy.MaintenanceRow("other",true,"id")
                        if (failure == "absentIdentity") rows = rows.dropLast(1) + NativeOriginalPolicy.MaintenanceRow(batch.last(),false,"id")
                    }
                    if (failure == "transport" && prior != null) throw java.io.IOException("network")
                    NativeOriginalPolicy.MaintenanceBatch(if (failure == "revision" && prior != null) "r2" else "r1",rows)
                }
                fail("unconfirmed batch accepted: "+failure)
            } catch (_: java.io.IOException) {}
        }
    }
    @Test fun orphanCleanupNeverRemovesKnownRecentOrForeignFiles() {
        val name = "a".repeat(36)+".video"
        val now = 1700000000000L
        val old = now-NativeOriginalPolicy.LEASE_MS
        val kind = NativeOfflineFiles.Kind.VIDEO
        assertTrue(NativeOriginalPolicy.reclaimable(name,kind,emptySet(),old,now))
        assertTrue(NativeOriginalPolicy.reclaimable("b".repeat(36)+".tmp",kind,emptySet(),old,now))
        assertFalse(NativeOriginalPolicy.reclaimable(name,kind,setOf(name),old,now))
        assertFalse(NativeOriginalPolicy.reclaimable(name,kind,emptySet(),old+1,now))
        assertFalse(NativeOriginalPolicy.reclaimable(name,kind,emptySet(),0,now))
        assertFalse(NativeOriginalPolicy.reclaimable(name,NativeOfflineFiles.Kind.AUDIO,emptySet(),old,now))
        assertFalse(NativeOriginalPolicy.reclaimable("../"+name,kind,emptySet(),old,now))
    }
}
