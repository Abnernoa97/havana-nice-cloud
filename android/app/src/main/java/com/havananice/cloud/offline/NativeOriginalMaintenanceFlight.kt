package com.havananice.cloud

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive

/** NAT-SQL-02A: share only a concurrent, identical maintenance pass.
 * No completed result, catalog data, negative evidence, cookie or TTL cache
 * is retained. A failed/cancelled owner never authorizes a joined caller.
 * An independent later invocation always obtains fresh server evidence.
 */
internal class NativeOriginalMaintenanceFlight<K> {
    enum class Outcome { OWNER, JOINED, RETRY }
    private val active = mutableMapOf<K, CompletableDeferred<Boolean>>()

    suspend fun run(key: K, work: suspend () -> Unit): Outcome {
        currentCoroutineContext().ensureActive()
        val (ticket, owner) = synchronized(active) {
            val previous = active[key]
            if (previous != null) previous to false
            else CompletableDeferred<Boolean>().also { active[key] = it } to true
        }
        if (!owner) return if (ticket.await()) Outcome.JOINED else Outcome.RETRY

        var complete = false
        try {
            work()
            currentCoroutineContext().ensureActive()
            complete = true
            return Outcome.OWNER
        } finally {
            synchronized(active) {
                if (active[key] === ticket) active.remove(key)
            }
            ticket.complete(complete)
        }
    }
}
