package com.havananice.cloud

import java.io.ByteArrayInputStream
import java.io.File
import okhttp3.HttpUrl.Companion.toHttpUrl
import org.junit.Assert.*
import org.junit.Test

class NativePhotoTransferTest {
    private val sha="a".repeat(64)
    private fun row()=NativePhotoPendingPlan.Row("drime:primary","drime:42","r1","image/jpeg",false,
        NativePhotoSourcePolicy.Metadata("drime","42","original_hash",1234,sha,
            NativePhotoSourcePolicy.Derivative("43","small_hash",4,sha),
            NativePhotoSourcePolicy.Derivative("44","large_hash",8,sha,800,600)))
    private fun id(kind:String)=NativePhotoIdentity("drime:primary","drime:42","r1",kind)
    @Test fun exactDrimeDisplayAndFallback() {
        val source=NativePhotoSourcePolicy.resolve(row(),id("preview"))
        val url=source.url.toHttpUrl()
        assertEquals("display",url.pathSegments.last())
        assertEquals("42",url.queryParameter("drimeId"))
        assertEquals(8L,source.expected!!.bytes)
        assertEquals(4L,source.fallback!!.expected!!.bytes)
        assertEquals("preview",source.fallback!!.url.toHttpUrl().pathSegments.last())
        assertTrue(source.hint!!.contains("%22display%22"))
    }
    @Test fun googleCannotReceiveDrimeHintOrLocator() {
        val other=row().copy(accountId="google:one")
        val source=NativePhotoSourcePolicy.resolve(other,id("preview").copy(accountId="google:one"))
        assertNull(source.hint)
        assertNull(source.expected)
        assertNull(source.url.toHttpUrl().queryParameter("drimeId"))
        assertEquals("r1",source.url.toHttpUrl().queryParameter("v"))
    }
    @Test(expected=IllegalArgumentException::class)
    fun revisionMismatchCannotResolve() {
        NativePhotoSourcePolicy.resolve(row(),id("preview").copy(revision="wrong"))
    }
    @Test fun verifiedStageRejectsWrongDigestOversizeAndPause() {
        val temp=File.createTempFile("photo",".tmp")
        try {
            val jpeg=byteArrayOf(-1,-40,-1,-39)
            val exact=NativePhotoSourcePolicy.Expected(4,NativePhotoFiles.sha256(jpeg))
            fun stage(expected:NativePhotoSourcePolicy.Expected?,input:ByteArray=jpeg,active:Boolean=true,space:Boolean=true)=
                NativePhotoTransfer.stage(temp,ByteArrayInputStream(input),4,4,"image/jpeg",expected,{active},{space})
            assertEquals(exact.sha,stage(exact).sha)
            assertTrue(runCatching { stage(exact.copy(sha=sha)) }.isFailure)
            assertTrue(runCatching { stage(exact,jpeg+byteArrayOf(1)) }.isFailure)
            assertTrue(runCatching { stage(exact,active=false) }.isFailure)
            assertTrue(runCatching { stage(exact,space=false) }.isFailure)
        } finally { temp.delete() }
    }
}
