package com.havananice.cloud

import java.io.ByteArrayInputStream
import java.io.File
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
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
    @Test fun previewUpgradeRequiresExactDistinctAttestedDrimeDerivatives() {
        val base=row()
        val display=checkNotNull(base.source.display).copy(sha256="b".repeat(64))
        val valid=base.copy(source=base.source.copy(display=display))
        val upgrade=checkNotNull(NativePhotoSourcePolicy.previewUpgrade(valid,id("preview")))
        assertEquals(NativePhotoSourcePolicy.Expected(4,sha),upgrade.from)
        assertEquals(NativePhotoSourcePolicy.Expected(8,"b".repeat(64)),upgrade.to)
        assertNull(NativePhotoSourcePolicy.previewUpgrade(base,id("preview")))
        assertNull(NativePhotoSourcePolicy.previewUpgrade(valid,id("thumbnail")))
        assertNull(NativePhotoSourcePolicy.previewUpgrade(valid,id("preview").copy(revision="wrong")))
        assertNull(NativePhotoSourcePolicy.previewUpgrade(valid.copy(source=valid.source.copy(originalSha=null)),id("preview")))
        assertNull(NativePhotoSourcePolicy.previewUpgrade(valid.copy(source=valid.source.copy(thumbnail=null)),id("preview")))
        assertNull(NativePhotoSourcePolicy.previewUpgrade(valid.copy(source=valid.source.copy(display=display.copy(width=1601))),id("preview")))
        assertNull(NativePhotoSourcePolicy.previewUpgrade(valid.copy(trashed=true),id("preview")))
    }
    @Test fun googleCannotReceiveDrimeHintOrLocator() {
        val other=row().copy(accountId="google:one")
        val source=NativePhotoSourcePolicy.resolve(other,id("preview").copy(accountId="google:one"))
        assertNull(source.hint)
        assertNull(source.expected)
        assertNull(source.url.toHttpUrl().queryParameter("drimeId"))
        assertEquals("r1",source.url.toHttpUrl().queryParameter("v"))
    }
    @Test fun googleRequiresRealDriveRevisionAndExactProofHeader() {
        val row=NativePhotoPendingPlan.Row("google:one","g-key","2026-12-29T12:00:00Z","image/jpeg",false,
            NativePhotoSourcePolicy.Metadata(provider="google-drive",remoteId="gid",driveRevision="2026-12-29T12:00:00Z"))
        fun id(kind:String)=NativePhotoIdentity("google:one","g-key",row.revision,kind)
        val thumb=NativePhotoSourcePolicy.resolve(row,id("thumbnail"))
        assertEquals("x-hn-google-thumb",thumb.google!!.header)
        assertEquals(row.revision,thumb.url.toHttpUrl().queryParameter("v"))
        assertEquals("%5B%22g-key%22%2C%22google%3Aone%22%2C%22gid%22%2C%222026-12-29T12%3A00%3A00Z%22%5D",thumb.google!!.value)
        assertTrue(thumb.acceptsGoogle(thumb.google!!.value))
        assertFalse(thumb.acceptsGoogle(null))
        assertFalse(thumb.acceptsGoogle(thumb.google!!.value+"x"))
        assertEquals("x-hn-google-preview",NativePhotoSourcePolicy.resolve(row,id("preview")).google!!.header)
        assertFalse(NativePhotoSourcePolicy.resolve(row.copy(source=row.source.copy(driveRevision=null)),id("thumbnail")).hasProof())
    }
    @Test fun cancellationCancelsCurrentAndRejectsLateSocketWithoutNetwork() {
        val client=OkHttpClient()
        fun call()=client.newCall(Request.Builder().url("https://example.invalid/").build())
        val stop=NativePhotoCancellation()
        val first=call()
        assertTrue(stop.attach(first))
        stop.cancel()
        assertTrue(first.isCanceled())
        assertFalse(stop.running())
        stop.detach(first)
        val late=call()
        assertFalse(stop.attach(late))
        assertTrue(late.isCanceled())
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
