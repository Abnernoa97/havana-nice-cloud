package com.havananice.cloud

import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit

/**
 * The WorkManager job owns persistence and identity. Waiting here suspends the
 * coroutine without spending a retry or consuming an upload thread. Acquire the
 * video permit first so a queue of large videos leaves room for a photograph.
 */
internal class NativeDrimeThumbnailQueue {
    private val total = Semaphore(2)
    private val video = Semaphore(1)

    suspend fun <T> run(isVideo: Boolean, task: suspend () -> T): T =
        if (isVideo) video.withPermit { total.withPermit { task() } }
        else total.withPermit { task() }
}
