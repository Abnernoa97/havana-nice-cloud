package com.havananice.cloud

import androidx.work.WorkInfo
import org.junit.Assert.*
import org.junit.Test
import org.junit.Rule
import org.junit.rules.TemporaryFolder
import java.util.UUID
import java.io.IOException

class NativeDrimeDirectUploadTest {
    @get:Rule val temp = TemporaryFolder()
    private val id = UUID.randomUUID().toString()
    private val item = QueueItem(id, "batch", 0, 1, "content://fixture/1", "test.mp4",
        6L*1024*1024, "video/mp4", null, "Root", storageProvider = "auto")
    @Test fun pilotNeverMigratesExistingSessionsOrOutsideGeometry() {
        assertTrue(NativeDrimeDirectUpload.eligible(item))
        for (excluded in listOf(item.copy(storageProvider="google"), item.copy(storageProvider="drime"),
            item.copy(drimeDirectV2=true), item.copy(drimeSha256="a".repeat(64)),
            item.copy(uploadedBytes=1), item.copy(finalChunkUncertain=true), item.copy(sessionUrl="old"),
            item.copy(nativeUploadKey="old"), item.copy(accountId="old"), item.copy(remoteId="old"),
            item.copy(size=0), item.copy(size=10_000_000_001L), item.copy(category="audio")))
            assertFalse(NativeDrimeDirectUpload.eligible(excluded))
    }

    @Test fun freshDrimeBatchCanEscapeCancelledPredecessorWithoutChangingReceipts() {
        val fresh = List(4) { i -> item.copy(id="new-$i", batchId="new-batch", order=i, batchTotal=4) }
        assertTrue(UploadScheduler.canWakeFreshDrimeQueue(fresh))
        assertFalse(UploadScheduler.canWakeFreshDrimeQueue(emptyList()))
        for (blocked in listOf(item.copy(state="UPLOADING"), item.copy(retryCount=1),
            item.copy(error="pending"), item.copy(uploadedBytes=1), item.copy(sessionUrl="old"),
            item.copy(nativeUploadKey="old"), item.copy(remoteId="old"), item.copy(finalChunkUncertain=true),
            item.copy(storageProvider="drime", drimeDirectV2=true, drimeSha256="a".repeat(64)),
            item.copy(storageProvider="google"), item.copy(category="audio")))
            assertFalse(UploadScheduler.canWakeFreshDrimeQueue(fresh + blocked))
        assertEquals(0L, fresh.sumOf { it.uploadedBytes })
    }

    @Test fun onlyOneSleepingPredecessorAndBlockedSuccessorsMayBeReplaced() {
        val e = WorkInfo.State.ENQUEUED
        val b = WorkInfo.State.BLOCKED
        val r = WorkInfo.State.RUNNING
        assertTrue(UploadScheduler.canWakeBlockedChain(listOf(e)))
        assertTrue(UploadScheduler.canWakeBlockedChain(listOf(b, e, b)))
        for (states in listOf(emptyList(), listOf(b), listOf(e,e), listOf(e,r),
            listOf(r,b), listOf(e,b,r), listOf(e,WorkInfo.State.SUCCEEDED)))
            assertFalse(UploadScheduler.canWakeBlockedChain(states))
    }

    @Test fun ownerSurvivesRestartAndMissingOrCorruptProofNeverRotates() {
        val path = temp.root
        assertThrows(IOException::class.java){ DirectUploadProof(path,id).readOrCreate(false) }
        val first = DirectUploadProof(path,id).readOrCreate(true)
        assertTrue(first.matches(Regex("[a-f0-9]{64}")))
        assertEquals(first,DirectUploadProof(path,id).readOrCreate(false))
        assertEquals(first,DirectUploadProof(path,id).readOrCreate(true))
        assertNotEquals(first,DirectUploadProof(path,UUID.randomUUID().toString()).readOrCreate(true))
        java.io.File(path,"owner-$id").writeText("broken")
        assertThrows(IOException::class.java){ DirectUploadProof(path,id).readOrCreate(true) }
        assertEquals("broken",java.io.File(path,"owner-$id").readText())
    }

    @Test fun geometryChosenOnceAndOldSessionsKeepFiveMiB() {
        val mib=1024L*1024
        assertEquals(5*mib,NativeDrimeDirectUpload.preferredPartBytes(64*mib-1))
        assertEquals(64*mib,NativeDrimeDirectUpload.preferredPartBytes(64*mib))
        assertEquals(64*mib,NativeDrimeDirectUpload.preferredPartBytes(128*mib))
        assertEquals(64*mib,NativeDrimeDirectUpload.preferredPartBytes(1024*mib))
        assertEquals(2,NativeDrimeDirectGeometry(100*mib,NativeDrimeDirectUpload.preferredPartBytes(100*mib)).count)
        assertEquals(64*mib,NativeDrimeDirectUpload.preferredPartBytes(1024*mib+1))
        val legacy=item.copy(size=128*mib,storageProvider="drime",drimeDirectV2=true)
        assertEquals(5*mib,legacy.drimeDirectPartBytes)
        assertEquals(26,NativeDrimeDirectGeometry(legacy.size,legacy.drimeDirectPartBytes).count)
        assertEquals(2,NativeDrimeDirectGeometry(legacy.size,64*mib).count)
    }

    @Test fun smallPhotosUseSingleFinalPartWithSameAdmissionGuards() {
        val mib=1024L*1024
        for (size in listOf(100L*1024,mib,4928307L,5*mib-1,5*mib,5*mib+1,6*mib,64*mib)) {
            val photo=item.copy(name="test.jpg",mimeType="image/jpeg",size=size)
            assertTrue(NativeDrimeDirectUpload.eligible(photo))
            val g=NativeDrimeDirectGeometry(size,NativeDrimeDirectUpload.preferredPartBytes(size))
            assertEquals(size,g.offset(g.count)+g.length(g.count))
            if(size<=5*mib) assertEquals(1,g.count)
            assertFalse(NativeDrimeDirectUpload.eligible(photo.copy(storageProvider="drime")))
            assertFalse(NativeDrimeDirectUpload.eligible(photo.copy(uploadedBytes=1)))
        }
    }

    @Test fun timingDistinguishesReturnedBytesAndFailuresAndBoundsSamples() {
        var now = 0L
        val timing = DrimeUploadTiming { now }
        repeat(130) { timing.measure("put", 10) { now += 2_000_000; "ok" } }
        assertThrows(IOException::class.java) {
            timing.measure("put", 99) { now += 3_000_000; throw IOException("private fixture") }
        }
        timing.measure("unknown-private-stage", 10) { now += 1_000_000 }
        val report = timing.report()
        assertTrue(report.contains("put/returned: n=130; bytes=1300; totalMs=260; recientes=128"))
        assertTrue(report.contains("put/failed: n=1; bytes=0; totalMs=3"))
        assertFalse(report.contains("private fixture"))
        assertFalse(report.contains("unknown-private-stage"))
    }

    @Test fun queueReadCacheKeepsExactRawAuthorityAndIndependentListsFor400Items() {
        val cache = UploadQueueReadCache<QueueItem>()
        val source = List(400) { i -> item.copy(id="fixture-$i", order=i, batchTotal=400) }
        var parses = 0
        val decode: (String) -> List<QueueItem> = { raw ->
            parses++
            if (raw == "v1") source else source.map { it.copy(state="UPLOADING") }
        }
        val first = cache.read("v1",decode)
        first[0] = first[0].copy(state="DONE")
        first.removeAt(1)
        repeat(400) { assertEquals(source,cache.read("v1",decode)) }
        assertEquals(1,parses)
        assertEquals("UPLOADING",cache.read("v2",decode).first().state)
        assertEquals(2,parses)
        assertTrue(cache.read(null,decode).isEmpty())
        assertEquals(source,cache.read("v1",decode))
        assertEquals(3,parses)
    }

    @Test fun queueReadCacheDoesNotKeepCorruptOrOversizeSnapshots() {
        val cache = UploadQueueReadCache<String>(maxChars=4,maxItems=2)
        var parses=0
        val decode: (String) -> List<String> = { raw ->
            parses++
            when(raw) { "bad" -> throw IllegalArgumentException("fixture"); "many" -> listOf("a","b","c"); else -> listOf(raw) }
        }
        repeat(2) { assertTrue(cache.read("bad",decode).isEmpty()) }
        repeat(2) { assertEquals(listOf("large"),cache.read("large",decode)) }
        repeat(2) { assertEquals(3,cache.read("many",decode).size) }
        assertEquals(6,parses)
        repeat(2) { assertEquals(listOf("good"),cache.read("good",decode)) }
        assertEquals(7,parses)
    }

    @Test fun nextPendingMatchesStableRetryOrderForLargeMixedQueues() {
        val random = java.util.Random(62)
        for (count in listOf(0, 50, 100, 400, 800)) {
            repeat(20) {
                val queue = List(count) { i ->
                    item.copy(id="fixture-$i", order=i, batchTotal=count,
                        state=listOf("QUEUED","UPLOADING","DONE","CANCELLED","SKIPPED")[random.nextInt(5)],
                        retryCount=random.nextInt(5),
                        category=if(i%4==0) "audio" else "gallery",
                        storageProvider=listOf("auto","google","drime")[i%3])
                }
                val attempted = queue.filter { random.nextBoolean() }.map { it.id }.toSet()
                val expected = queue.filter { it.state=="QUEUED" || it.state=="UPLOADING" }
                    .sortedBy { it.retryCount }.firstOrNull { it.id !in attempted }
                assertEquals(expected, selectNextPendingUpload(queue, attempted))
                val excluded = attempted + listOfNotNull(expected?.id)
                assertEquals(queue.filter { it.state=="QUEUED" || it.state=="UPLOADING" }
                    .sortedBy { it.retryCount }.firstOrNull { it.id !in excluded },
                    selectNextPendingUpload(queue, excluded))
                assertNull(selectNextPendingUpload(queue, queue.map { it.id }.toSet()))
            }
        }
    }

    @Test fun statusProjectionMatchesPreviousScansForMixedLargeQueues() {
        val random = java.util.Random(76)
        for (count in listOf(0, 1, 50, 100, 400, 800)) repeat(20) {
            val queue = List(count) { i ->
                item.copy(id="fixture-$i", order=i, batchTotal=count,
                    state=listOf("QUEUED","UPLOADING","DONE","CANCELLED","SKIPPED")[random.nextInt(5)],
                    uploadedBytes=random.nextInt(1000).toLong(), size=800,
                    error=if(random.nextBoolean()) null else "fixture error $i",
                    remoteId=if(random.nextBoolean()) null else "remote-$i",
                    category=if(i%4==0) "audio" else "gallery",
                    storageProvider=listOf("auto","google","drime")[i%3])
            }
            val live = queue.associate { it.id to random.nextInt(1200).toLong() }
            val canCancel: (QueueItem)->Boolean = { it.state=="QUEUED" && it.remoteId==null }
            for (group in listOf(queue,queue.filter{it.category=="gallery"},queue.filter{it.category=="audio"})) {
                val actual=summarizeUploadStatus(group,live,canCancel)
                val pending: (QueueItem)->Boolean={it.state=="QUEUED"||it.state=="UPLOADING"}
                assertEquals(group.firstOrNull {it.state=="UPLOADING"},actual.firstUploading)
                assertEquals(group.firstOrNull(pending),actual.firstPending)
                assertEquals(group.firstOrNull{pending(it)&&it.error!=null}?.error,actual.firstPendingError)
                assertEquals(group.lastOrNull{it.state=="SKIPPED"}?.error,actual.lastSkippedError)
                assertEquals(group.sumOf{it.size},actual.totalBytes)
                assertEquals(group.sumOf{it.uploadedBytes.coerceIn(0L,it.size)},actual.confirmedBytes)
                assertEquals(group.sumOf{maxOf(it.uploadedBytes,if(it.state=="UPLOADING") live[it.id]?:0L else 0L).coerceIn(0L,it.size)},actual.sentBytes)
                assertEquals(group.count{it.state=="DONE"},actual.done)
                assertEquals(group.count{it.state=="SKIPPED"||it.state=="CANCELLED"},actual.skipped)
                assertEquals(group.count(canCancel),actual.cancelable)
                assertEquals(group.filter{it.state=="DONE"}.mapNotNull{it.remoteId},actual.completedRemoteIds)
                assertEquals(group.filter{it.state=="DONE"&&it.storageProvider=="drime"}.mapNotNull{it.remoteId},actual.completedDrimeRemoteIds)
            }
        }
    }

    @Test fun queueTimingKeepsMicrosecondsAndDoesNotChangeReturnedValuesOrFailures() {
        var now=0L
        val timing=DrimeUploadTiming { now }
        repeat(130) {
            assertEquals(7,timing.measure("queueRead") { now+=250_000; 7 })
        }
        timing.measure("queueDecode") { now+=700_000 }
        assertThrows(IOException::class.java) {
            timing.measure("queueCommit") { now+=1_200_000; throw IOException("private fixture") }
        }
        val report=timing.report()
        assertTrue(report.contains("queueRead/returned: n=130; totalUs=32500; recientes=128; p50Us=250; p95Us=250"))
        assertTrue(report.contains("queueDecode/returned: n=1; totalUs=700"))
        assertTrue(report.contains("queueCommit/failed: n=1; totalUs=1200"))
        assertFalse(report.contains("private fixture"))
    }

    @Test fun practicalCeilingMatchesVerifiedLab() {
        assertEquals(10_000_000_000L,NativeDrimeDirectUpload.MAX_NEW_BYTES)
        assertEquals(10_000_000_000L,NativeDrimeDirectUpload.VERIFIED_PILOT_BYTES)
        assertFalse(NativeDrimeDirectUpload.eligible(item.copy(size=10_000_000_001L)))
        assertTrue(NativeDrimeDirectUpload.eligible(item.copy(size=10_000_000_000L)))
    }
    @Test fun pipelineAndSidecarTimingKeepsBoundedSamplesAndFailureSeparate() {
        var now=0L
        val timing=DrimeUploadTiming { now }
        repeat(400) {
            val start=now
            now+=250_000
            timing.elapsed("pipelineRollingData",start,true)
            timing.measure("sidecarBusy"){now+=1_000}
        }
        val start=now
        now+=1_500_000
        timing.elapsed("pipelineRollingTail",start,false)
        assertThrows(IOException::class.java){timing.measure("sidecarHash"){now+=2_000_000;throw IOException("private fixture")}}
        val report=timing.report()
        assertTrue(report.contains("pipelineRollingData/returned: n=400; totalUs=100000; recientes=128"))
        assertTrue(report.contains("sidecarBusy/returned: n=400; totalUs=400; recientes=128"))
        assertTrue(report.contains("pipelineRollingTail/failed: n=1; totalUs=1500"))
        assertTrue(report.contains("sidecarHash/failed: n=1; totalUs=2000"))
        assertFalse(report.contains("private fixture"))
    }

}
