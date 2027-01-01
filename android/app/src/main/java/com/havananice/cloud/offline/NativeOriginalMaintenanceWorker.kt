package com.havananice.cloud

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.concurrent.TimeUnit

/** Candidate maintenance is exclusively local. The committed catalog
 * controls visibility; background cloud reconciliation must not revoke a
 * physically verified local library copy. Explicit clear, integrity checks
 * and cleanup of expired/revoked legacy receipts and abandoned leases still apply. */
internal object NativeOriginalLocalMaintenance {
    fun run(inventory:NativeOriginalInventory):Boolean {
        if(!NativePhotoQueueFeature.ENABLED)return false
        inventory.pruneExpired()
        return true
    }
}

/** Expiry works without internet. Catalog revalidation only uses bounded
 * metadata, never downloads media. Network failures preserve local receipts;
 * online opening independently requires fresh authorization. */
class NativeOriginalMaintenanceWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context,params) {
    private data class VideoMaintenanceKey(
        val binding: String,
        val connection: String,
        val rows: Set<NativeOriginalInventory.ReconcileRow>
    )
    private companion object {
        val videoMaintenance = NativeOriginalMaintenanceFlight<VideoMaintenanceKey>()
    }

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        if (!applicationContext.getDatabasePath(NativePhotoStore.DB_NAME).exists()) return@withContext Result.success()
        val inventory = NativePhotoStore.get(applicationContext).originals
        try {
            // No CookieManager, DNS, HTTP or server availability is needed
            // for maintenance in the native candidate, even with Wi-Fi on.
            if(NativeOriginalLocalMaintenance.run(inventory))return@withContext Result.success()
            inventory.pruneExpired()
            val network = NativeOfflineNetwork(applicationContext)
            val connection = network.connectionIdentity() ?: return@withContext Result.success()
            val cookie = network.sessionCookie() ?: return@withContext Result.success()
            val binding = NativeOriginalSelection.fingerprint(cookie)
            val rows = inventory.reconcileRows(binding)
            if (rows.isEmpty()) return@withContext Result.success()
            val valid = { !isStopped && network.connectionIdentity() == connection && network.sessionCookie() == cookie }
            val auth = NativeOriginalAuthorization(network,false,valid)
            for ((kind,copies) in rows.groupBy { it.kind }) {
                if (!valid()) return@withContext Result.retry()
                try {
                    if (kind == NativeOfflineFiles.Kind.VIDEO) {
                        val snapshot = VideoMaintenanceKey(binding,connection,copies.toSet())
                        val outcome = videoMaintenance.run(snapshot) {
                            if (!valid()) throw java.io.IOException("maintenance_session_changed")
                            val catalog = auth.maintenanceCatalog(copies.map { it.key },binding)
                            if (!valid()) throw java.io.IOException("maintenance_session_changed")
                            inventory.revokeSnapshot(copies.filter { NativeOriginalPolicy.revoked(it.id,it.key,catalog) })
                        }
                        if (outcome == NativeOriginalMaintenanceFlight.Outcome.RETRY || !valid())
                            return@withContext Result.retry()
                        // Only the owner applies definitive revocation. If a joined caller
                        // observes a newly committed/replaced video receipt, retry fresh.
                        if (outcome == NativeOriginalMaintenanceFlight.Outcome.JOINED &&
                            inventory.reconcileRows(binding).any { it.kind == kind && it !in snapshot.rows })
                            return@withContext Result.retry()
                    } else {
                        val catalog = auth.catalog(kind,binding)
                        if (!valid()) return@withContext Result.retry()
                        inventory.revokeSnapshot(copies.filter { NativeOriginalPolicy.revoked(it.id,it.key,catalog) })
                    }
                } catch (_: NativeOriginalUnauthorized) {
                    // Never revoke a newer session's copies from an old request.
                    if (valid()) inventory.revokeSnapshot(rows)
                    return@withContext Result.success()
                }
            }
            Result.success()
        } catch (cancel: CancellationException) { throw cancel }
        catch (_: Exception) { if (runAttemptCount < 2) Result.retry() else Result.failure() }
    }
}

internal object NativeOriginalMaintenance {
    private const val PERIODIC = "hn_original_maintenance"
    private const val RECONNECT = "hn_original_reconnect"
    fun ensure(context: Context) {
        if (!context.getDatabasePath(NativePhotoStore.DB_NAME).exists()) return
        val manager = WorkManager.getInstance(context.applicationContext)
        manager.enqueueUniquePeriodicWork(PERIODIC,ExistingPeriodicWorkPolicy.KEEP,
            PeriodicWorkRequestBuilder<NativeOriginalMaintenanceWorker>(1,TimeUnit.HOURS).build())
    }
    fun reconnect(context: Context) {
        // Native maintenance is periodic local housekeeping, not a network
        // reconnection action. A reconnect must not start remote work.
        if(NativePhotoQueueFeature.ENABLED)return
        if (!context.getDatabasePath(NativePhotoStore.DB_NAME).exists()) return
        val manager = WorkManager.getInstance(context.applicationContext)
        manager.enqueueUniqueWork(RECONNECT,ExistingWorkPolicy.KEEP,
            OneTimeWorkRequestBuilder<NativeOriginalMaintenanceWorker>()
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).build())
    }
}

/** Foreground connection observation only. The periodic job handles closed
 * app maintenance; no permanent service or always-on polling. */
internal class NativeOriginalReconnect(context: Context) {
    private val app = context.applicationContext
    private val manager = app.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
    private var registered = false
    private var last: Network? = null
    private val callback = object : ConnectivityManager.NetworkCallback() {
        override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) {
            synchronized(this@NativeOriginalReconnect) {
                if (!registered || !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)) {
                    if (last == network) last = null
                    return
                }
                if (last == network) return
                last = network
                runCatching { NativeOriginalMaintenance.reconnect(app) }
            }
        }
        override fun onLost(network: Network) {
            synchronized(this@NativeOriginalReconnect) { if (last == network) last = null }
        }
    }
    @Synchronized fun start() {
        if (registered) return
        registered = true
        if (runCatching { manager.registerDefaultNetworkCallback(callback) }.isFailure) registered = false
    }
    @Synchronized fun stop() {
        if (!registered) return
        registered = false
        last = null
        runCatching { manager.unregisterNetworkCallback(callback) }
    }
}

