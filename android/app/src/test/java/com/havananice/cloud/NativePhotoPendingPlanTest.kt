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
    @Test fun largeFreshLibraryMakesPreviewsEligibleBeforeAllThumbnailsFinish() {
        val rows=(0 until 130).map{row("photo-$it")}
        val plan=NativePhotoPendingPlan.select(rows,emptyMap())
        assertEquals(260,plan.pending.size)
        assertEquals(260,plan.pending.toSet().size)
        assertEquals((0 until 64).map{id("photo-$it","thumbnail")},plan.pending.take(64))
        assertEquals((0 until 8).map{id("photo-$it","preview")},plan.pending.drop(64).take(8))
        for(index in rows.indices) {
            check(plan.pending.indexOf(id("photo-$index","thumbnail")) <
                plan.pending.indexOf(id("photo-$index","preview")))
        }
    }
    @Test fun largeResumeStartsBoundedPreviewTrancheForPhysicallyReadyThumbnails() {
        val rows=(0 until 130).map{row("photo-$it")}
        val confirmed=buildMap {
            for(i in 0 until 64)put(id("photo-$i","thumbnail"),20L)
            for(i in 0 until 8)put(id("photo-$i","preview"),500L)
            // A stale or foreign receipt must not affect the order or count.
            put(id("photo-64","thumbnail",revision="old"),20L)
            put(id("photo-65","thumbnail",account="foreign"),20L)
        }
        val plan=NativePhotoPendingPlan.select(rows,confirmed)
        assertEquals(64,plan.thumbnailsReady)
        assertEquals(8,plan.previewsReady)
        assertEquals(5280L,plan.storedBytes)
        assertEquals(188,plan.pending.size)
        assertEquals(188,plan.pending.toSet().size)
        assertEquals((8 until 16).map{id("photo-$it","preview")},plan.pending.take(8))
        assertEquals(id("photo-64","thumbnail"),plan.pending[8])
        check(plan.pending.none{it in confirmed})
        for(i in 64 until 130)check(plan.pending.indexOf(id("photo-$i","thumbnail"))<
            plan.pending.indexOf(id("photo-$i","preview")))
    }
    @Test fun largeLibraryWithAllThumbnailsVerifiedDrainsEveryMissingPreview() {
        val rows=(0 until 130).map{row("photo-$it")}
        val confirmed=rows.associate {id(it.key,"thumbnail") to 20L}
        val plan=NativePhotoPendingPlan.select(rows,confirmed)
        assertEquals(130,plan.thumbnailsReady)
        assertEquals(0,plan.previewsReady)
        assertEquals(rows.map{id(it.key,"preview")},plan.pending)
    }
    @Test fun qualityTrancheUsesExactVerifiedSmallDigestWithoutChangingNormalPlan() {
        val small="a".repeat(64)
        val display="b".repeat(64)
        val rows=(1..14).map { n ->
            row("drime:$n",account="drime:primary").copy(source=NativePhotoSourcePolicy.Metadata(
                "drime",n.toString(),"original_$n",1234,"c".repeat(64),
                NativePhotoSourcePolicy.Derivative((n+100).toString(),"small_$n",20,small),
                NativePhotoSourcePolicy.Derivative((n+200).toString(),"display_$n",200,display,800,600)))
        }
        val previews=rows.map{id(it.key,"preview",account="drime:primary")}
        val verified=previews.associateWith{20L}
        val digests=previews.associateWith{small}.toMutableMap()
        digests[previews[0]]=display
        digests.remove(previews[1])
        val plan=NativePhotoPendingPlan.select(rows,verified,digests)
        assertEquals(14,plan.previewsReady)
        assertEquals(280L,plan.storedBytes)
        assertEquals(14,plan.pending.size)
        assertEquals(previews.drop(2).take(8),plan.upgrades.keys.toList())
        check(plan.upgrades.keys.none{it in plan.pending})
        assertEquals(0,NativePhotoPendingPlan.select(rows,verified).upgrades.size)
        val overview=NativePhotoQueue.Overview(14,0,14,280L)
        assertEquals(overview.copy(storedBytes=460L),overview.replacePreview(20L,200L))
        assertEquals(null,overview.replacePreview(300L,200L))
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
