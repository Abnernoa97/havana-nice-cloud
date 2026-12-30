package com.havananice.cloud

import org.junit.Assert.assertEquals
import org.junit.Test

class NativePhotoPendingPlanTest {
    private fun row(key:String,account:String="a",revision:String="r1",mime:String="image/jpeg",trashed:Boolean=false)=
        NativePhotoPendingPlan.Row(account,key,revision,mime,trashed)
    private fun id(key:String,kind:String,account:String="a",revision:String="r1")=
        NativePhotoIdentity(account,key,revision,kind)

    @Test fun exactReceiptsAvoidDownloadAndThumbnailsPrecedePreviews() {
        val rows=listOf(row("one"),row("two"),row("video",mime="video/mp4"),row("trash",trashed=true))
        val verified=mapOf(id("one","thumbnail") to 42L,id("two","preview") to 123L,
            id("two","thumbnail",account="other") to 99L,id("one","preview",revision="old") to 99L)
        val plan=NativePhotoPendingPlan.select(rows,verified)
        assertEquals(2,plan.photos)
        assertEquals(1,plan.thumbnailsReady)
        assertEquals(1,plan.previewsReady)
        assertEquals(165L,plan.storedBytes)
        assertEquals(listOf(id("two","thumbnail"),id("one","preview")),plan.pending)
    }
    @Test fun zeroOrOversizeReceiptsCannotBecomeReady() {
        val plan=NativePhotoPendingPlan.select(listOf(row("one")),
            mapOf(id("one","thumbnail") to 0L,id("one","preview") to NativePhotoFiles.MAX_IMAGE_BYTES+1))
        assertEquals(2,plan.pending.size)
        assertEquals(0L,plan.storedBytes)
    }
    @Test(expected=IllegalArgumentException::class)
    fun duplicateCatalogKeyCannotAuthorizePlan() {
        NativePhotoPendingPlan.select(listOf(row("one"),row("one",account="b")),emptyMap())
    }
    @Test(expected=IllegalArgumentException::class)
    fun missingAccountCannotAuthorizePhoto() {
        NativePhotoPendingPlan.select(listOf(row("one").copy(accountId=null)),emptyMap())
    }
    @Test fun emptyCatalogIsReadOnlyEmptyPlan() {
        assertEquals(emptyList<NativePhotoIdentity>(),NativePhotoPendingPlan.select(emptyList(),emptyMap()).pending)
    }
    @Test fun liveOverviewCountsOnlyExactConfirmedCopiesAndRejectsInvalidSizes() {
        val start=NativePhotoQueue.Overview(2,1,0,42L)
        val after=checkNotNull(start.include("thumbnail",123L))
        assertEquals(2,after.thumbnailsReady)
        assertEquals(165L,after.storedBytes)
        assertEquals(null,after.include("thumbnail",55L))
        assertEquals(null,after.include("preview",null))
        assertEquals(null,after.include("preview",0L))
        assertEquals(null,after.include("grid",7L))
        val full=checkNotNull(after.include("preview",400L))
        assertEquals(1,full.previewsReady)
        assertEquals(565L,full.storedBytes)
    }
}
