package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test

class NativePhotoRunSessionTest {
    private val session="hn_cloud_session=v1.2000."+ "a".repeat(43)
    @Test fun acceptsExactlyOneUnexpiredCloudCookie() {
        assertEquals(session to 2000L,
            NativePhotoRunSession.parseCookie(listOf("other=x; Path=/","$session; Secure; HttpOnly"),1000))
        assertNull(NativePhotoRunSession.parseCookie(listOf("$session; Path=/",session),1000))
        assertNull(NativePhotoRunSession.parseCookie(listOf(session),2000))
    }
    @Test fun requiresOneExactNativeProtocolBeforeUsingSession() {
        assertTrue(NativePhotoRunSession.acceptsProtocol(listOf("v1")))
        for(headers in listOf(emptyList(),listOf("v2"),listOf("v1","v1"),listOf("v1, v1"),listOf(" v1")))
            assertFalse(NativePhotoRunSession.acceptsProtocol(headers))
    }
    @Test fun rejectsWrongNameMalformedAndInjectedValues() {
        for(value in listOf("other=abc","hn_cloud_session=v1.2000.invalid","hn_cloud_session=v2.2000."+"a".repeat(43),
            "$session\r\nCookie: other=1","hn_cloud_session=v1.9999999999999999999999999."+"a".repeat(43),
            "hn_cloud_session=", "hn_cloud_session")) {
            assertNull(NativePhotoRunSession.parseCookie(listOf(value),1000))
        }
    }
}
