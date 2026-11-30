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
}
