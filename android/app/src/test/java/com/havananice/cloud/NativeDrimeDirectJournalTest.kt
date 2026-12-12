package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test
import org.junit.Rule
import org.junit.rules.TemporaryFolder
import java.util.UUID

class NativeDrimeDirectJournalTest {
    @get:Rule val temp = TemporaryFolder()
    private val id = UUID.randomUUID().toString()
    private val hash = "a".repeat(64)
    private val g = NativeDrimeDirectGeometry(5L*1024*1024+64,5L*1024*1024)
    private fun journal() = NativeDrimeDirectJournal(temp.root,id,g,hash)
    private fun receipt(n: Int) = NativeDrimeDirectProvisional(n,g.length(n),"\"part-$n\"","b".repeat(64))
    @Test fun persistsUncertainAndOutOfOrderConfirmedAcrossReopen() {
        val j=journal()
        j.begin(1); j.begin(2); j.provisional(receipt(2))
        assertEquals(0L,j.confirmedBytes())
        j.confirm(receipt(2))
        val restored=journal()
        assertEquals(64L,restored.confirmedBytes())
        assertEquals(listOf(DirectPartPhase.INTENT,DirectPartPhase.CONFIRMED),restored.snapshot().map{it.phase})
        assertTrue(restored.unstarted().isEmpty())
        assertThrows(IllegalArgumentException::class.java){restored.begin(1)}
    }
    @Test fun provisionalNeverCountsAsConfirmedAndMismatchIsRejected() {
        val j=journal();j.begin(1);j.provisional(receipt(1))
        assertEquals(0L,journal().confirmedBytes())
        assertThrows(IllegalArgumentException::class.java){j.confirm(receipt(1).copy(etag="\"wrong\""))}
        assertEquals(0L,j.confirmedBytes())
        j.confirm(receipt(1))
        assertEquals(g.length(1),journal().confirmedBytes())
    }
    @Test fun corruptedOrDifferentSourceJournalFailsClosed() {
        val j=journal();j.begin(1)
        assertThrows(IllegalArgumentException::class.java){NativeDrimeDirectJournal(temp.root,id,g,"c".repeat(64))}
        assertThrows(IllegalArgumentException::class.java){NativeDrimeDirectJournal(temp.root,id,NativeDrimeDirectGeometry(g.size,16L*1024*1024),hash)}
        temp.root.listFiles()!!.single().writeBytes(byteArrayOf(1,2,3))
        assertThrows(java.io.IOException::class.java){journal()}
    }
    @Test fun failedDurableWriteDoesNotChangeMemoryState() {
        val blocked=temp.newFile("blocked")
        val j=NativeDrimeDirectJournal(blocked,id,g,hash)
        assertThrows(java.io.IOException::class.java){j.begin(1)}
        assertEquals(listOf(1,2),j.unstarted())
    }

    @Test fun exclusiveOwnerRejectsConcurrentInstanceAndReloadsLatestJournal() {
        val first=journal();val second=journal()
        first.exclusive {
            first.begin(1)
            assertThrows(java.io.IOException::class.java){second.exclusive { second.begin(2) }}
        }
        second.exclusive {
            assertEquals(listOf(2),second.unstarted());second.begin(2)
        }
        first.exclusive { assertTrue(first.unstarted().isEmpty()) }
    }
    @Test fun releaseOnlyIntentNeverProvisionalOrConfirmed() {
        val j=journal();j.begin(1);j.begin(2);j.provisional(receipt(2))
        assertThrows(IllegalArgumentException::class.java){j.releaseUnissued(setOf(1,2))}
        assertTrue(j.unstarted().isEmpty())
        j.releaseUnissued(setOf(1));j.confirm(receipt(2))
        assertEquals(listOf(1),journal().unstarted());assertEquals(64L,journal().confirmedBytes())
        assertThrows(IllegalArgumentException::class.java){j.releaseUnissued(setOf(2))}
    }

    @Test fun twoPartWindowPersistsIntentsAndConfirmationsAtomically() {
        val j=journal()
        assertThrows(IllegalArgumentException::class.java){j.beginWindow(listOf(1,1))}
        assertThrows(IllegalArgumentException::class.java){j.beginWindow(listOf(1,3))}
        assertEquals(listOf(1,2),j.unstarted())
        j.beginWindow(listOf(1,2))
        assertEquals(listOf(DirectPartPhase.INTENT,DirectPartPhase.INTENT),journal().snapshot().map{it.phase})
        j.provisional(receipt(1));j.provisional(receipt(2))
        assertThrows(IllegalArgumentException::class.java){j.confirmWindow(listOf(receipt(1),receipt(2).copy(etag="\"wrong\"")))}
        assertEquals(0L,journal().confirmedBytes())
        assertEquals(listOf(DirectPartPhase.PROVISIONAL,DirectPartPhase.PROVISIONAL),journal().snapshot().map{it.phase})
        j.confirmWindow(listOf(receipt(1),receipt(2)))
        assertEquals(g.size,journal().confirmedBytes())
    }

    @Test fun failedWindowWritePreservesAllInMemoryIntents() {
        val blocked=temp.newFile("blocked-window")
        val j=NativeDrimeDirectJournal(blocked,id,g,hash)
        assertThrows(java.io.IOException::class.java){j.beginWindow(listOf(1,2))}
        assertEquals(listOf(1,2),j.unstarted())
    }

    @Test fun tenGbLedgerCountsExactConfirmedBytesWithoutAnyMediaTransfer() {
        val large=NativeDrimeDirectGeometry(10_000_000_000L,64L*1024*1024)
        assertEquals(150,large.count)
        fun open()=NativeDrimeDirectJournal(temp.root,id,large,hash)
        val j=open()
        var expected=0L
        for (parts in (1..large.count).toList().chunked(2)) {
            j.beginWindow(parts)
            val receipts=parts.map { n -> NativeDrimeDirectProvisional(n,large.length(n),"\"part-$n\"","b".repeat(64)) }
            for (receipt in receipts) j.provisional(receipt)
            assertEquals(expected,j.confirmedBytes())
            assertEquals(expected,open().confirmedBytes())
            j.confirmWindow(receipts)
            expected+=receipts.sumOf { it.size }
            assertEquals(expected,j.confirmedBytes())
            assertEquals(expected,open().confirmedBytes())
        }
        assertEquals(large.size,j.confirmedBytes())
        assertEquals(large.size,j.snapshot().filter{it.phase==DirectPartPhase.CONFIRMED}.sumOf{large.length(it.part)})
    }

    @Test fun boundedSelectionMatchesFullListAcrossSparseLargeJournal() {
        val large=NativeDrimeDirectGeometry(10_000_000_000L,64L*1024*1024)
        fun open()=NativeDrimeDirectJournal(temp.root,id,large,hash)
        val j=open()
        assertEquals(listOf(1,2),j.nextUnstartedWindow())
        j.beginWindow(listOf(1,3))
        assertEquals(listOf(2,4),j.nextUnstartedWindow())
        j.releaseUnissued(setOf(1))
        assertEquals(listOf(1,2),open().nextUnstartedWindow())
        for (part in 1..large.count) {
            if (part in j.unstarted()) j.begin(part)
            assertEquals(j.unstarted().take(2),j.nextUnstartedWindow())
        }
        assertTrue(open().nextUnstartedWindow().isEmpty())
    }

    @Test fun attemptPersistsAcrossReopenWithoutStoringBearer() {
        val j=journal();j.begin(1)
        val attempt=UUID.randomUUID().toString()
        val r=receipt(1).copy(attempt=attempt)
        j.provisional(r)
        assertEquals(r,journal().snapshot().single().receipt)
        j.confirm(r)
        assertEquals(attempt,journal().snapshot().single().receipt!!.attempt)
        assertFalse(temp.root.listFiles()!!.single().readBytes().toString(Charsets.ISO_8859_1).contains("X-Amz"))
    }
}
