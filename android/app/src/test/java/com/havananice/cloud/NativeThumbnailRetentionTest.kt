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
}
