package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test
import org.junit.Rule
import org.junit.rules.TemporaryFolder
import okio.Buffer
import okio.buffer
import java.io.ByteArrayInputStream
import java.io.IOException
import java.util.UUID
import java.security.MessageDigest

class NativeDrimeDirectEngineTest {
    @get:Rule val temp = TemporaryFolder()
    private val id = UUID.randomUUID().toString()
    private val g = NativeDrimeDirectGeometry(5L*1024*1024+64,5L*1024*1024)
    private val hash = "a".repeat(64)
    private fun journal() = NativeDrimeDirectJournal(temp.root,id,g,hash)
    private val now = 1796950800000L
    private val key = "uploads/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222"
    private val host = "synthetic-lab.r2.cloudflarestorage.com"
    private val scope = MessageDigest.getInstance("SHA-256").digest("https://$host/fixture".toByteArray()).joinToString(""){"%02x".format(it.toInt() and 255)}
    private fun grant(n:Int):NativeDrimeDirectGrant {
        val url = "https://$host/fixture/$key?partNumber=$n&uploadId=fixture&X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature="+"a".repeat(64)+"&X-Amz-Date=20261211T010000Z&X-Amz-Expires=86400&X-Amz-SignedHeaders=host"
        return NativeDrimeDirectGrant.verify(url,key,"fixture",n,g,scope,now)
    }
    private fun source(offset:Long) = ByteArrayInputStream(ByteArray((g.size-offset).toInt()))
    private inner class Control : NativeDrimeDirectControl {
        val remote = java.util.concurrent.ConcurrentHashMap<Int,DirectRemotePart>()
        var issued=0
        var finished=0
        var finalHash=hash
        var failFinish=false
        var transientFinishList=0
        var released=emptyList<Int>()
        var reconciliations=0
        var transientAfterIssue=0
        var releaseAbsentIntents=false
        override fun reconcile(receipts:List<NativeDrimeDirectProvisional>,intents:List<Int>):DirectRemoteSnapshot {
            if(releaseAbsentIntents) released=intents.filter{it !in remote.keys}
            return reconcile(receipts)
        }
        override fun reconcile(receipts:List<NativeDrimeDirectProvisional>):DirectRemoteSnapshot {
            reconciliations++
            if (issued > 0 && transientAfterIssue > 0) { transientAfterIssue--; throw DirectReadRetry("synthetic temporary status failure") }
            return DirectRemoteSnapshot(id,hash,g.size,g.partBytes,emptyList(),remote.values.sortedBy{it.part},released=released).also { released=emptyList() }
        }
        override fun issue(parts:List<Int>):List<NativeDrimeDirectGrant> {
            issued+=parts.size
            assertTrue(journal().snapshot().filter{it.part in parts}.all{it.phase==DirectPartPhase.INTENT})
            assertEquals(parts.size,journal().snapshot().count{it.part in parts})
            return parts.map(::grant)
        }
        override fun finish():DirectFinalReceipt {
            finished++
            if(transientFinishList>0){transientFinishList--;throw DirectReadRetry("synthetic incomplete pre-completion list")}
            if(failFinish)throw IOException("lost finish response")
            return DirectFinalReceipt(id,g.size,finalHash,"123",true,true,true,true)
        }
    }
    private fun engine(c:Control, lost:Int?=null, missing:Int?=null, sent:java.util.concurrent.atomic.AtomicInteger=java.util.concurrent.atomic.AtomicInteger(), waits:MutableList<Long> = mutableListOf(), fresh:Boolean=false, beforeFinish:()->Unit={}) =
        NativeDrimeDirectEngine(journal(),hash,c,::source,{ grant,body ->
            sent.incrementAndGet()
            if(grant.part==missing)throw IOException("lost before PUT")
            body.writeTo(Buffer())
            val r=NativeDrimeDirectProvisional(grant.part,grant.length,"\"part-${grant.part}\"",body.checksum())
            c.remote[r.part]=DirectRemotePart(r.part,r.size,r.etag,null)
            if(r.part==lost)throw IOException("lost PUT reply")
            r
        },retryWait={ waits.add(it) },freshEmptySession=fresh,beforeFinish=beforeFinish)
    @Test fun pipelineHandoffRequiresAllConfirmedBytesAndNoFurtherPut() {
        val c=Control();val sent=java.util.concurrent.atomic.AtomicInteger();var handed=0
        assertEquals("123",engine(c,sent=sent,beforeFinish={
            handed++
            assertEquals(g.size,journal().confirmedBytes())
            assertEquals(2,sent.get())
            assertEquals(0,c.finished)
        }).run().remoteId)
        assertEquals(1,handed);assertEquals(1,c.finished)
    }
    @Test fun continuousOverlapsOnlyDataAndJoinsBeforeSecondFinish() {
        val secondData=java.util.concurrent.CountDownLatch(1)
        val firstFinished=java.util.concurrent.atomic.AtomicBoolean(false)
        val outcomes=mutableListOf<Pair<Int,Exception?>>()
        kotlinx.coroutines.runBlocking {
            runDrimeContinuous(1,{false},{if(it==1)2 else null},
                {item,error->outcomes.add(item to error);error==null},
                {item,handoff,_->
                    if(item==1){
                        handoff()
                        check(secondData.await(5,java.util.concurrent.TimeUnit.SECONDS))
                        firstFinished.set(true)
                    }else{
                        secondData.countDown()
                        handoff()
                        assertTrue(firstFinished.get())
                    }
                })
        }
        assertEquals(listOf(1 to null,2 to null),outcomes)
    }
    @Test fun continuousNeverStartsSecondWithoutHandoffAndPreservesFirstError() {
        val failure=IOException("fixture failure")
        val outcomes=mutableListOf<Pair<Int,Exception?>>()
        kotlinx.coroutines.runBlocking {
            runDrimeContinuous(1,{false},{fail("unexpected successor selection");null},
                {item,error->outcomes.add(item to error);error==null},
                {item,_,_->assertEquals(1,item);throw failure})
        }
        assertEquals(1,outcomes.size)
        assertEquals(1,outcomes[0].first)
        assertSame(failure,outcomes[0].second)
    }
    @Test fun continuousFailedFirstPreventsSecondFinish() {
        val secondData=java.util.concurrent.CountDownLatch(1)
        val outcomes=mutableListOf<Pair<Int,Exception?>>()
        kotlinx.coroutines.runBlocking {
            runDrimeContinuous(1,{false},{if(it==1)2 else null},
                {item,error->outcomes.add(item to error);error==null},
                {item,handoff,_->
                    if(item==1){
                        handoff()
                        check(secondData.await(5,java.util.concurrent.TimeUnit.SECONDS))
                        throw IOException("fixture lost finish")
                    }else{
                        secondData.countDown()
                        handoff()
                        fail("second finish must wait for a successful first")
                    }
                })
        }
        assertEquals(listOf(1,2),outcomes.map{it.first})
        assertTrue(outcomes[0].second is IOException)
        assertTrue(outcomes[1].second is IOException)
    }
    @Test fun freshEmptySessionSkipsOnlyInitialListAndPreservesFinalProof() {
        val c=Control()
        val sent=java.util.concurrent.atomic.AtomicInteger()
        assertEquals("123",engine(c,sent=sent,fresh=true).run().remoteId)
        assertEquals(1,c.reconciliations);assertEquals(2,sent.get())
        assertEquals(g.size,journal().confirmedBytes());assertEquals(1,c.finished)
    }
    @Test fun freshHintNeverSkipsReconciliationOfExistingIntent() {
        val c=Control();c.releaseAbsentIntents=true
        journal().begin(1)
        assertEquals("123",engine(c,fresh=true).run().remoteId)
        assertEquals(2,c.reconciliations);assertEquals(2,c.issued);assertEquals(1,c.finished)
    }
    @Test fun transientReadFailureRecoversInsideSameExecutionWithoutSecondPut() {
        val c=Control(); c.transientAfterIssue=2
        val sent=java.util.concurrent.atomic.AtomicInteger();val waits=mutableListOf<Long>()
        assertEquals("123",engine(c,lost=1,sent=sent,waits=waits).run().remoteId)
        assertEquals(listOf(1000L,2000L),waits)
        assertEquals(2,sent.get());assertEquals(g.size,journal().confirmedBytes())
        assertEquals(1,c.finished)
    }
    @Test fun transientReadRetryBudgetRetainsReceiptsAndNeverResends() {
        val c=Control();c.transientAfterIssue=3
        val sent=java.util.concurrent.atomic.AtomicInteger();val waits=mutableListOf<Long>()
        assertThrows(DirectReadRetry::class.java){engine(c,sent=sent,waits=waits).run()}
        assertEquals(listOf(1000L,2000L),waits);assertEquals(2,sent.get());assertEquals(0,c.finished)
        assertEquals("123",engine(c,sent=sent).run().remoteId)
        assertEquals(2,sent.get());assertEquals(g.size,journal().confirmedBytes())
    }
    @Test fun incompleteFinalListRecoversWithoutResendingConfirmedBytes() {
        val c=Control();c.transientFinishList=2
        val sent=java.util.concurrent.atomic.AtomicInteger();val waits=mutableListOf<Long>()
        assertEquals("123",engine(c,sent=sent,waits=waits).run().remoteId)
        assertEquals(listOf(1000L,2000L),waits)
        assertEquals(2,sent.get());assertEquals(3,c.finished)
        assertEquals(g.size,journal().confirmedBytes())
    }
    @Test fun incompleteFinalListExhaustsBudgetButResumeNeverResends() {
        val c=Control();c.transientFinishList=3
        val sent=java.util.concurrent.atomic.AtomicInteger();val waits=mutableListOf<Long>()
        assertThrows(DirectReadRetry::class.java){engine(c,sent=sent,waits=waits).run()}
        assertEquals(listOf(1000L,2000L),waits)
        assertEquals(2,sent.get());assertEquals(3,c.finished)
        assertEquals(g.size,journal().confirmedBytes())
        val lists=c.reconciliations
        assertEquals("123",engine(c,sent=sent).run().remoteId)
        assertEquals(2,sent.get());assertEquals(4,c.finished);assertEquals(lists,c.reconciliations)
    }
    @Test fun lostReceiptRecoveredWithoutResend() {
        val c=Control(); val sent=java.util.concurrent.atomic.AtomicInteger()
        assertEquals("123",engine(c,lost=1,sent=sent).run().remoteId)
        assertEquals(2,sent.get());assertEquals(g.size,journal().confirmedBytes());assertEquals(1,c.finished)
    }
    @Test fun missingPartNeverBlindlyRetriedEvenAfterReopen() {
        val c=Control();val sent=java.util.concurrent.atomic.AtomicInteger()
        assertThrows(IOException::class.java){engine(c,missing=1,sent=sent).run()}
        assertEquals(64L,journal().confirmedBytes())
        assertThrows(IOException::class.java){engine(c,sent=sent).run()}
        assertEquals(2,sent.get());assertEquals(0,c.finished)
    }
    @Test fun finalDigestMismatchCannotBeAccepted() {
        val c=Control();c.finalHash="b".repeat(64)
        assertThrows(IllegalArgumentException::class.java){engine(c).run()}
        assertEquals(1,c.finished)
    }

    @Test fun completedBytesResumeOnlyFinishAfterLostResponse() {
        val c=Control(); c.failFinish=true
        val sent=java.util.concurrent.atomic.AtomicInteger()
        assertThrows(IOException::class.java){engine(c,sent=sent).run()}
        assertEquals(g.size,journal().confirmedBytes())
        val lists=c.reconciliations
        c.failFinish=false
        assertEquals("123",engine(c,sent=sent).run().remoteId)
        assertEquals(lists,c.reconciliations);assertEquals(2,sent.get());assertEquals(2,c.finished)
    }
    @Test fun explicitlyReleasedUnissuedIntentCanResumeWithoutResendingConfirmedPart() {
        val c=Control(); val sent=java.util.concurrent.atomic.AtomicInteger()
        assertThrows(IOException::class.java){engine(c,missing=1,sent=sent).run()}
        assertEquals(64L,journal().confirmedBytes())
        c.released=listOf(1)
        assertEquals("123",engine(c,sent=sent).run().remoteId)
        assertEquals(3,sent.get());assertEquals(g.size,journal().confirmedBytes())
    }

    @Test fun crashBeforeIssueCanResumeFromExplicitAbsentIntent() {
        val c=Control();c.releaseAbsentIntents=true
        journal().begin(1)
        val sent=java.util.concurrent.atomic.AtomicInteger()
        assertEquals("123",engine(c,sent=sent).run().remoteId)
        assertEquals(2,sent.get());assertEquals(g.size,journal().confirmedBytes())
    }

    @Test fun largeBlockLostReplyAndMissingTailResumeOnlyAfterRenewalDeadline() {
        val big = NativeDrimeDirectGeometry(64L*1024*1024+64,64L*1024*1024)
        val firstAttempt = UUID.randomUUID().toString()
        val renewedAttempt = UUID.randomUUID().toString()
        var time = now
        var renewals = 0
        var issues = 0
        var finishes = 0
        val sends = java.util.concurrent.ConcurrentHashMap<Int,Int>()
        val remote = java.util.concurrent.ConcurrentHashMap<Int,DirectRemotePart>()
        fun bigJournal() = NativeDrimeDirectJournal(temp.root,id,big,hash)
        fun zeroSource(offset:Long): java.io.InputStream = object : java.io.InputStream() {
            private var left=big.size-offset
            override fun read():Int = if(left<=0) -1 else { left--; 0 }
            override fun read(b:ByteArray,off:Int,len:Int):Int {
                if(left<=0)return -1
                assertTrue(len<=256*1024)
                val n=minOf(len.toLong(),left).toInt()
                java.util.Arrays.fill(b,off,off+n,0.toByte())
                left-=n
                return n
            }
        }
        fun bigGrant(part:Int,attempt:String,stamp:String): NativeDrimeDirectGrant {
            val url="https://$host/fixture/$key?partNumber=$part&uploadId=fixture&X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature="+"a".repeat(64)+"&X-Amz-Date=$stamp&X-Amz-Expires=86400&X-Amz-SignedHeaders=host"
            return NativeDrimeDirectGrant.verify(url,key,"fixture",part,big,scope,time,attempt)
        }
        val control = object : NativeDrimeDirectControl {
            override fun reconcile(receipts:List<NativeDrimeDirectProvisional>):DirectRemoteSnapshot {
                val held=if(issues>0&&!remote.containsKey(2))listOf(2) else emptyList()
                for(r in receipts) {
                    assertEquals(remote[r.part]?.etag,r.etag)
                    assertEquals(renewedAttempt,r.attempt)
                }
                return DirectRemoteSnapshot(id,hash,big.size,big.partBytes,held,remote.values.sortedBy{it.part},
                    renewable=held.map{DirectRenewablePart(it,firstAttempt,now+300000,2)})
            }
            override fun issue(parts:List<Int>):List<NativeDrimeDirectGrant> {
                issues++;assertEquals(listOf(1,2),parts)
                return parts.map{bigGrant(it,firstAttempt,"20261211T010000Z")}
            }
            override fun renew(part:Int,expectedHash:String):NativeDrimeDirectGrant {
                renewals++;assertEquals(2,part);assertEquals(now+300000,time)
                assertEquals(directSliceHash({zeroSource(big.offset(2))},64){false},expectedHash)
                return bigGrant(part,renewedAttempt,"20261211T010500Z")
            }
            override fun finish():DirectFinalReceipt {
                finishes++
                return DirectFinalReceipt(id,big.size,hash,"123",true,true,true,true)
            }
        }
        fun runEngine() = NativeDrimeDirectEngine(bigJournal(),hash,control,::zeroSource,{grant,body ->
            sends.merge(grant.part,1){a,b->a+b}
            if(grant.part==2&&grant.attempt==firstAttempt)throw IOException("lost before PUT")
            // The sink discards chunks, rather than allocating a 64 MiB output.
            val discard=object:okio.Sink {
                override fun write(source:okio.Buffer,byteCount:Long) { source.skip(byteCount) }
                override fun flush() {}
                override fun close() {}
                override fun timeout()=okio.Timeout.NONE
            }
            discard.buffer().use { body.writeTo(it) }
            val r=NativeDrimeDirectProvisional(grant.part,grant.length,"\"large-${grant.part}\"",body.checksum(),grant.attempt)
            remote[r.part]=DirectRemotePart(r.part,r.size,r.etag,null)
            if(grant.part==1)throw IOException("lost PUT acknowledgement")
            r
        },clock={time}).run()
        assertThrows(IOException::class.java){runEngine()}
        assertEquals(big.partBytes,bigJournal().confirmedBytes())
        time=now+299999
        assertThrows(IOException::class.java){runEngine()}
        assertEquals(0,renewals)
        assertEquals(1,sends[1]);assertEquals(1,sends[2])
        time=now+300000
        assertEquals("123",runEngine().remoteId)
        assertEquals(1,issues);assertEquals(1,renewals);assertEquals(1,finishes)
        assertEquals(1,sends[1]);assertEquals(2,sends[2])
        assertEquals(big.size,bigJournal().confirmedBytes())
        assertEquals(renewedAttempt,bigJournal().snapshot().last().receipt!!.attempt)
    }

    @Test fun batchesOfFiveTenAndThirtySmallFilesKeepIndependentReceiptsAndExactBytes() {
        val seen = mutableSetOf<String>()
        for (count in listOf(5,10,30)) {
            var confirmed = 0L
            var expected = 0L
            repeat(count) { index ->
                val uploadId = UUID.randomUUID().toString()
                val size = (100L + index*13)*1024
                val geo = NativeDrimeDirectGeometry(size,5L*1024*1024)
                val data = ByteArray(size.toInt()) { (it + index).toByte() }
                val digest = MessageDigest.getInstance("SHA-256").digest(data).joinToString(""){"%02x".format(it.toInt() and 255)}
                val local = NativeDrimeDirectJournal(temp.root,uploadId,geo,digest)
                var part: DirectRemotePart? = null
                var sent = 0
                var finished = 0
                val control = object: NativeDrimeDirectControl {
                    override fun reconcile(receipts:List<NativeDrimeDirectProvisional>) =
                        DirectRemoteSnapshot(uploadId,digest,size,geo.partBytes,emptyList(),listOfNotNull(part))
                    override fun issue(parts:List<Int>):List<NativeDrimeDirectGrant> {
                        assertEquals(listOf(1),parts)
                        val url="https://$host/fixture/$key?partNumber=1&uploadId=fixture&X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature="+"a".repeat(64)+"&X-Amz-Date=20261211T010000Z&X-Amz-Expires=86400&X-Amz-SignedHeaders=host"
                        return listOf(NativeDrimeDirectGrant.verify(url,key,"fixture",1,geo,scope,now))
                    }
                    override fun finish():DirectFinalReceipt {
                        finished++
                        return DirectFinalReceipt(uploadId,size,digest,(index+1).toString(),true,true,true,true)
                    }
                }
                val result=NativeDrimeDirectEngine(local,digest,control,{offset -> ByteArrayInputStream(data,offset.toInt(),data.size-offset.toInt())},{grant,body ->
                    sent++
                    val sink=Buffer()
                    body.writeTo(sink)
                    assertEquals(size,sink.size)
                    assertEquals(digest,body.checksum())
                    val r=NativeDrimeDirectProvisional(1,grant.length,"\"part-1\"",body.checksum())
                    part=DirectRemotePart(1,r.size,r.etag,r.sha256)
                    r
                }).run()
                assertTrue(seen.add(result.id))
                assertEquals(1,sent);assertEquals(1,finished)
                confirmed+=local.confirmedBytes();expected+=size
            }
            assertEquals(expected,confirmed)
        }
        assertEquals(45,seen.size)
    }

    @Test fun smallFinalPartLostPutReplyRecoversWithoutSendingAgain() {
        val geo=NativeDrimeDirectGeometry(102400,5L*1024*1024)
        val data=ByteArray(102400){(it%251).toByte()}
        val digest=MessageDigest.getInstance("SHA-256").digest(data).joinToString(""){"%02x".format(it.toInt() and 255)}
        val local=NativeDrimeDirectJournal(temp.root,id,geo,digest)
        var remote:DirectRemotePart?=null
        var sent=0
        val control=object:NativeDrimeDirectControl {
            override fun reconcile(receipts:List<NativeDrimeDirectProvisional>) =
                DirectRemoteSnapshot(id,digest,geo.size,geo.partBytes,emptyList(),listOfNotNull(remote))
            override fun issue(parts:List<Int>):List<NativeDrimeDirectGrant> {
                assertEquals(listOf(1),parts)
                val url="https://$host/fixture/$key?partNumber=1&uploadId=fixture&X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature="+"a".repeat(64)+"&X-Amz-Date=20261211T010000Z&X-Amz-Expires=86400&X-Amz-SignedHeaders=host"
                return listOf(NativeDrimeDirectGrant.verify(url,key,"fixture",1,geo,scope,now))
            }
            override fun finish()=DirectFinalReceipt(id,geo.size,digest,"123",true,true,true,true)
        }
        val result=NativeDrimeDirectEngine(local,digest,control,{offset->ByteArrayInputStream(data,offset.toInt(),data.size-offset.toInt())},{grant,body->
            sent++
            body.writeTo(Buffer())
            remote=DirectRemotePart(1,grant.length,"\"small\"",null)
            throw IOException("lost reply")
        }).run()
        assertEquals("123",result.remoteId);assertEquals(1,sent);assertEquals(geo.size,local.confirmedBytes())
    }
    @Test fun multipleWindowsReuseAtMostTwoThreadsAndReconcileBeforeNextIssue() {
        val geo=NativeDrimeDirectGeometry(20L*1024*1024+64,5L*1024*1024)
        val local=NativeDrimeDirectJournal(temp.root,id,geo,hash)
        val remote=java.util.concurrent.ConcurrentHashMap<Int,DirectRemotePart>()
        val threads=java.util.concurrent.ConcurrentHashMap.newKeySet<Thread>()
        val active=java.util.concurrent.atomic.AtomicInteger()
        val windows=mutableListOf<List<Int>>()
        var reconciled=0
        var finished=0
        val control=object:NativeDrimeDirectControl {
            override fun reconcile(receipts:List<NativeDrimeDirectProvisional>):DirectRemoteSnapshot {
                assertEquals(0,active.get())
                reconciled++
                return DirectRemoteSnapshot(id,hash,geo.size,geo.partBytes,emptyList(),remote.values.sortedBy{it.part})
            }
            override fun issue(parts:List<Int>):List<NativeDrimeDirectGrant> {
                assertEquals(0,active.get())
                assertEquals(windows.size,reconciled)
                windows.add(parts)
                return parts.map { part ->
                    val url="https://$host/fixture/$key?partNumber=$part&uploadId=fixture&X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature="+"a".repeat(64)+"&X-Amz-Date=20261211T010000Z&X-Amz-Expires=86400&X-Amz-SignedHeaders=host"
                    NativeDrimeDirectGrant.verify(url,key,"fixture",part,geo,scope,now)
                }
            }
            override fun finish():DirectFinalReceipt {
                assertEquals(0,active.get())
                assertEquals(3,reconciled)
                assertEquals(geo.size,local.confirmedBytes())
                finished++
                return DirectFinalReceipt(id,geo.size,hash,"123",true,true,true,true)
            }
        }
        val result=NativeDrimeDirectEngine(local,hash,control,{offset ->
            ByteArrayInputStream(ByteArray(minOf(geo.partBytes,geo.size-offset).toInt()))
        },{grant,body ->
            threads.add(Thread.currentThread())
            assertTrue(active.incrementAndGet()<=2)
            try {
                body.writeTo(Buffer())
                val receipt=NativeDrimeDirectProvisional(grant.part,grant.length,"\"multi-${grant.part}\"",body.checksum())
                remote[grant.part]=DirectRemotePart(grant.part,grant.length,receipt.etag,receipt.sha256)
                receipt
            } finally { active.decrementAndGet() }
        },freshEmptySession=true,beforeFinish={
            assertEquals(0,active.get())
            assertEquals(geo.size,local.confirmedBytes())
        }).run()
        assertEquals("123",result.remoteId)
        assertEquals(listOf(listOf(1,2),listOf(3,4),listOf(5)),windows)
        assertEquals(2,threads.size)
        assertEquals(1,finished)
        threads.forEach { it.join(1000); assertFalse(it.isAlive) }
    }

    @Test fun interruptedSecondWindowKeepsConfirmedPartsAndWaitsForWorkers() {
        val geo=NativeDrimeDirectGeometry(15L*1024*1024+64,5L*1024*1024)
        fun local()=NativeDrimeDirectJournal(temp.root,id,geo,hash)
        val remote=java.util.concurrent.ConcurrentHashMap<Int,DirectRemotePart>()
        val sends=java.util.concurrent.ConcurrentHashMap<Int,Int>()
        val secondStarted=java.util.concurrent.CountDownLatch(2)
        val secondInterrupted=java.util.concurrent.CountDownLatch(2)
        val allowExit=java.util.concurrent.CountDownLatch(1)
        val active=java.util.concurrent.atomic.AtomicInteger()
        val finished=java.util.concurrent.atomic.AtomicInteger()
        val failed=java.util.concurrent.atomic.AtomicReference<Throwable>()
        val windows=mutableListOf<List<Int>>()
        fun grantFor(part:Int):NativeDrimeDirectGrant {
            val url="https://$host/fixture/$key?partNumber=$part&uploadId=fixture&X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature="+"a".repeat(64)+"&X-Amz-Date=20261211T010000Z&X-Amz-Expires=86400&X-Amz-SignedHeaders=host"
            return NativeDrimeDirectGrant.verify(url,key,"fixture",part,geo,scope,now)
        }
        val control=object:NativeDrimeDirectControl {
            override fun reconcile(receipts:List<NativeDrimeDirectProvisional>):DirectRemoteSnapshot {
                assertEquals(0,active.get())
                val held=windows.flatten().filter{it !in remote.keys}
                return DirectRemoteSnapshot(id,hash,geo.size,geo.partBytes,held,remote.values.sortedBy{it.part})
            }
            override fun issue(parts:List<Int>):List<NativeDrimeDirectGrant> {
                assertEquals(0,active.get())
                windows.add(parts)
                return parts.map(::grantFor)
            }
            override fun finish():DirectFinalReceipt {
                assertEquals(0,active.get())
                assertEquals(geo.size,local().confirmedBytes())
                finished.incrementAndGet()
                return DirectFinalReceipt(id,geo.size,hash,"123",true,true,true,true)
            }
        }
        fun engine(fresh:Boolean)=NativeDrimeDirectEngine(local(),hash,control,{offset ->
            ByteArrayInputStream(ByteArray(minOf(geo.partBytes,geo.size-offset).toInt()))
        },{grant,body ->
            sends.merge(grant.part,1){x,y->x+y}
            active.incrementAndGet()
            try {
                if(grant.part>=3) {
                    secondStarted.countDown()
                    try {
                        check(allowExit.await(15,java.util.concurrent.TimeUnit.SECONDS))
                        throw IOException("fixture released before interruption")
                    } catch (_:InterruptedException) {
                        secondInterrupted.countDown()
                        check(allowExit.await(15,java.util.concurrent.TimeUnit.SECONDS))
                        throw IOException("fixture interrupted PUT")
                    }
                }
                body.writeTo(Buffer())
                val receipt=NativeDrimeDirectProvisional(grant.part,grant.length,"\"part-${grant.part}\"",body.checksum())
                remote[grant.part]=DirectRemotePart(grant.part,grant.length,receipt.etag,receipt.sha256)
                receipt
            } finally { active.decrementAndGet() }
        },freshEmptySession=fresh)
        val owner=Thread {
            try { engine(true).run() }
            catch (e:Throwable) { failed.set(e) }
        }.apply { isDaemon=true }
        owner.start()
        try {
            assertTrue(secondStarted.await(15,java.util.concurrent.TimeUnit.SECONDS))
            assertEquals(2*geo.partBytes,local().confirmedBytes())
            owner.interrupt()
            assertTrue(secondInterrupted.await(10,java.util.concurrent.TimeUnit.SECONDS))
            // A second interrupt must not release ownership while PUTs are alive.
            owner.interrupt()
            assertThrows(IOException::class.java){local().exclusive { fail("ownership released while PUTs are active") }}
            assertEquals(2,active.get())
        } finally {
            allowExit.countDown()
            owner.join(15000)
        }
        assertFalse(owner.isAlive)
        assertTrue(failed.get() is InterruptedException)
        assertEquals(0,active.get())
        assertEquals(0,finished.get())
        assertEquals(2*geo.partBytes,local().confirmedBytes())
        assertEquals(listOf(3,4),local().snapshot().filter{it.phase==DirectPartPhase.INTENT}.map{it.part})
        // Ambiguous PUTs remain held: restarting alone must not send them again.
        assertThrows(IOException::class.java){engine(false).run()}
        assertEquals(mapOf(1 to 1,2 to 1,3 to 1,4 to 1),sends.toMap())
        assertEquals(0,finished.get())
        // Fixture supplies independent remote evidence of both late arrivals.
        for(part in 3..4) remote[part]=DirectRemotePart(part,geo.length(part),"\"late-$part\"",null)
        assertEquals("123",engine(false).run().remoteId)
        assertEquals(geo.size,local().confirmedBytes())
        assertEquals(mapOf(1 to 1,2 to 1,3 to 1,4 to 1),sends.toMap())
        assertEquals(listOf(listOf(1,2),listOf(3,4)),windows)
        assertEquals(1,finished.get())
    }

    @Test fun continuous400FilesKeepOrderedOutcomesAndAtMostTwoLanes() {
        val data=java.util.concurrent.atomic.AtomicInteger()
        val finalizing=java.util.concurrent.atomic.AtomicInteger()
        val active=java.util.concurrent.atomic.AtomicInteger()
        val outcomes=mutableListOf<Int>()
        kotlinx.coroutines.runBlocking {
            runDrimeContinuous(1,{false},{if(it<400)it+1 else null},
                {item,error->assertNull(error);outcomes.add(item);true},
                {_,handoff,_->
                    assertTrue(active.incrementAndGet()<=2)
                    try {
                        assertEquals(1,data.incrementAndGet())
                        data.decrementAndGet()
                        handoff()
                        assertEquals(1,finalizing.incrementAndGet())
                        finalizing.decrementAndGet()
                    } finally {active.decrementAndGet()}
                })
        }
        assertEquals((1..400).toList(),outcomes)
        assertEquals(0,active.get())
    }

    @Test fun continuousOverlapsThirdWithSecondFinishAndStopsOnPriorFailure() {
        val secondData=java.util.concurrent.CountDownLatch(1)
        val thirdData=java.util.concurrent.CountDownLatch(1)
        val outcomes=mutableListOf<Pair<Int,Exception?>>()
        kotlinx.coroutines.runBlocking {
            runDrimeContinuous(1,{false},{it+1},
                {item,error->outcomes.add(item to error);error==null},
                {item,handoff,_->
                    when(item) {
                        1->{handoff();check(secondData.await(5,java.util.concurrent.TimeUnit.SECONDS))}
                        2->{secondData.countDown();handoff();check(thirdData.await(5,java.util.concurrent.TimeUnit.SECONDS));throw IOException("fixture second finish")}
                        3->{thirdData.countDown();handoff();fail("third finish must not follow failed second")}
                        else->fail("unexpected fourth")
                    }
                })
        }
        assertEquals(listOf(1,2,3),outcomes.map{it.first})
        assertNull(outcomes[0].second)
        assertTrue(outcomes[1].second is IOException)
        assertTrue(outcomes[2].second is IOException)
    }

    @Test fun continuousGoogleFallbackDoesNotReleaseNextDataLane() {
        val outcomes=mutableListOf<Int>()
        kotlinx.coroutines.runBlocking {
            runDrimeContinuous(1,{false},{it+1},
                {item,error->assertNull(error);outcomes.add(item);true},
                {item,_,beforeGoogle->
                    assertEquals(1,item)
                    beforeGoogle()
                })
        }
        assertEquals(listOf(1),outcomes)
    }

    @Test fun continuousReadsNewItemsAtHandoffAndStopsOnLogin() {
        val pending=java.util.concurrent.ConcurrentLinkedQueue<Int>()
        val secondData=java.util.concurrent.CountDownLatch(1)
        val outcomes=mutableListOf<Pair<Int,Exception?>>()
        val login=UploadLoginRequired()
        kotlinx.coroutines.runBlocking {
            runDrimeContinuous(1,{false},{pending.poll()},
                {item,error->outcomes.add(item to error);error==null},
                {item,handoff,_->
                    when(item) {
                        1->{pending.add(2);handoff();check(secondData.await(5,java.util.concurrent.TimeUnit.SECONDS));throw login}
                        2->{pending.add(3);secondData.countDown();handoff();fail("finish after login loss")}
                        else->fail("unexpected next")
                    }
                })
        }
        assertEquals(listOf(1,2),outcomes.map{it.first})
        assertSame(login,outcomes[0].second)
        assertSame(login,outcomes[1].second)
        assertEquals(3,pending.peek())
    }

    @Test fun continuousStopJoinsActiveLanesWithoutStartingAnother() {
        val stopped=java.util.concurrent.atomic.AtomicBoolean(false)
        val secondData=java.util.concurrent.CountDownLatch(1)
        val outcomes=mutableListOf<Pair<Int,Exception?>>()
        val active=java.util.concurrent.atomic.AtomicInteger()
        kotlinx.coroutines.runBlocking {
            runDrimeContinuous(1,stopped::get,{it+1},
                {item,error->outcomes.add(item to error);error==null},
                {item,handoff,_->
                    active.incrementAndGet()
                    try {
                        when(item) {
                            1->{handoff();check(secondData.await(5,java.util.concurrent.TimeUnit.SECONDS))}
                            2->{stopped.set(true);secondData.countDown();handoff();fail("finish after stop")}
                            else->fail("unexpected next")
                        }
                    } finally {active.decrementAndGet()}
                })
        }
        assertEquals(listOf(1,2),outcomes.map{it.first})
        assertNull(outcomes[0].second)
        assertTrue(outcomes[1].second is kotlinx.coroutines.CancellationException)
        assertEquals(0,active.get())
    }

    @Test fun continuous400FilesAcrossBoundedGroupsKeepsEveryOutcome() {
        val pending=java.util.ArrayDeque((1..400).toList())
        val outcomes=mutableListOf<Int>()
        val groupSizes=mutableListOf<Int>()
        kotlinx.coroutines.runBlocking {
            while(pending.isNotEmpty()) {
                var selected=1
                runDrimeContinuous(pending.removeFirst(),{false},
                    {if(selected>=32 || pending.isEmpty()) null else pending.removeFirst().also{selected++}},
                    {item,error->assertNull(error);outcomes.add(item);true},
                    {_,handoff,_->handoff()})
                groupSizes.add(selected)
            }
        }
        assertEquals((1..400).toList(),outcomes)
        assertEquals(List(12){32}+16,groupSizes)
    }

}
