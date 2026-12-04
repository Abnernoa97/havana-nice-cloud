package com.havananice.cloud

import org.junit.Assert.assertEquals
import org.junit.Test

class NativeGoogleQuotaBatchTest {
    @Test fun eightFilesToSameAccountProduceOneRefresh() {
        val batch = NativeGoogleQuotaBatch()
        repeat(7) {
            batch.record("google-a", 1024L, it.toLong())
            assertEquals(emptyList<String>(), batch.takeDue(it.toLong()))
        }
        batch.record("google-a", 1024L, 7L)
        assertEquals(listOf("google-a"), batch.takeDue(7L))
        assertEquals(emptyList<String>(), batch.takeDue(8L, true))
    }

    @Test fun deduplicatesAccountsAndFlushesPartialBatch() {
        val batch = NativeGoogleQuotaBatch()
        batch.record("a", 10L, 0L)
        batch.record("b", 20L, 1L)
        batch.record("a", 30L, 2L)
        batch.record(null, 10L, 3L)
        batch.record("", 10L, 3L)
        assertEquals(emptyList<String>(), batch.takeDue(3L))
        assertEquals(listOf("a", "b"), batch.takeDue(3L, true))
    }

    @Test fun largeFilesAndAgeTriggerRefreshWithoutOverflow() {
        val batch = NativeGoogleQuotaBatch()
        batch.record("a", Long.MAX_VALUE, 1L)
        assertEquals(listOf("a"), batch.takeDue(1L))
        batch.record("b", -1L, 100L)
        assertEquals(emptyList<String>(), batch.takeDue(30_099L))
        assertEquals(listOf("b"), batch.takeDue(30_100L))
        batch.record("c", 32L * 1024 * 1024, 40_000L)
        assertEquals(emptyList<String>(), batch.takeDue(40_000L))
        batch.record("c", 32L * 1024 * 1024, 40_001L)
        assertEquals(listOf("c"), batch.takeDue(40_001L))
    }
}
