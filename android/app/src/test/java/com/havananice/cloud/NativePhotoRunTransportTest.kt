package com.havananice.cloud

import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

class NativePhotoRunTransportTest {
    @Test fun sameNetworkAndPolicyReuseOneClient() {
        var created=0
        val transport=NativePhotoRunTransport({"wifi-A"},{true}) { _:Boolean -> created++;Any() }
        val first=transport.get(true)
        repeat(100){assertSame(first,transport.get(true))}
        assertEquals(1,created)
    }
    @Test fun cannotReuseAnAdmittedRunAcrossNetworkOrWifiPolicyChanges() {
        var connection:String?="wifi-A"
        var wifi=true
        var created=0
        val transport=NativePhotoRunTransport({connection},{wifi}) { _:Boolean -> created++;Any() }
        transport.get(true)
        assertTrue(runCatching{transport.get(false)}.isFailure)
        wifi=false
        assertTrue(runCatching{transport.get(true)}.isFailure)
        wifi=true;connection="wifi-B"
        assertTrue(runCatching{transport.get(true)}.isFailure)
        connection=null
        assertTrue(runCatching{transport.get(true)}.isFailure)
        assertEquals(1,created)
    }
    @Test fun bindingRequiresNetworkToRemainStableDuringConstruction() {
        var connection="A"
        val transport=NativePhotoRunTransport({connection},{true}) { _:Boolean -> connection="B";Any() }
        assertTrue(runCatching{transport.get(true)}.isFailure)
    }
}
