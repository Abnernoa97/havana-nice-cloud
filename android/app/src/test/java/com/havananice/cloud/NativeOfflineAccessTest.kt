package com.havananice.cloud

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeOfflineAccessTest {
    private val etag = "\"hn-catalog-test\""
    private val sha = "a".repeat(64)
    private val binding = "b".repeat(64)
    private val grant = NativeOfflineAccess.Grant(etag, sha, binding)
    private val catalog = NativePhotoStore.PhotoCatalog(etag, sha, 1)
    @Test fun onlyExactCatalogAndUnchangedOrAbsentCookieAreAdmitted() {
        assertTrue(grant.allows(catalog,binding))
        assertTrue(grant.allows(catalog,null))
        assertFalse(grant.allows(catalog,"c".repeat(64)))
        assertFalse(grant.allows(catalog.copy(sha="c".repeat(64)),null))
        assertFalse(grant.allows(null,binding))
    }
}
