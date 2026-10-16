package com.havananice.cloud

import android.content.Context
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkInfo
import androidx.lifecycle.LifecycleOwner
import org.json.JSONObject

object UploadScheduler {
    // Live Android WorkManager state, separate from the persistent file queue.
    // Volatile because getStatus() is invoked on WebView's JavaScript bridge thread.
    @Volatile private var workerState: String = "CHECKING"

    fun observe(context: Context, owner: LifecycleOwner, onStatusChanged: () -> Unit) {
        WorkManager.getInstance(context).getWorkInfosForUniqueWorkLiveData(
            AppConfig.UPLOAD_WORK_NAME,
        ).observe(owner) { infos ->
            workerState = when {
                infos?.any { it.state == WorkInfo.State.RUNNING } == true -> "RUNNING"
                infos?.any { it.state == WorkInfo.State.ENQUEUED } == true -> "ENQUEUED"
                infos?.any { it.state == WorkInfo.State.BLOCKED } == true -> "BLOCKED"
                infos?.any { it.state == WorkInfo.State.FAILED } == true -> "FAILED"
                infos?.any { it.state == WorkInfo.State.CANCELLED } == true -> "CANCELLED"
                else -> "STOPPED"
            }
            onStatusChanged()
        }
    }

    fun status(context: Context): JSONObject {
        val data = UploadStore.status(context)
        val pending = data.optBoolean("active", false)
        val state = workerState
        data.put("workerState", state)
        data.put("transferring", pending && state == "RUNNING")
        if (!pending) return data
        val age = System.currentTimeMillis() - data.optLong("lastProgressAt", System.currentTimeMillis())
        val stalled = state == "RUNNING" && age >= 5L * 60L * 1000L
        data.put("stalled", stalled)
        val current = data.optInt("current", 1)
        val total = data.optInt("total", 1)
        val percent = data.optInt("percent", 0)
        val label = when {
            stalled -> "Sin avance reciente · Android sigue intentando $current de $total"
            state == "RUNNING" -> "Subiendo $current de $total · $percent%"
            state == "ENQUEUED" || state == "BLOCKED" -> "En espera de Android o conexión · $current de $total"
            state == "CHECKING" -> "Comprobando servicio de subida · $current de $total"
            else -> "Subida interrumpida · recuperando $current de $total"
        }
        data.put("text", label)
        return data
    }

    private fun request() = OneTimeWorkRequestBuilder<UploadWorker>()
        .setConstraints(
            Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build(),
        )
        .build()

    fun enqueue(context: Context) {
        WorkManager.getInstance(context).enqueueUniqueWork(
            AppConfig.UPLOAD_WORK_NAME,
            ExistingWorkPolicy.APPEND_OR_REPLACE,
            request(),
        )
    }

    fun ensureRunning(context: Context) {
        if (UploadStore.pending(context).isEmpty()) return

        WorkManager.getInstance(context).enqueueUniqueWork(
            AppConfig.UPLOAD_WORK_NAME,
            ExistingWorkPolicy.KEEP,
            request(),
        )
    }
}
