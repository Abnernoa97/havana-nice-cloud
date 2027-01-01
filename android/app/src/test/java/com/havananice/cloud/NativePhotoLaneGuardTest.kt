package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test

class NativePhotoLaneGuardTest {
    @Test fun threeProofRejectionsDoNotStarveLaterValidRowsOrOtherAccounts() {
        val guard=NativePhotoLaneGuard()
        repeat(3){guard.rejected("a")}
        assertTrue(guard.held("a"))
        assertTrue(guard.allow("b"))
        repeat(63){assertFalse(guard.allow("a"))}
        assertTrue(guard.allow("a"))
        guard.success("a")
        assertFalse(guard.held("a"))
        repeat(200){assertTrue(guard.allow("a"))}
    }
    @Test fun missingLaneHasBoundedProbesAndExactReset() {
        val guard=NativePhotoLaneGuard()
        repeat(15){guard.missing("a")}
        assertTrue(guard.allow("a"))
        guard.missing("a")
        repeat(3){
            repeat(63){assertFalse(guard.allow("a"))}
            assertTrue(guard.allow("a"))
            guard.missing("a")
        }
        repeat(2000){assertFalse(guard.allow("a"))}
        assertTrue(guard.anyHeld())
        assertTrue(guard.allow("another"))
        guard.success("a")
        assertFalse(guard.anyHeld())
    }
}
