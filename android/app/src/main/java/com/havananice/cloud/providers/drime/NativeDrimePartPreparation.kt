package com.havananice.cloud

import java.io.Closeable
import java.util.concurrent.ExecutionException
import java.util.concurrent.Executors
import java.util.concurrent.Future

/** One local lookahead only. The upload owner alone sends and acknowledges bytes. */
internal class NativeDrimePartPreparation<T>(private val prepare: (Int) -> T) : Closeable {
    private val executor = Executors.newSingleThreadExecutor()
    private var pending: Pair<Int, Future<T>>? = null

    fun prefetch(number: Int) {
        check(pending == null)
        pending = number to executor.submit<T> { prepare(number) }
    }

    fun take(number: Int): T {
        val current = pending ?: return prepare(number)
        check(current.first == number)
        return try {
            current.second.get()
        } catch (error: ExecutionException) {
            throw (error.cause ?: error)
        } catch (error: InterruptedException) {
            current.second.cancel(true)
            Thread.currentThread().interrupt()
            throw error
        } finally {
            pending = null
        }
    }

    override fun close() {
        pending?.second?.cancel(true)
        pending = null
        executor.shutdownNow()
    }
}
