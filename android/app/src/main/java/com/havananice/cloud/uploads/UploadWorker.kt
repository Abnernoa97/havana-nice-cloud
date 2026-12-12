package com.havananice.cloud

import android.content.Context
import android.webkit.CookieManager
import android.os.SystemClock
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import androidx.work.ListenableWorker.Result
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.withContext
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.CompletableDeferred
import java.util.concurrent.CountDownLatch
import java.util.concurrent.atomic.AtomicReference
import okhttp3.OkHttpClient
import java.util.concurrent.TimeUnit
import java.io.InterruptedIOException

class UploadWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    private val notifications = UploadWorkerNotifications(appContext)

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        // A pending scheduler entry is not evidence of an active transfer.
        // Keep the exact same exclusive lease as an old UIDT job; only the
        // lease winner may retire that obsolete scheduler entry.
        NativeUploadExecutionLock.run(applicationContext) {
            try {
                NativeUploadJobService.retirePending(applicationContext)
                UploadNotificationGuard.createChannel(applicationContext)
                setForeground(notifications.createForegroundInfo())
                UploadNotificationGuard.clearWaiting(applicationContext)
                NativeUploadRunner(applicationContext, notifications) { isStopped }.run()
            } catch (e: CancellationException) { throw e }
            catch (_: Exception) {
                UploadNotificationGuard.repostWaiting(applicationContext, "Android: transferencia en espera; se reanudará automáticamente.")
                Result.retry()
            }
        } ?: Result.retry()
    }
}

// Exactly the same durable queue, Google and Drime owners, irrespective
// of whether the OS grants a UIDT job or a WorkManager foreground worker.
internal class NativeUploadRunner(
    private val applicationContext: Context,
    private val notifications: UploadWorkerNotifications,
    private val stopped: () -> Boolean,
) {
    private val isStopped: Boolean get() = stopped() || Thread.currentThread().isInterrupted
    private val client = OkHttpClient.Builder()
        .connectTimeout(30, TimeUnit.SECONDS)
        .readTimeout(5, TimeUnit.MINUTES)
        .writeTimeout(15, TimeUnit.MINUTES)
        .callTimeout(20, TimeUnit.MINUTES)
        .retryOnConnectionFailure(true)
        .followRedirects(false)
        .build()

    private val chunkClient = client.newBuilder()
        .callTimeout(3, TimeUnit.MINUTES)
        .retryOnConnectionFailure(false)
        .build()

    private val statusClient = client.newBuilder()
        .callTimeout(45, TimeUnit.SECONDS)
        .retryOnConnectionFailure(false)
        .build()

    private val googleApi = GoogleDriveUploadApi(client, statusClient)
    private val googleUpload = NativeGoogleUpload(applicationContext, googleApi, chunkClient)
    private val googleQuotas = NativeGoogleQuotaBatch()
    private val drime = NativeDrimeUpload(applicationContext, client)

    suspend fun run(): Result = withContext(Dispatchers.IO) {
        val attempted = mutableSetOf<String>()
        var consecutiveFailures = 0
        var priorPairEndNs: Long? = null
        while (!isStopped) {
            flushGoogleQuotas()
            if (isStopped) return@withContext Result.retry()
            val next = UploadStore.nextPending(applicationContext, attempted) ?: break
            priorPairEndNs?.let { NativeDrimeUploadTiming.elapsed("pipelineDispatchGap", it) }
            priorPairEndNs = null
            attempted += next.id
            val outcomes = if (pipelineEligible(next)) {
                val started = mutableListOf(next)
                val completed = mutableListOf<Pair<QueueItem, Exception?>>()
                try {
                    runDrimeContinuousCandidate(next, { isStopped },
                        next = { current ->
                            if (started.size >= 32) null
                            else UploadStore.nextPending(applicationContext, attempted)
                                ?.takeIf { pipelineEligible(it) && it.batchId == current.batchId && it.folderKey == current.folderKey }
                                ?.also { attempted += it.id; started.add(it) }
                        },
                        outcome = { item, error ->
                            completed.add(item to error)
                            UploadStore.clearInFlight(item.id)
                            error == null && !isStopped
                        },
                        upload = { item, handoff, awaitFirst ->
                            // A queued item may have been cancelled or changed since selection.
                            // update() still independently rejects a cancelled item.
                            val fresh = UploadStore.pendingById(applicationContext, item.id)
                            if (fresh != null && fresh == item && pipelineEligible(fresh)) {
                                var usedGoogle = false
                                measuredDrimeLane("pipelineRolling", { boundary ->
                                    uploadItem(fresh, beforeFinish = { if (usedGoogle) awaitFirst() else boundary() },
                                        beforeGoogle = { awaitFirst(); usedGoogle = true })
                                }, handoff)
                            }
                        })
                } catch (error: CancellationException) {
                    // coroutineScope has joined all children before propagating cancellation.
                    started.forEach { UploadStore.clearInFlight(it.id); pauseInterruptedDrime(it.id) }
                    throw error
                }
                priorPairEndNs = System.nanoTime()
                completed
            } else listOf(next to uploadOutcome { uploadItem(next) })
            // Both lanes have unwound before releasing the scheduler owner.
            outcomes.forEach { UploadStore.clearInFlight(it.first.id) }
            if (isStopped) {
                outcomes.forEach { pauseInterruptedDrime(it.first.id) }
                return@withContext Result.retry()
            }
            var halt = false
            for ((next, outcome) in outcomes) {
            try {
                if (outcome != null) throw outcome
                UploadStore.clearInFlight(next.id)
                consecutiveFailures = 0
            } catch (error: CancellationException) {
                UploadStore.clearInFlight(next.id)
                outcomes.forEach { pauseInterruptedDrime(it.first.id) }
                throw error
            } catch (error: Exception) {
                UploadStore.clearInFlight(next.id)
                if (isStopped) {
                    outcomes.forEach { pauseInterruptedDrime(it.first.id) }
                    return@withContext Result.retry()
                }
                // Read the current stored state, not the stale snapshot before upload.
                val saved = UploadStore.pendingById(applicationContext, next.id)
                if (saved != null) {
                    val permanent = generateSequence<Throwable>(error) { it.cause }
                        .any { it is UploadSourceUnavailable || it is UploadTargetUnavailable }
                    val capacityRecoveryFailure = error.message?.startsWith("Drime: recuperación pendiente") == true
                    val skip = permanent && saved.remoteId.isNullOrBlank() && !saved.finalChunkUncertain && saved.storageProvider != "drime" && !capacityRecoveryFailure
                    UploadStore.update(applicationContext, saved.copy(
                        state = if (skip) "SKIPPED" else "QUEUED",
                        error = if (generateSequence<Throwable>(error) { it.cause }.any { it is InterruptedIOException }) {
                            "Conexión lenta. La subida se reanudará automáticamente."
                        } else error.message ?: "La subida se interrumpió.",
                        retryCount = (saved.retryCount + 1).coerceAtMost(1_000_000),
                    ))
                    consecutiveFailures = if (skip) 0 else consecutiveFailures + 1
                }
                notifyCurrentStatus()
                if (error is UploadLoginRequired || consecutiveFailures >= 3) halt = true
            }
            }
            if (halt) break
        }
        flushGoogleQuotas(force = true)
        val drained = !UploadStore.hasPending(applicationContext)
        notifyCurrentStatus(final = drained)
        if (drained) UploadNotificationGuard.clearWaiting(applicationContext)
        else UploadNotificationGuard.repostWaiting(applicationContext)
        if (drained) Result.success() else Result.retry()
    }

    // Invoked only after the transfer call has unwound; preserve durable
    // receipts and let the same unique WorkManager job resume the session.
    private fun pauseInterruptedDrime(id: String) {
        val saved = UploadStore.pendingById(applicationContext, id) ?: return
        if (saved.storageProvider == "drime" && saved.state == "UPLOADING")
            UploadStore.update(applicationContext, saved.copy(state = "QUEUED",
                error = "Drime: recuperación pendiente; transferencia interrumpida. Se reanudará automáticamente."))
    }

    // Small fresh originals only; never change a resumed/legacy/Drive job.
    private fun pipelineEligible(item: QueueItem): Boolean =
        item.state == "QUEUED" && item.retryCount == 0 && item.error == null &&
            item.size <= 128L * 1024 * 1024 && NativeDrimeDirectUpload.eligible(item)

    private fun uploadItem(original: QueueItem, beforeFinish: () -> Unit = {},
                           beforeGoogle: () -> Unit = {}) {
        val cookie = CookieManager.getInstance().getCookie(AppConfig.BASE_URL)
            ?: throw UploadLoginRequired()

        var item = original.copy(state = "UPLOADING", error = null)
        if (!UploadStore.update(applicationContext, item)) return
        notifyCurrentStatus()

        // A selected/ambiguous Drime job may never fall through to Google.
        // The server rollout flag controls NEW admissions only.
        if (item.storageProvider == "drime" || item.storageProvider == "auto") {
            val completed = drime.upload(item, cookie, { updated ->
                check(UploadStore.update(applicationContext, updated)) { "No se pudo guardar la sesión de Drime." }
            }, { notifyCurrentStatus() }, { isStopped }, beforeFinish = beforeFinish)
            if (completed != null) {
                check(UploadStore.markDone(applicationContext, item.id)) { "Drime: recuperación pendiente; confirmación local no guardada." }
                notifyCurrentStatus()
                // Existing thumbnail protocol runs independently after the original is confirmed.
            NativeDrimeThumbnailWorker.enqueue(applicationContext, completed.copy(state = "DONE"))
                return
            }
            beforeGoogle()
            if (isStopped) throw CancellationException("Subida interrumpida.")
            item = item.copy(storageProvider = "google", drimeSha256 = null)
            check(UploadStore.update(applicationContext, item))
        }

        try {
            googleUpload.upload(item, cookie, { notifyProgress() }, { notifyCurrentStatus() }, { isStopped }) { accountId, bytes ->
                googleQuotas.record(accountId, bytes, SystemClock.elapsedRealtime())
            }
        } catch (error: GoogleUploadCapacityUnavailable) {
            // Read the latest durable state. An existing session or an
            // ambiguous final acknowledgement must stay with its provider.
            val saved = UploadStore.pendingById(applicationContext, item.id) ?: throw error
            if (isStopped) throw error
            if (!NativeDrimePolicy.canReadmitUnstartedGoogle(saved)) {
                val reason = if (saved.uploadedBytes > 0L || saved.finalChunkUncertain || !saved.sessionUrl.isNullOrBlank() ||
                    !saved.accountId.isNullOrBlank() || !saved.remoteId.isNullOrBlank())
                    "hay una sesión de Google que debe conservarse"
                else "el tipo, nombre o tamaño del archivo no cumple las condiciones de Drime"
                throw java.io.IOException("Drime: recuperación pendiente; $reason.")
            }
            val candidate = saved.copy(storageProvider = "auto", error = null)
            val completed = drime.upload(candidate, cookie, { updated ->
                check(UploadStore.update(applicationContext, updated)) { "No se pudo guardar la sesión de Drime." }
            }, { notifyCurrentStatus() }, { isStopped }, capacityRecovery = true, beforeFinish = beforeFinish)
            if (completed == null) {
                // Null is only a preflight failure or explicit decline
                // without journal/error; do not erase an ambiguous Drime intent.
                check(UploadStore.update(applicationContext, saved)) { "No se pudo conservar la subida pendiente." }
                throw java.io.IOException("Drime: recuperación pendiente; el servidor no admitió el archivo (capacidad, carpeta o límite).")
            }
            check(UploadStore.markDone(applicationContext, item.id)) { "Drime: recuperación pendiente; confirmación local no guardada." }
            notifyCurrentStatus()
            // Existing thumbnail protocol runs independently after the original is confirmed.
                NativeDrimeThumbnailWorker.enqueue(applicationContext, completed.copy(state = "DONE"))
        }
    }

    // Best effort only: refresh failure never retries a confirmed upload.
    // Use legacy single-account requests so older Workers remain compatible.
    private fun flushGoogleQuotas(force: Boolean = false) {
        if (isStopped) return
        val cookie = CookieManager.getInstance().getCookie(AppConfig.BASE_URL) ?: return
        for (accountId in googleQuotas.takeDue(SystemClock.elapsedRealtime(), force)) {
            if (isStopped) return
            googleApi.refreshAccount(accountId, cookie)
        }
    }

    private fun notifyProgress() = notifications.notifyProgress()

    private fun notifyCurrentStatus(final: Boolean = false) = notifications.notifyCurrentStatus(final)
}


internal data class DrimePairOutcome(val first: Exception?, val secondStarted: Boolean, val second: Exception?)
internal fun uploadOutcome(action: () -> Unit): Exception? = try { action(); null } catch (error: Exception) { error }

// Observe callback boundaries without changing the transfer result or signalling order.
private fun measuredDrimeLane(prefix: String, action: (() -> Unit) -> Unit, handoff: () -> Unit) {
    val start = System.nanoTime()
    var at: Long? = null
    var returned = false
    try {
        action {
            if (at == null) {
                at = System.nanoTime()
                NativeDrimeUploadTiming.elapsed(prefix + "Data", start)
            }
            handoff()
        }
        returned = true
    } finally {
        val boundary = at
        if (boundary == null) NativeDrimeUploadTiming.elapsed(prefix + "NoHandoff", start, returned)
        else NativeDrimeUploadTiming.elapsed(prefix + "Tail", boundary, returned)
    }
}

// One pair at a time, scoped to the existing scheduler lease. First signals
// only after its final data window is joined and its receipts are durable.
// Second may send data during first's finish, never finish or use Google
// concurrently. All children are joined even on coroutine cancellation.
internal suspend fun runDrimePair(stopped: () -> Boolean,
    first: (() -> Unit) -> Unit, second: (() -> Unit) -> Unit): DrimePairOutcome = coroutineScope {
    val ready = CompletableDeferred<Boolean>()
    val finished = CountDownLatch(1)
    val firstError = AtomicReference<Exception?>(null)
    val firstTask = async(Dispatchers.IO) {
        try {
            uploadOutcome { measuredDrimeLane("pipelineFirst", first) { ready.complete(true) } }.also { firstError.set(it) }
        } finally {
            ready.complete(false)
            finished.countDown()
        }
    }
    val launchSecond = ready.await() && !stopped() && firstError.get() == null
    val secondError = if (launchSecond) uploadOutcome {
        measuredDrimeLane("pipelineSecond", second) {
            NativeDrimeUploadTiming.measure("pipelinePriorWait") {
            while (!finished.await(250, TimeUnit.MILLISECONDS)) {
                if (stopped()) throw CancellationException("Subida interrumpida.")
            }
            if (stopped()) throw CancellationException("Subida interrumpida.")
            val prior = firstError.get()
            if (prior is UploadLoginRequired) throw prior
            if (prior != null) throw java.io.IOException("Drime: recuperación pendiente; confirmación anterior no completada.")
            }
        }
    } else null
    DrimePairOutcome(firstTask.await(), launchSecond, secondError)
}


// Rolling two-stage coordinator. The runner bounds groups and selects each
// successor from the current durable queue; no new provider owner or scheduler.
private class DrimeContinuousLane<T>(val item: T, val ready: CompletableDeferred<Boolean>,
    val finished: CountDownLatch, val error: AtomicReference<Exception?>,
    val task: kotlinx.coroutines.Deferred<Exception?>)

internal suspend fun <T> runDrimeContinuousCandidate(
    first: T, stopped: () -> Boolean,
    next: (T) -> T?,
    outcome: (T, Exception?) -> Boolean,
    upload: (T, () -> Unit, () -> Unit) -> Unit
) = coroutineScope {
    fun start(item: T, previous: DrimeContinuousLane<T>?): DrimeContinuousLane<T> {
        val ready=CompletableDeferred<Boolean>()
        val finished=CountDownLatch(1)
        val error=AtomicReference<Exception?>(null)
        fun awaitPrior() {
            if (previous != null) NativeDrimeUploadTiming.measure("pipelinePriorWait") {
                while (!previous.finished.await(250,TimeUnit.MILLISECONDS)) {
                    if (stopped()) throw CancellationException("Subida interrumpida.")
                }
                val prior=previous.error.get()
                if (prior is UploadLoginRequired) throw prior
                if (prior != null) throw java.io.IOException("Drime: recuperación pendiente; confirmación anterior no completada.")
            }
            if (stopped()) throw CancellationException("Subida interrumpida.")
        }
        val task=async(Dispatchers.IO) {
            try {
                uploadOutcome {
                    if (stopped()) throw CancellationException("Subida interrumpida.")
                    upload(item, { awaitPrior(); ready.complete(true) }, { awaitPrior() })
                }.also { error.set(it) }
            } finally {
                ready.complete(false)
                finished.countDown()
            }
        }
        return DrimeContinuousLane(item,ready,finished,error,task)
    }
    var previous: DrimeContinuousLane<T>?=null
    var current=start(first,null)
    while (true) {
        val handed=current.ready.await()
        // A successful handoff implies the previous finish has completed.
        // On no handoff the previous still must be joined before processing outcomes.
        val prior=previous
        val allowed=if (prior!=null) outcome(prior.item,prior.task.await()) else true
        previous=null
        val successor=if(handed && allowed && !stopped() && current.error.get()==null) next(current.item) else null
        if(successor==null) {
            outcome(current.item,current.task.await())
            break
        }
        previous=current
        current=start(successor,previous)
    }
}
