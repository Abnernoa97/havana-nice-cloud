package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test
import org.junit.Rule
import org.junit.rules.TemporaryFolder
import okio.Buffer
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
        override fun reconcile(receipts:List<NativeDrimeDirectProvisional>) =
            DirectRemoteSnapshot(id,hash,g.size,g.partBytes,emptyList(),remote.values.sortedBy{it.part})
        override fun issue(parts:List<Int>):List<NativeDrimeDirectGrant> {
            issued+=parts.size
            assertTrue(journal().snapshot().filter{it.part in parts}.all{it.phase==DirectPartPhase.INTENT})
            assertEquals(parts.size,journal().snapshot().count{it.part in parts})
            return parts.map(::grant)
        }
        override fun finish():DirectFinalReceipt {
            finished++
            return DirectFinalReceipt(id,g.size,finalHash,"123",true,true,true,true)
        }
    }
    private fun engine(c:Control, lost:Int?=null, missing:Int?=null, sent:java.util.concurrent.atomic.AtomicInteger=java.util.concurrent.atomic.AtomicInteger()) =
        NativeDrimeDirectEngine(journal(),hash,c,::source,{ grant,body ->
            sent.incrementAndGet()
            if(grant.part==missing)throw IOException("lost before PUT")
            body.writeTo(Buffer())
            val r=NativeDrimeDirectProvisional(grant.part,grant.length,"\"part-${grant.part}\"",body.checksum())
            c.remote[r.part]=DirectRemotePart(r.part,r.size,r.etag,null)
            if(r.part==lost)throw IOException("lost PUT reply")
            r
        })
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
}
