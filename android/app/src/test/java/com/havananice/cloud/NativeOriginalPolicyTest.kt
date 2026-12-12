package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test

class NativeOriginalPolicyTest {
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
    @Test fun maintenanceUsesOnlyDistinctMatchingVideoKeysForSmallInventory() {
        val reads = mutableListOf<String>()
        val copies = listOf("a" to "id-a","a" to "id-a","b" to "id-b")
        val result = NativeOriginalPolicy.maintenanceCatalog(copies,
            { key -> reads.add(key); "id-"+key },
            { error("unexpected full scan") })
        assertEquals(listOf("a","b"),reads)
        assertEquals(mapOf("a" to "id-a","b" to "id-b"),result)
        assertTrue(copies.none { NativeOriginalPolicy.revoked(it.second,it.first,result) })
        assertTrue(NativeOriginalPolicy.maintenanceCatalog(emptyList(),
            { error("unexpected point read") }, { error("unexpected full read") }).isEmpty())
    }
    @Test fun maintenanceFallsBackWithoutGuessingAbsenceOrChangedIdentity() {
        val copies = listOf("a" to "id-a","b" to "id-b")
        for (point in listOf(null,"changed")) {
            var full = 0
            val result = NativeOriginalPolicy.maintenanceCatalog(copies,
                { point }, { full++; mapOf("a" to null,"b" to "id-b") })
            assertEquals(1,full)
            assertFalse(NativeOriginalPolicy.revoked("id-a","a",result))
        }
        val missing = NativeOriginalPolicy.maintenanceCatalog(copies,
            { null }, { mapOf("b" to "id-b") })
        assertTrue(NativeOriginalPolicy.revoked("id-a","a",missing))
    }
    @Test fun maintenanceBoundsPointRequestsAndNeverFallsBackOnTransportFailure() {
        val many = (1..33).map { "key-"+it to "id-"+it }
        var full = 0
        val scan = { full++; emptyMap<String,String?>() }
        NativeOriginalPolicy.maintenanceCatalog(many,{ error("too many point requests") },scan)
        NativeOriginalPolicy.maintenanceCatalog(listOf("a" to "x","a" to "y"),
            { error("conflicting receipts") },scan)
        assertEquals(2,full)
        try {
            NativeOriginalPolicy.maintenanceCatalog(listOf("a" to "x"),
                { throw java.io.IOException("quota or network") },scan)
            fail("transport failure must propagate")
        } catch (_: java.io.IOException) {}
        assertEquals(2,full)
        val boundary = (1..32).map { "key-"+it to "id-"+it }
        assertEquals(32,NativeOriginalPolicy.maintenanceCatalog(boundary,
            { it.replace("key-","id-") },{ error("unexpected full scan") }).size)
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
