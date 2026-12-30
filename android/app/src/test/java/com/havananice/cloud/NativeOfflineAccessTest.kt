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
    @Test fun readerProofRequiresOfflineConsentAndExactCredentialRevision() {
        val witness="e".repeat(64)
        val proof=NativeOfflineAccess.ReaderProof(grant,"00000000-0000-0000-0000-000000000001",witness)
        assertTrue(proof.allows(catalog,null,witness,true,true))
        assertTrue(proof.allows(catalog,binding,witness,true,true))
        assertFalse(proof.allows(catalog,null,witness,false,true))
        assertFalse(proof.allows(catalog,null,witness,true,false))
        assertFalse(proof.allows(catalog,null,null,true,true))
        assertFalse(proof.allows(catalog,null,"f".repeat(64),true,true))
        assertFalse(proof.allows(catalog,"c".repeat(64),witness,true,true))
        assertFalse(proof.allows(catalog.copy(sha="c".repeat(64)),null,witness,true,true))
    }
}
