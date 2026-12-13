package com.havananice.cloud

import kotlinx.coroutines.*
import org.junit.Assert.*
import org.junit.Test
import java.io.IOException

class NativeOriginalMaintenanceFlightTest {
    private data class Request(val binding: String, val network: String, val rows: Set<String>)
    private val key = Request("session", "network", (1..400).map { "receipt-$it" }.toSet())
    private val owner = NativeOriginalMaintenanceFlight.Outcome.OWNER
    private val joined = NativeOriginalMaintenanceFlight.Outcome.JOINED
    private val retry = NativeOriginalMaintenanceFlight.Outcome.RETRY

    @Test fun identicalOverlapSharesOnlyActiveWork() = runBlocking {
        withTimeout(5000L) {
            val flight = NativeOriginalMaintenanceFlight<Request>()
            val gate = CompletableDeferred<Unit>()
            var passes = 0
            val first = async(start = CoroutineStart.UNDISPATCHED) {
                flight.run(key) { passes++; gate.await() }
            }
            val second = async(start = CoroutineStart.UNDISPATCHED) {
                flight.run(key.copy(rows = key.rows.reversed().toSet())) { fail("duplicate read") }
            }
            assertFalse(second.isCompleted)
            gate.complete(Unit)
            assertEquals(owner, first.await())
            assertEquals(joined, second.await())
            assertEquals(1, passes)
            assertEquals(owner, flight.run(key) { passes++ })
            assertEquals(2, passes)
        }
    }

    @Test fun changedSessionNetworkOrReceiptNeverJoins() = runBlocking {
        withTimeout(5000L) {
            val flight = NativeOriginalMaintenanceFlight<Request>()
            val gate = CompletableDeferred<Unit>()
            val first = async(start = CoroutineStart.UNDISPATCHED) {
                flight.run(key) { gate.await() }
            }
            assertEquals(owner, flight.run(key.copy(binding = "new")) {})
            assertEquals(owner, flight.run(key.copy(network = "new")) {})
            assertEquals(owner, flight.run(key.copy(rows = key.rows + "replacement")) {})
            gate.complete(Unit)
            assertEquals(owner, first.await())
        }
    }

    @Test fun ownerFailureRequiresFreshRetry() = runBlocking {
        withTimeout(5000L) {
            val flight = NativeOriginalMaintenanceFlight<Request>()
            val gate = CompletableDeferred<Unit>()
            val first = async(start = CoroutineStart.UNDISPATCHED) {
                runCatching { flight.run(key) { gate.await(); throw IOException("network") } }
            }
            val second = async(start = CoroutineStart.UNDISPATCHED) {
                flight.run(key) { fail("duplicate read") }
            }
            gate.complete(Unit)
            assertTrue(first.await().exceptionOrNull() is IOException)
            assertEquals(retry, second.await())
            assertEquals(owner, flight.run(key) {})
        }
    }

    @Test fun ownerCancellationRequiresFreshRetry() = runBlocking {
        withTimeout(5000L) {
            val flight = NativeOriginalMaintenanceFlight<Request>()
            val first = launch(start = CoroutineStart.UNDISPATCHED) {
                flight.run(key) { awaitCancellation() }
            }
            val second = async(start = CoroutineStart.UNDISPATCHED) {
                flight.run(key) { fail("duplicate read") }
            }
            first.cancelAndJoin()
            assertEquals(retry, second.await())
            assertEquals(owner, flight.run(key) {})
        }
    }

    @Test fun followerCancellationDoesNotCancelOwner() = runBlocking {
        withTimeout(5000L) {
            val flight = NativeOriginalMaintenanceFlight<Request>()
            val gate = CompletableDeferred<Unit>()
            val first = async(start = CoroutineStart.UNDISPATCHED) {
                flight.run(key) { gate.await() }
            }
            val second = async(start = CoroutineStart.UNDISPATCHED) {
                flight.run(key) { fail("duplicate read") }
            }
            second.cancelAndJoin()
            assertFalse(first.isCompleted)
            gate.complete(Unit)
            assertEquals(owner, first.await())
            assertEquals(owner, flight.run(key) {})
        }
    }
}
