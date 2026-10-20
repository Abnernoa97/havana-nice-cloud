package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test

class NativePhotoLogoutGuardTest {
    @Test fun oldPendingRequestRemainsBlockedAfterLogoutClick() {
        val gate = NativePhotoLogoutGuard()
        assertTrue(gate.allows("session-a"))
        gate.block("session-a")
        assertFalse(gate.allows("session-a"))
        assertFalse(gate.allows(""))
        assertTrue("A new authenticated cookie is not the logged-out cookie",
            gate.allows("session-b"))
        assertFalse("Old stream cannot revive on later callbacks",
            gate.allows("session-a"))
    }

    @Test fun emptyLogoutFingerprintCannotAccidentallyBlockFreshLogin() {
        val gate = NativePhotoLogoutGuard()
        gate.block("")
        assertTrue(gate.allows("new-session"))
    }
}
