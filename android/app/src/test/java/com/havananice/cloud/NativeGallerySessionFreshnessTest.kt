package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test

class NativeGallerySessionFreshnessTest {
    @Test fun rejectsAllCachedImagesBeforeSuccessfulAuthenticatedResponse() {
        var time = 2000L
        val gate = NativeGallerySessionFreshness({time}, 20000L)
        assertFalse(gate.recentlyAuthorized("a"))
        gate.verifiedByAuthenticatedResponse("a")
        assertTrue(gate.recentlyAuthorized("a"))
        assertFalse(gate.recentlyAuthorized("another-account"))
        time += 20001L
        assertFalse(gate.recentlyAuthorized("a"))
    }

    @Test fun explicitRevocationFailureOrTimeRollbackInvalidatesWarmCache() {
        var t = 3000L
        val guard = NativeGallerySessionFreshness({t})
        guard.verifiedByAuthenticatedResponse("a")
        guard.revoke("b")
        assertTrue(guard.recentlyAuthorized("a"))
        guard.revoke("a")
        assertFalse(guard.recentlyAuthorized("a"))
        guard.verifiedByAuthenticatedResponse("a")
        t -= 1
        assertFalse(guard.recentlyAuthorized("a"))
        guard.invalidateAll()
        assertFalse(guard.recentlyAuthorized("a"))
    }

    @Test fun blankSessionsNeverBecomeAuthorized() {
        val g = NativeGallerySessionFreshness({10})
        g.verifiedByAuthenticatedResponse("")
        assertFalse(g.recentlyAuthorized(""))
    }
}
