package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test

class NativeGalleryAuthStatusPolicyTest {
    @Test fun onlyAnActualAuthenticatedTrueResponseGrantsCacheReuse() {
        assertTrue(NativeGalleryAuthStatusPolicy.permits(
            200, "application/json; charset=utf-8",
            """{"configured":true,"authenticated":true}""",
        ))
        assertTrue(NativeGalleryAuthStatusPolicy.permits(
            200, "application/json", """{ "authenticated": true, "configured":true }""",
        ))
    }

    @Test fun deniesStaleSessionsRedirectsAndMalformedOrSpoofedPayloads() {
        for ((status, body, contentType) in listOf(
            Triple(200, """{"authenticated":false}""", "application/json"),
            Triple(200, """{"authenticated":"true"}""", "application/json"),
            Triple(200, """{"authenticated":1}""", "application/json"),
            Triple(200, """{"configured":true}""", "application/json"),
            Triple(200, """{"message":"authenticated":true}""", "application/json"),
            Triple(200, """{"authenticated":false,"nested":{"authenticated":true}}""", "application/json"),
            Triple(200, """{"authenticated":false,"authenticated":true}""", "application/json"),
            Triple(401, """{"authenticated":true}""", "application/json"),
            Triple(302, """{"authenticated":true}""", "application/json"),
            Triple(200, """{"authenticated":true}""", "text/html"),
            Triple(200, "<html>logged in</html>", "application/json"),
        )) {
            assertFalse("$status $body", NativeGalleryAuthStatusPolicy.permits(status, contentType, body))
        }
        assertFalse(NativeGalleryAuthStatusPolicy.permits(
            200,"application/json"," ".repeat(513)+"{}"))
    }
}
