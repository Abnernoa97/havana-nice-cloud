package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test
import java.io.IOException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

class NativeDrimePartPreparationTest {
    @Test fun oneLookaheadRetainsExactOrder() {
        val started = CountDownLatch(1)
        val release = CountDownLatch(1)
        NativeDrimePartPreparation { n: Int ->
            if (n == 2) {
                started.countDown()
                check(release.await(5, TimeUnit.SECONDS))
            }
            n
        }.use { p ->
            assertEquals(1, p.take(1))
            p.prefetch(2)
            assertTrue(started.await(5, TimeUnit.SECONDS))
            try {
                p.prefetch(3)
                fail("Only one prefetch is allowed")
            } catch (_: IllegalStateException) {}
            release.countDown()
            assertEquals(2, p.take(2))
            p.prefetch(3)
            assertEquals(3, p.take(3))
        }
    }

    @Test fun sourceErrorIsNotHiddenOrReplaced() {
        val original = IOException("source")
        NativeDrimePartPreparation<Int> { throw original }.use { p ->
            p.prefetch(2)
            try {
                p.take(2)
                fail("Expected original source exception")
            } catch (error: IOException) {
                assertSame(original, error)
            }
        }
    }

    @Test fun closeCancelsOnlyPendingLocalWork() {
        val started = CountDownLatch(1)
        val interrupted = CountDownLatch(1)
        val p = NativeDrimePartPreparation { _: Int ->
            started.countDown()
            try {
                CountDownLatch(1).await()
            } catch (error: InterruptedException) {
                interrupted.countDown()
                throw error
            }
        }
        try {
            p.prefetch(2)
            assertTrue(started.await(5, TimeUnit.SECONDS))
        } finally {
            p.close()
        }
        assertTrue(interrupted.await(5, TimeUnit.SECONDS))
    }
}
