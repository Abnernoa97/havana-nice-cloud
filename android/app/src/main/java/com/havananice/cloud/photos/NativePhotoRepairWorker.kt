package com.havananice.cloud

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import androidx.work.Constraints
import androidx.work.NetworkType
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.BackoffPolicy
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl.Companion.toHttpUrl
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.util.concurrent.TimeUnit

/** Bounded native repair of missing derived photos only.
 * The web receipt and catalog remain the authorization/inventory gate for display.
 * No Google credential, original media or cookie is persisted in WorkManager.
 */
class NativePhotoRepairWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    private val network = NativeOfflineNetwork(applicationContext)

    private class Unauthorized : IOException()
    private class Stale : IOException()

    private fun onWifi(): Boolean = network.onWifi()
    private fun wifiClient() = network.client(40)
    private fun cookie(): String = network.cookie() ?: throw Unauthorized()
    private fun request(url: String, cookie: String) = network.request(url,cookie)

    /** A fresh point lookup before and after the byte transfer. Changes to
     * unrelated photos cannot force a complete catalog scan or a retry.
     * A transport error is never interpreted as an absent photo. */
    private fun matchesPhoto(id: NativePhotoIdentity, session: String): Boolean {
        if (!onWifi() || isStopped || cookie() != session) throw IOException("photo_session_changed")
        val url = AppConfig.BASE_URL.toHttpUrl().newBuilder()
            .addPathSegments("api/catalog/item").addQueryParameter("kind","photo")
            .addQueryParameter("key",id.mediaKey).build()
        wifiClient().newCall(request(url.toString(),session).build()).execute().use { response ->
            if (response.code in listOf(401,403)) throw Unauthorized()
            if (response.code != 200) throw IOException("catalog_item_unavailable")
            val body = response.body ?: throw IOException("catalog_item_missing")
            val data = body.byteStream().use { input ->
                val out = ByteArrayOutputStream()
                val buffer = ByteArray(4096)
                while (true) {
                    if (isStopped || !onWifi()) throw IOException("network_changed")
                    val read = input.read(buffer)
                    if (read < 0) break
                    if (read == 0 || out.size() + read > 32768) throw IOException("catalog_item_invalid")
                    out.write(buffer,0,read)
                }
                JSONObject(out.toString("UTF-8"))
            }
            if (isStopped || !onWifi() || cookie() != session) throw IOException("photo_session_changed")
            if (!data.has("item")) throw IOException("catalog_item_invalid")
            if (data.isNull("item")) return false
            val item = data.optJSONObject("item") ?: throw IOException("catalog_item_invalid")
            if (item.optString("key") != id.mediaKey) throw IOException("catalog_item_invalid")
            val revision = item.optString("driveModifiedAt").takeUnless { it.isBlank() || it == "null" }
                ?: item.optString("uploadedAt").takeUnless { it.isBlank() || it == "null" } ?: "1"
            return item.optString("mimeType").startsWith("image/") &&
                (item.isNull("trashedAt") || item.optString("trashedAt").isBlank()) &&
                !item.optBoolean("driveTrashed") &&
                item.optString("accountId") == id.accountId && revision == id.revision
        }
    }

    private fun fetchPhoto(job: NativePhotoStore.Repair, cookie: String): Pair<String,ByteArray> {
        val id = job.identity
        val url = AppConfig.BASE_URL.toHttpUrl().newBuilder()
            .addPathSegments("api/media").addPathSegment(id.mediaKey).addPathSegment(id.kind)
            .addQueryParameter("v",id.revision).build()
        wifiClient().newCall(request(url.toString(),cookie).build()).execute().use { response ->
            if (response.code in listOf(401,403)) throw Unauthorized()
            if (response.code in listOf(404,410,415)) throw Stale()
            if (!response.isSuccessful || response.code != 200) throw IOException("photo_unavailable")
            if (response.header("x-hn-thumbnail-cache") == "LEGACY-ORIGINAL") throw Stale()
            val mime = response.header("Content-Type")?.substringBefore(';')?.trim()?.lowercase() ?: throw Stale()
            val body = response.body ?: throw IOException("photo_missing")
            if (body.contentLength() >= 0 && body.contentLength() != job.bytes) throw Stale()
            val data = body.byteStream().use { input ->
                val out = ByteArrayOutputStream()
                val buffer = ByteArray(32 * 1024)
                while (true) {
                    if (isStopped || !onWifi()) throw IOException("network_changed")
                    val read = input.read(buffer)
                    if (read < 0) break
                    if (out.size().toLong()+read > job.bytes) throw Stale()
                    out.write(buffer,0,read)
                }
                out.toByteArray()
            }
            if (data.size.toLong() != job.bytes ||
                !NativePhotoFiles.validMetadata(mime,job.bytes,NativePhotoFiles.sha256(data))) throw Stale()
            return mime to data
        }
    }

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        // Exclusive native queue builds never run the legacy point-lookup worker.
        if (NativePhotoQueueFeature.ENABLED) return@withContext Result.success()
        val store = NativePhotoStore.get(applicationContext)
        if (store.pendingRepairs().isEmpty()) return@withContext Result.success()
        // Avoid indefinite background retries on a failed catalog/network.
        if (runAttemptCount >= 5) return@withContext Result.failure()
        if (!onWifi()) return@withContext Result.retry()
        try {
            val session = cookie()
            for (job in store.pendingRepairs()) {
                if (isStopped || !onWifi()) return@withContext Result.retry()
                if (!store.hasRepair(job)) continue
                 if (!store.needsRepair(job.identity, job.bytes) || !store.canFit(job.bytes, job)) {
                    store.discardRepair(job); continue
                }
                try {
                    if (!matchesPhoto(job.identity,session)) throw Stale()
                    val (mime,data) = fetchPhoto(job,session)
                    if (!store.hasRepair(job)) continue
                    if (!matchesPhoto(job.identity,session)) throw Stale()
                    if (isStopped || !onWifi()) return@withContext Result.retry()
                    if (!store.completeRepair(job,mime,data)) store.retryRepair(job)
                } catch (e: Unauthorized) { throw e }
                catch (e: Stale) { store.discardRepair(job) }
                catch (e: CancellationException) { throw e }
                catch (e: Exception) {
                    if (isStopped || !onWifi()) return@withContext Result.retry()
                    store.retryRepair(job)
                }
            }
            if (store.pendingRepairs().isEmpty()) Result.success() else Result.retry()
        } catch (e: Unauthorized) {
            store.pauseRepairs()
            Result.success()
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) { Result.retry() }
    }
}

/** Separate from uploads, one persisted WorkManager chain, unmetered by default. */
internal object NativePhotoRepairScheduler {
    private const val NAME = "hn_native_photo_repairs"
    private fun request() = OneTimeWorkRequestBuilder<NativePhotoRepairWorker>()
        .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.UNMETERED)
            .setRequiresStorageNotLow(true).build())
        .setBackoffCriteria(BackoffPolicy.EXPONENTIAL,30,TimeUnit.SECONDS)
        .build()

    fun enqueue(context: Context, first: Boolean) {
        // If the previous chain is finishing, a new empty->nonempty transition
        // needs a successor. Other arrivals just use the already-owned worker.
        WorkManager.getInstance(context).enqueueUniqueWork(NAME,
            if (first) ExistingWorkPolicy.APPEND_OR_REPLACE else ExistingWorkPolicy.KEEP,request())
    }
    fun ensureRunning(context: Context) {
        if (!context.getDatabasePath(NativePhotoStore.DB_NAME).exists()) return
        if (NativePhotoStore.get(context).pendingRepairs().isNotEmpty())
            WorkManager.getInstance(context).enqueueUniqueWork(NAME,ExistingWorkPolicy.KEEP,request())
    }
    fun cancel(context: Context) {
        WorkManager.getInstance(context).cancelUniqueWork(NAME)
    }
}
