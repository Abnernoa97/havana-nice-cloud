package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test

class NativeThumbnailRetentionTest {
    private val jpeg=byteArrayOf(-1,-40,-1,-39)
    private val sha=NativePhotoFiles.sha256(jpeg)
    private val id=NativePhotoIdentity("drime:primary","drime:42","r1","thumbnail")
    private val row=NativePhotoPendingPlan.Row("drime:primary","drime:42","r1","video/mp4",false,
        NativePhotoSourcePolicy.Metadata("drime","42","hash_42",1234,null,
            NativePhotoSourcePolicy.Derivative("43","small_hash",4,sha)))
    @Test fun officialDrimeRetainsExactDigestAndVideoCoverWithoutPreviewRights() {
        val accepted=NativeThumbnailRetentionPolicy.admit(row,id,"drime",null,jpeg)
        assertEquals(id,accepted?.identity)
        assertEquals(sha,accepted?.sha)
        assertNull(NativeThumbnailRetentionPolicy.admit(row,id,"drime",null,byteArrayOf(-1,-40,0,-1,-39)))
        assertNull(NativeThumbnailRetentionPolicy.admit(row,id.copy(kind="preview"),"drime",null,jpeg))
        assertNull(NativeThumbnailRetentionPolicy.admit(row.copy(trashed=true),id,"drime",null,jpeg))
        assertNull(NativeThumbnailRetentionPolicy.admit(row,id.copy(revision="old"),"drime",null,jpeg))
        assertNull(NativeThumbnailRetentionPolicy.admit(row,id.copy(accountId="other"),"drime",null,jpeg))
    }
    @Test fun gridMatchesJavascriptNamespaceWithoutMasqueradingAsOfficialCopy() {
        val proof=NativeThumbnailRetentionPolicy.gridProof(row)!!
        val accepted=NativeThumbnailRetentionPolicy.admit(row,id,"grid",proof,jpeg)!!
        assertEquals("grid-v1",accepted.identity.revision)
        assertEquals("thumbnail",accepted.identity.kind)
        assertEquals("grid-preview:42eb5761eae2a1e4b51ca3ba7f0ba993f2e42bef07dd7388ac8a7d15ca2ac9e9",accepted.identity.mediaKey)
        assertNotEquals(id,accepted.identity)
        assertNull(NativeThumbnailRetentionPolicy.admit(row.copy(source=row.source.copy(remoteHash="changed")),id,"grid",proof,jpeg))
        assertNull(NativeThumbnailRetentionPolicy.admit(row,id,"grid",proof+"x",jpeg))
    }
    @Test fun googleWitnessMustMatchCurrentProviderRevision() {
        val google=row.copy(accountId="a",key="g",revision="2026-12-29",source=NativePhotoSourcePolicy.Metadata(
            "google-drive","gid",driveRevision="2026-12-29"))
        val gid=NativePhotoIdentity("a","g","2026-12-29","thumbnail")
        val proof=NativePhotoSourcePolicy.resolve(google,gid).google!!.value
        assertEquals(gid,NativeThumbnailRetentionPolicy.admit(google,gid,"google",proof,jpeg)?.identity)
        assertNull(NativeThumbnailRetentionPolicy.admit(google,gid,"google",proof+"x",jpeg))
        assertNull(NativeThumbnailRetentionPolicy.admit(google,gid,"grid",proof,jpeg))
        assertNull(NativeThumbnailRetentionPolicy.admit(google,gid,"drime",null,jpeg))
        assertNull(NativeThumbnailRetentionPolicy.admit(google,gid,"google",proof,ByteArray(131073)))
    }
    @Test fun invalidDerivativeCanRecoverOnlyTheIndependentGrid() {
        val invalid=row.copy(mime="image/jpeg",source=row.source.copy(thumbnail=row.source.thumbnail!!.copy(sha256="invalid")))
        val source=NativePhotoSourcePolicy.resolve(invalid,id)
        assertFalse(source.hasProof())
        assertNotNull(source.legacyGrid)
        assertNull(NativePhotoSourcePolicy.resolve(invalid,id.copy(kind="preview")).legacyGrid)
        assertNotEquals(id,source.legacyGrid!!.target)
    }
    @Test fun legacyPrivateLocatorAllowsOnlySeparateGridNeverAnOfficialOrPreviewProof() {
        val legacy=row.copy(mime="image/jpeg",source=row.source.copy(thumbnail=null))
        val source=NativePhotoSourcePolicy.resolve(legacy,id)
        assertFalse(source.hasProof())
        val grid=source.legacyGrid!!
        assertEquals(NativeThumbnailRetentionPolicy.gridIdentity(legacy),grid.target)
        assertEquals("grid-v1",grid.target.revision)
        assertNotEquals(id,grid.target)
        assertEquals("%5B%2242%22%2C%22hash_42%22%2C1234%5D",grid.witness)
        assertTrue(source.url.contains("/thumbnail"))
        assertNull(NativePhotoSourcePolicy.resolve(legacy,id.copy(kind="preview")).legacyGrid)
        assertNull(NativePhotoSourcePolicy.resolve(legacy.copy(source=legacy.source.copy(remoteHash=null)),id).legacyGrid)
        assertNull(NativePhotoSourcePolicy.resolve(row.copy(mime="image/jpeg"),id).legacyGrid)
    }
}
