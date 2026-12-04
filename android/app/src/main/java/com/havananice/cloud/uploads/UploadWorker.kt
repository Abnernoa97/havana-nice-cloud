package com.havananice.cloud

import android.content.Context
import android.webkit.CookieManager
import android.os.SystemClock
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import java.util.concurrent.TimeUnit
import java.io.InterruptedIOException

class UploadWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    private val notifications = UploadWorkerNotifications(appContext)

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

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        UploadNotificationGuard.createChannel(applicationContext)
        setForeground(notifications.createForegroundInfo())

        val attempted = mutableSetOf<String>()
        var consecutiveFailures = 0
        while (!isStopped) {
            flushGoogleQuotas()
            if (isStopped) return@withContext Result.retry()
            val next = UploadStore.pending(applicationContext)
                .firstOrNull { it.id !in attempted } ?: break
            attempted += next.id
            try {
                uploadItem(next)
                UploadStore.clearInFlight(next.id)
                consecutiveFailures = 0
            } catch (error: CancellationException) {
                UploadStore.clearInFlight(next.id)
                throw error
            } catch (error: Exception) {
                UploadStore.clearInFlight(next.id)
                if (isStopped) return@withContext Result.retry()
                // Read the current stored state, not the stale snapshot before upload.
                val saved = UploadStore.pending(applicationContext).firstOrNull { it.id == next.id }
                if (saved != null) {
                    val permanent = generateSequence<Throwable>(error) { it.cause }
                        .any { it is UploadSourceUnavailable || it is UploadTargetUnavailable }
                    val skip = permanent && saved.remoteId.isNullOrBlank() && !saved.finalChunkUncertain && saved.storageProvider != "drime"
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
                if (error is UploadLoginRequired || consecutiveFailures >= 3) break
            }
        }
        flushGoogleQuotas(force = true)
        val drained = UploadStore.pending(applicationContext).isEmpty()
        notifyCurrentStatus(final = drained)
        if (drained) Result.success() else Result.retry()
    }

    private fun uploadItem(original: QueueItem) {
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
            }, { notifyCurrentStatus() }, { isStopped })
            if (completed != null) {
                UploadStore.markDone(applicationContext, item.id)
                notifyCurrentStatus()
                return
            }
            item = item.copy(storageProvider = "google", drimeSha256 = null)
            check(UploadStore.update(applicationContext, item))
        }

        googleUpload.upload(item, cookie, { notifyProgress() }, { notifyCurrentStatus() }, { isStopped }) { accountId, bytes ->
            googleQuotas.record(accountId, bytes, SystemClock.elapsedRealtime())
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
