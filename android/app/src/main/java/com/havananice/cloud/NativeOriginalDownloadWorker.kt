package com.havananice.cloud

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.pm.ServiceInfo
import android.os.Build
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.ForegroundInfo
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl.Companion.toHttpUrl
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.util.concurrent.TimeUnit

/** Selection is a claim until matched against the current server catalog.
 * WorkManager persists metadata and a one-way session binding, never a cookie. */
internal object NativeOriginalSelection {
    fun kind(value: String): NativeOfflineFiles.Kind? = when (value) {
        "video" -> NativeOfflineFiles.Kind.VIDEO
        "audio" -> NativeOfflineFiles.Kind.AUDIO
        else -> null
    }
    private fun field(row: JSONObject, name: String): String? =
        row.optString(name).takeUnless { it.isBlank() || it == "null" }

    fun parse(kind: NativeOfflineFiles.Kind, row: JSONObject): NativeOriginalMedia? {
        val rawSize = row.opt("size") as? Number ?: return null
        val size = rawSize.toLong()
        if (rawSize.toDouble() != size.toDouble() || size <= 0) return null
        val revision = if (kind == NativeOfflineFiles.Kind.VIDEO)
            field(row,"driveModifiedAt") ?: field(row,"uploadedAt") else field(row,"uploadedAt")
        return NativeOriginalMedia.fromCatalog(kind, field(row,"accountId").orEmpty(),
            field(row,"key").orEmpty(), field(row,"remoteId").orEmpty(), revision.orEmpty(),
            field(row,"name").orEmpty(), field(row,"mimeType").orEmpty(), size,
            field(row,"sha256Checksum"), field(row,"trashedAt") != null || row.optBoolean("driveTrashed"))
    }

    fun parseSelection(raw: String): NativeOriginalMedia? = runCatching {
        val row = JSONObject(raw)
        val kind = kind(row.optString("kind")) ?: return null
        parse(kind,row)
    }.getOrNull()

    fun fingerprint(session: String): String = NativeOfflineFiles.sha256(session.toByteArray(Charsets.UTF_8))
}

/** A single selected original, no bulk download or Media3 cache writes.
 * Authentication is checked independently on both sides of the stream. */
class NativeOriginalDownloadWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    private val network = NativeOfflineNetwork(applicationContext)
    private class Unauthorized : IOException()
    private class Changed : IOException()
    private class Rejected : IOException()

    private fun currentSession(binding: String): String {
        val cookie = network.sessionCookie() ?: throw Unauthorized()
        if (NativeOriginalSelection.fingerprint(cookie) != binding) throw Unauthorized()
        return cookie
    }

    private fun matchesCatalog(media: NativeOriginalMedia, binding: String): Boolean {
        val endpoint = if (media.kind == NativeOfflineFiles.Kind.AUDIO) "/api/audio" else "/api/bootstrap"
        val cookie = currentSession(binding)
        network.client(40).newCall(network.request(AppConfig.BASE_URL + endpoint,cookie).build())
            .execute().use { response ->
                if (response.code in listOf(401,403)) throw Unauthorized()
                if (response.code != 200) throw IOException("catalog_unavailable")
                val body = response.body ?: throw IOException("catalog_missing")
                val raw = body.byteStream().use { input ->
                    val out = ByteArrayOutputStream()
                    val buffer = ByteArray(64 * 1024)
                    while (true) {
                        if (isStopped || !network.onWifi()) throw IOException("network_changed")
                        val read = input.read(buffer)
                        if (read < 0) break
                        if (read == 0 || out.size() + read > 16 * 1024 * 1024)
                            throw IOException("catalog_too_large")
                        out.write(buffer,0,read)
                    }
                    out.toString("UTF-8")
                }
                val items = JSONObject(raw).getJSONArray("items")
                var count = 0
                for (index in 0 until items.length()) {
                    val item = items.optJSONObject(index) ?: continue
                    if (item.optString("key") == media.mediaKey &&
                        NativeOriginalSelection.parse(media.kind,item) == media) count++
                }
                return count == 1 && currentSession(binding) == cookie
            }
    }

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val media = NativeOriginalSelection.parseSelection(inputData.getString("selection").orEmpty())
            ?: return@withContext Result.failure()
        val binding = inputData.getString("session").orEmpty()
        if (!NativeOfflineFiles.validDigest(binding) || runAttemptCount >= 3)
            return@withContext Result.failure()
        if (!network.onWifi()) return@withContext Result.retry()
        val store = NativePhotoStore.get(applicationContext).originals
        val generation = inputData.getString("generation").orEmpty()
        if (generation != store.generation()) return@withContext Result.failure()
        var lease: NativeOriginalInventory.Lease? = null
        try {
            if (!matchesCatalog(media,binding)) throw Changed()
            if (store.hasVerifiedCopy(media)) return@withContext Result.success()
            if (isStopped || generation != store.generation()) throw Rejected()
            val ticket = store.reserveOrRecover(media,generation) ?: throw Rejected()
            lease = ticket
            setForeground(foreground())
            val cookie = currentSession(binding)
            val category = if (media.kind == NativeOfflineFiles.Kind.AUDIO) "audio" else "media"
            val url = AppConfig.BASE_URL.toHttpUrl().newBuilder()
                .addPathSegment("api").addPathSegment(category)
                .addPathSegment(media.mediaKey).addPathSegment("content").build()
            val saved = network.client(20L * 60).newCall(network.request(url.toString(),cookie).build())
                .execute().use { response ->
                    if (response.code in listOf(401,403)) throw Unauthorized()
                    if (response.code in listOf(404,410,415)) throw Changed()
                    if (response.code != 200 || response.header("Content-Range") != null)
                        throw IOException("original_unavailable")
                    val encoding = response.header("Content-Encoding")
                    if (encoding != null && !encoding.equals("identity",true)) throw Changed()
                    val mime = response.header("Content-Type")?.substringBefore(';')?.trim()?.lowercase()
                    if (mime != media.mime) throw Changed()
                    val body = response.body ?: throw IOException("original_missing")
                    if (body.contentLength() >= 0 && body.contentLength() != media.bytes) throw Changed()
                    body.byteStream().use { stream ->
                        store.writeReserved(ticket,stream,
                            shouldContinue = { !isStopped && network.onWifi() },
                            revalidate = { matchesCatalog(media,binding) })
                    }
                }
            if (saved) Result.success()
            else if (runAttemptCount < 2 && !isStopped) Result.retry() else Result.failure()
        } catch (_: Unauthorized) { Result.failure() }
        catch (_: Changed) { Result.failure() }
        catch (_: Rejected) { Result.failure() }
        catch (error: CancellationException) { throw error }
        catch (_: Exception) { if (runAttemptCount < 2 && !isStopped) Result.retry() else Result.failure() }
        finally { lease?.let { store.cancel(it) } }
    }

    private fun foreground(): ForegroundInfo {
        val manager = applicationContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channel = "hn_cloud_offline_originals"
        manager.createNotificationChannel(NotificationChannel(channel,"Copias offline",NotificationManager.IMPORTANCE_LOW))
        val cancel = WorkManager.getInstance(applicationContext).createCancelPendingIntent(id)
        val notification = Notification.Builder(applicationContext,channel)
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setContentTitle("HAVANA CLOUD")
            .setContentText("Guardando original para ver sin conexión")
            .setProgress(0,0,true).setOngoing(true)
            .addAction(Notification.Action.Builder(null,"Cancelar",cancel).build()).build()
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
            ForegroundInfo(9702,notification,ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        else ForegroundInfo(9702,notification)
    }
}

/** One durable selected-original job. Enqueue from the serial trusted bridge;
 * reject a second request rather than falsely report that KEEP queued it. */
internal object NativeOriginalScheduler {
    private const val NAME = "hn_native_selected_original"
    @Synchronized
    fun enqueue(context: Context, selection: String): String? {
        if (selection.toByteArray(Charsets.UTF_8).size > 4096 ||
            NativeOriginalSelection.parseSelection(selection) == null) return null
        val network = NativeOfflineNetwork(context)
        val session = network.sessionCookie() ?: return null
        val manager = WorkManager.getInstance(context)
        if (manager.getWorkInfosForUniqueWork(NAME).get(3,TimeUnit.SECONDS).any { !it.state.isFinished }) return null
        val generation = NativePhotoStore.get(context).originals.generation()
        val work = OneTimeWorkRequestBuilder<NativeOriginalDownloadWorker>()
            .setInputData(workDataOf("selection" to selection,
                "session" to NativeOriginalSelection.fingerprint(session), "generation" to generation))
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.UNMETERED)
                .setRequiresStorageNotLow(true).build())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL,30,TimeUnit.SECONDS).build()
        manager.enqueueUniqueWork(NAME,ExistingWorkPolicy.KEEP,work).result.get(5,TimeUnit.SECONDS)
        return work.id.toString()
    }

    fun status(context: Context, job: String?): Pair<String?,String> {
        val jobs = WorkManager.getInstance(context).getWorkInfosForUniqueWork(NAME).get(3,TimeUnit.SECONDS)
        val info = if (job == null) jobs.firstOrNull { !it.state.isFinished }
            else jobs.firstOrNull { it.id.toString() == job }
        return info?.let { it.id.toString() to it.state.name } ?: (null to "IDLE")
    }

    @Synchronized
    fun cancel(context: Context) {
        NativePhotoStore.get(context).originals.cancelPending()
        WorkManager.getInstance(context).cancelUniqueWork(NAME)
    }
}
