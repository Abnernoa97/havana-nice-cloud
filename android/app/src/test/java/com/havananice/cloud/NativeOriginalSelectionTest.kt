package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test

class NativeOriginalSelectionTest {
    @Test fun sessionBindingIsNotCookieAndChangesWithSession() {
        val one = NativeOriginalSelection.fingerprint("hn_cloud_session=one")
        val two = NativeOriginalSelection.fingerprint("hn_cloud_session=two")
        assertTrue(NativeOfflineFiles.validDigest(one))
        assertNotEquals(one,two)
        assertFalse(one.contains("hn_cloud_session"))
        assertEquals(one,NativeOriginalSelection.fingerprint("hn_cloud_session=one"))
    }
    @Test fun onlyOriginalLibrariesAreAdmitted() {
        assertNull(NativeOriginalSelection.kind("photo"))
        assertNull(NativeOriginalSelection.kind("thumbnail"))
        assertEquals(NativeOfflineFiles.Kind.AUDIO,NativeOriginalSelection.kind("audio"))
        assertEquals(NativeOfflineFiles.Kind.VIDEO,NativeOriginalSelection.kind("video"))
    }
}
