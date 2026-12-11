package com.havananice.cloud

import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.Context
import android.os.Build
import androidx.annotation.RequiresApi
import androidx.work.ListenableWorker.Result
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.io.RandomAccessFile
import java.nio.channels.OverlappingFileLockException
import java.util.concurrent.atomic.AtomicBoolean

/** A single execution lease across UIDT and WorkManager. Never remove the
 * lock file or reset a queue, including after process death. */
internal object NativeUploadExecutionLock {
    suspend fun <T> run(context: Context, block: suspend () -> T): T? {
        val file = File(context.noBackupFilesDir, "hn-upload-execution.lock")
        return RandomAccessFile(file, "rw").use { handle ->
            val lock = try { handle.channel.tryLock() } catch (_: OverlappingFileLockException) { null }
            if (lock == null) null else lock.use { block() }
        }
    }
}

/** Android 14+ long transfers initiated by the user. The transport and its
 * durable receipts are exactly the same as in UploadWorker. */
@RequiresApi(Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
class NativeUploadJobService : JobService() {
    private class Execution(val params: JobParameters) {
        val stopped = AtomicBoolean(false)
        var job: Job? = null
    }
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var active: Execution? = null

    override fun onStartJob(params: JobParameters): Boolean {
        val execution = Execution(params)
        active?.let { it.stopped.set(true); it.job?.cancel() }
        active = execution
        UploadNotificationGuard.createChannel(this)
        val notifications = UploadWorkerNotifications(applicationContext, NOTIFICATION_ID)
        try {
            setNotification(params, NOTIFICATION_ID, UploadNotificationGuard.buildNotification(this, UploadStore.status(this)),
                JOB_END_NOTIFICATION_POLICY_REMOVE)
            UploadNotificationGuard.clearWaiting(this)
        } catch (_: Exception) {
            active = null
            UploadNotificationGuard.repostWaiting(this, "Android: no se pudo iniciar la transferencia en segundo plano.")
            return false
        }
        execution.job = scope.launch {
            val result = try {
                NativeUploadExecutionLock.run(applicationContext) {
                    NativeUploadRunner(applicationContext, notifications) { execution.stopped.get() }.run()
                } ?: Result.retry()
            } catch (e: kotlinx.coroutines.CancellationException) { throw e }
            catch (_: Exception) { Result.retry() }
            withContext(Dispatchers.Main) {
                if (active === execution && !execution.stopped.get()) {
                    active = null
                    val retry = result == Result.retry()
                    if (retry) UploadNotificationGuard.repostWaiting(applicationContext)
                    else UploadNotificationGuard.clearWaiting(applicationContext)
                    jobFinished(params, retry)
                }
            }
        }
        return true
    }

    override fun onStopJob(params: JobParameters): Boolean {
        active?.takeIf { it.params.jobId == params.jobId }?.let {
            it.stopped.set(true); it.job?.cancel(); active = null
        }
        // Respect an explicit system/user stop. Other interruption reasons
        // keep the existing queue and allow the OS to reschedule this job.
        val retry = params.stopReason != JobParameters.STOP_REASON_USER
        if (retry) UploadNotificationGuard.repostWaiting(this)
        else UploadNotificationGuard.clearWaiting(this)
        return retry
    }

    override fun onDestroy() {
        active?.stopped?.set(true)
        scope.cancel()
        super.onDestroy()
    }

    companion object {
        const val JOB_ID = 9740
        const val NOTIFICATION_ID = 9741
        // Only invoked while holding the shared execution lease. This
        // retires a 1.1.41 Android scheduler entry, never a queue or file.
        // No new UIDT jobs are scheduled; WorkManager owns new work.
        fun retirePending(context: Context) {
            if (Build.VERSION.SDK_INT < 34) return
            runCatching {
                context.getSystemService(JobScheduler::class.java).cancel(JOB_ID)
            }
        }
    }
}
