package com.havananice.cloud

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Network
import android.webkit.CookieManager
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
import okhttp3.Dns
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.HttpUrl.Companion.toHttpUrl
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.InetAddress
import java.util.concurrent.TimeUnit

/** Bounded native repair of missing derived photos only.
 * The web receipt and catalog remain the authorization/inventory gate for display.
 * No Google credential, original media or cookie is persisted in WorkManager.
 */
class NativePhotoRepairWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    private val client = OkHttpClient.Builder()
        .followRedirects(false).followSslRedirects(false)
        .connectTimeout(15, TimeUnit.SECONDS).readTimeout(25, TimeUnit.SECONDS)
        .callTimeout(40, TimeUnit.SECONDS).build()

    private class Unauthorized : IOException()
    private class Stale : IOException()

    private fun wifiNetwork(): Network? {
        val cm = applicationContext.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val network = cm.activeNetwork ?: return null
        val caps = cm.getNetworkCapabilities(network) ?: return null
        return network.takeIf { caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) &&
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED) &&
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) }
    }

    private fun onWifi(): Boolean = wifiNetwork() != null

    // Bind sockets AND DNS to this Wi-Fi network, not a later cellular default.
    private fun wifiClient(): OkHttpClient {
        val network = wifiNetwork() ?: throw IOException("wifi_unavailable")
        return client.newBuilder().proxy(java.net.Proxy.NO_PROXY).socketFactory(network.socketFactory)
            .dns(object : Dns {
                override fun lookup(hostname: String): List<InetAddress> = network.getAllByName(hostname).toList()
            }).build()
    }

    private fun cookie(): String = CookieManager.getInstance().getCookie(AppConfig.BASE_URL)
        ?.takeIf { it.isNotBlank() } ?: throw Unauthorized()

    private fun request(url: String, cookie: String): Request.Builder =
        Request.Builder().url(url).header("Cookie", cookie)
            .header("Cache-Control", "no-cache").header("Accept-Encoding", "identity")

    /** Reuse the authenticated ETag catalog, not client claims or Drive links. */
    private data class Catalog(val etag: String, val identities: Set<NativePhotoIdentity>)

    private fun catalog(cookie: String): Catalog {
        wifiClient().newCall(request(AppConfig.BASE_URL + "/api/bootstrap",cookie).build()).execute().use { response ->
            if (response.code in listOf(401,403)) throw Unauthorized()
            if (!response.isSuccessful) throw IOException("catalog_unavailable")
            val etag = response.header("ETag")?.takeIf { it.startsWith("\"hn-catalog-") } ?: throw IOException("catalog_etag_missing")
            val body = response.body ?: throw IOException("catalog_missing")
            // Bound catalog memory without accepting an incomplete snapshot.
            val data = body.byteStream().use { input ->
                val out = ByteArrayOutputStream()
                val buffer = ByteArray(64 * 1024)
                while (true) {
                    val read = input.read(buffer)
                    if (read < 0) break
                    if (out.size() + read > 16 * 1024 * 1024) throw IOException("catalog_too_large")
                    out.write(buffer,0,read)
                }
                out.toString("UTF-8")
            }
            val items = JSONObject(data).getJSONArray("items")
            val identities = buildSet {
                for (i in 0 until items.length()) {
                    val item = items.optJSONObject(i) ?: continue
                    if (!item.optString("mimeType").startsWith("image/") ||
                        (!item.isNull("trashedAt") && item.optString("trashedAt").isNotBlank())) continue
                    val revision = item.optString("driveModifiedAt").takeUnless { it.isBlank() || it == "null" }
                        ?: item.optString("uploadedAt").takeUnless { it.isBlank() || it == "null" } ?: "1"
                    for (kind in listOf("thumbnail","preview")) {
                        val identity = NativePhotoIdentity(item.optString("accountId"),item.optString("key"),revision,kind)
                        if (identity.valid()) add(identity)
                    }
                }
            }
            return Catalog(etag,identities)
        }
    }

    private fun unchanged(catalog: Catalog): Boolean {
        if (!onWifi() || isStopped) return false
        // Retrieve current cookie, not the one captured before the download.
        wifiClient().newCall(request(AppConfig.BASE_URL+"/api/bootstrap",cookie())
            .header("If-None-Match",catalog.etag).build()).execute().use { response ->
            if (response.code in listOf(401,403)) throw Unauthorized()
            if (response.code == 304) return true
            if (response.code == 200) return false
            throw IOException("catalog_recheck_unavailable")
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
        val store = NativePhotoStore.get(applicationContext)
        if (store.pendingRepairs().isEmpty()) return@withContext Result.success()
        // Avoid indefinite background retries on a failed catalog/network.
        if (runAttemptCount >= 5) return@withContext Result.failure()
        if (!onWifi()) return@withContext Result.retry()
        try {
            val initial = catalog(cookie())
            for (job in store.pendingRepairs()) {
                if (isStopped || !onWifi()) return@withContext Result.retry()
                if (!store.hasRepair(job)) continue
                if (job.identity !in initial.identities) { store.discardRepair(job); continue }
                if (store.openVerified(job.identity)?.use { true } == true || !store.canFit(job.bytes, job)) {
                    store.discardRepair(job); continue
                }
                try {
                    val (mime,data) = fetchPhoto(job,cookie())
                    if (!store.hasRepair(job)) continue
                    if (!unchanged(initial)) return@withContext Result.retry()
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
