package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test

class NativeCompressedVideoTest {
    private val sha="a".repeat(64)
    private val primary=NativeOriginalMedia.fromCatalog(NativeOfflineFiles.Kind.VIDEO,"account","key",
        "remote","revision","video.mp4","video/mp4",1000,null,false)!!
    private fun candidate(account:String="account",revision:String="revision",bytes:Long=100,
                          digest:String=sha,sourceBytes:Long=1000,originalSize:Long=1000)=
        NativeCompressedVideo.fromProof(primary,"key",account,"remote",revision,"video/mp4",
            sourceBytes,null,"compressed","video/webm",originalSize,bytes,digest,"2026-11-30")
    @Test fun onlyExactCurrentSourceAndSmallerVerifiedDerivativeAreAdmitted() {
        val valid=candidate()!!
        assertEquals(primary,valid.primary)
        assertEquals(100L,valid.bytes)
        assertEquals(sha,valid.sha256)
        assertNull(candidate(account="other"))
        assertNull(candidate(revision="old"))
        assertNull(candidate(bytes=1000))
        assertNull(candidate(bytes=4))
        assertNull(candidate(sourceBytes=999))
        assertNull(candidate(originalSize=999))
        assertNull(candidate(digest="invalid"))
    }
}
