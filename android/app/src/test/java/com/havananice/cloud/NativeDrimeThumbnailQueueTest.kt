package com.havananice.cloud

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Assert.*
import org.junit.Test

class NativeDrimeThumbnailQueueTest {
    @Test fun simultaneousJobsWaitWithoutRetryAndLeaveRoomForAPhoto() = runBlocking {
        withTimeout(10_000L) {
            val queue = NativeDrimeThumbnailQueue()
            val gate = CompletableDeferred<Unit>()
            var running = 0
            var videos = 0
            val started = mutableListOf<Int>()
            val work = (0 until 400).map { id ->
                async(start = CoroutineStart.UNDISPATCHED) {
                    val video = id % 3 != 2
                    queue.run(video) {
                        started.add(id)
                        if (video) videos++
                        running++
                        assertTrue(running <= 2 && videos <= 1)
                        gate.await()
                        if (video) videos--
                        running--
                        id
                    }
                }
            }
            assertEquals(listOf(0, 2), started)
            gate.complete(Unit)
            assertEquals((0 until 400).toList(), work.awaitAll())
            assertEquals(400, started.distinct().size)
            assertEquals(0, running)
        }
    }

    @Test fun canceledWaitersAndFailuresReleasePermits() = runBlocking {
        withTimeout(10_000L) {
            val queue = NativeDrimeThumbnailQueue()
            val gate = CompletableDeferred<Unit>()
            val owner = async(start = CoroutineStart.UNDISPATCHED) { queue.run(true) { gate.await() } }
            val waiter = async(start = CoroutineStart.UNDISPATCHED) { queue.run(true) { fail("Canceled waiter ran") } }
            waiter.cancelAndJoin()
            owner.cancelAndJoin()
            val failure = runCatching { queue.run(true) { error("Local decode failed") } }
            assertTrue(failure.isFailure)
            assertEquals(1, queue.run(true) { 1 })
        }
    }
}
