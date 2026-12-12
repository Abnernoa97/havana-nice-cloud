package com.havananice.cloud

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

object UploadStore {
    private const val PREFS = "hn_cloud_native_uploads"
    private const val QUEUE = "queue"
    private const val ACTIVE_BATCH = "active_batch"
    private const val DRIME_CANCELLED = "drime_cancelled_v1"
    // Live bytes are display-only; durable progress is acknowledged by Drive.
    private val inFlightBytes = mutableMapOf<String, Long>()
    private val queueReadCache = UploadQueueReadCache<QueueItem>()

    @Synchronized
    fun reportInFlight(id: String, bytes: Long) { inFlightBytes[id] = bytes }

    @Synchronized
    fun clearInFlight(id: String) { inFlightBytes.remove(id) }

    private fun isPending(item: QueueItem) = item.state == "QUEUED" || item.state == "UPLOADING"

    // A failed legacy Drime job can be dismissed locally by explicit user action.
    // Never abort a remote session, delete an object, cancel a running job, or
    // discard a known remote receipt. Keep its server journal for reconciliation.
    internal fun canCancelFailedLegacyDrime(item: QueueItem) =
        item.category == "gallery" && item.state == "QUEUED" &&
            item.storageProvider == "drime" && !item.drimeDirectV2 &&
            item.remoteId.isNullOrBlank() && item.sessionUrl.isNullOrBlank() &&
            item.error == "Drime: subida pendiente de confirmación. Se reanudará automáticamente."

    internal fun canCancelFailedDirectDrime(item: QueueItem) =
        item.category == "gallery" && item.state == "QUEUED" &&
            item.storageProvider == "drime" && item.drimeDirectV2 &&
            item.remoteId.isNullOrBlank() && item.sessionUrl.isNullOrBlank() &&
            item.drimeSha256?.matches(Regex("[a-f0-9]{64}")) == true &&
            !item.error.isNullOrBlank()

    private fun canCancelPending(item: QueueItem) =
        item.state == "QUEUED" && item.remoteId.isNullOrBlank() && item.sessionUrl.isNullOrBlank() &&
            (item.storageProvider != "drime" || canCancelFailedLegacyDrime(item) || canCancelFailedDirectDrime(item))

    @Synchronized
    fun enqueueBatch(
        context: Context,
        uris: List<Uri>,
        folderKey: String?,
        folderName: String,
        category: String = "gallery",
    ): Int {
        if (uris.isEmpty()) return 0

        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val currentQueue = readAll(context)
        val categoryPending = currentQueue.any { it.category == category && isPending(it) }
        // Keep the other library untouched. Each category starts a fresh summary
        // only after its own pending work has finished; one physical worker remains.
        val existing = currentQueue.filter { it.category != category || categoryPending }.toMutableList()

        val batchId = UUID.randomUUID().toString()
        val total = uris.size

        uris.forEachIndexed { index, uri ->
            val metadata = metadata(context, uri)
            if (metadata.second <= 0L) return@forEachIndexed
            val providerMime = context.contentResolver.getType(uri) ?: "application/octet-stream"
            val mime = if (category == "audio") {
                NativeAudioPolicy.canonicalMime(metadata.first, metadata.second, providerMime) ?: return@forEachIndexed
            } else providerMime

            existing += QueueItem(
                id = UUID.randomUUID().toString(),
                batchId = batchId,
                order = index,
                batchTotal = total,
                uri = uri.toString(),
                name = metadata.first,
                size = metadata.second,
                mimeType = mime,
                category = category,
                storageProvider = if (category == "gallery") "auto" else "google",
                folderKey = folderKey,
                folderName = folderName.ifBlank { "RAÍZ" },
            )
        }

        if (existing.none { it.batchId == batchId }) return 0
        writeAll(context, existing, durable = true)
        prefs.edit().putString(ACTIVE_BATCH, batchId).apply()
        return existing.count { it.batchId == batchId }
    }

    @Synchronized
    fun readAll(context: Context): MutableList<QueueItem> = NativeDrimeUploadTiming.measure("queueRead") {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val raw = prefs.getString(QUEUE, null)
        queueReadCache.read(raw) { encoded ->
            NativeDrimeUploadTiming.measure("queueDecode") {
                val array = JSONArray(encoded)
                List(array.length()) { index ->
                    QueueItem.fromJson(array.getJSONObject(index))
                }
            }
        }
    }

    @Synchronized
    fun pending(context: Context): List<QueueItem> =
        readAll(context).filter(::isPending).sortedBy { it.retryCount }

    // Same stable priority as pending().firstOrNull, without sorting the queue.
    @Synchronized
    internal fun nextPending(context: Context, attempted: Set<String>): QueueItem? =
        NativeDrimeUploadTiming.measure("queueSelect") { selectNextPendingUpload(readAll(context), attempted) }

    @Synchronized
    internal fun pendingById(context: Context, id: String): QueueItem? =
        readAll(context).asSequence().filter { it.id == id && isPending(it) }.minByOrNull { it.retryCount }

    @Synchronized
    internal fun hasPending(context: Context): Boolean = readAll(context).any(::isPending)

    @Synchronized
    fun update(context: Context, updated: QueueItem): Boolean {
        val all = readAll(context)
        val index = all.indexOfFirst { it.id == updated.id }
        if (index < 0 || !isPending(all[index])) return false
        val prior = all[index]
        // A direct-v2 intent is immutable across retry, UI and queue updates.
        // The proof lives separately in private no-backup storage.
        if (prior.drimeDirectV2 && (!updated.drimeDirectV2 || updated.storageProvider != "drime" ||
                prior.drimeSha256 != updated.drimeSha256 || prior.drimeDirectPartBytes != updated.drimeDirectPartBytes || prior.size != updated.size ||
                prior.uri != updated.uri || updated.uploadedBytes < prior.uploadedBytes ||
                (!prior.remoteId.isNullOrBlank() && updated.remoteId != prior.remoteId))) return false
        if (updated.drimeDirectV2 && updated.storageProvider != "drime") return false
        all[index] = updated
        val durable = (
            prior.sessionUrl != updated.sessionUrl || prior.nativeUploadKey != updated.nativeUploadKey ||
            prior.remoteId != updated.remoteId || prior.finalChunkUncertain != updated.finalChunkUncertain ||
            prior.state != updated.state || prior.uploadedBytes != updated.uploadedBytes ||
            prior.storageProvider != updated.storageProvider || prior.drimeSha256 != updated.drimeSha256 ||
            prior.drimeDirectV2 != updated.drimeDirectV2 || prior.drimeDirectPartBytes != updated.drimeDirectPartBytes)
        writeAll(context, all, durable = durable)
        return true
    }

    @Synchronized
    fun cancelQueued(context: Context, category: String = "gallery"): Int {
        val all = readAll(context)
        var count = 0
        val updated = all.map { item ->
            // Never discard a confirmed Drive file or a transfer currently in flight.
            if (item.category == category && canCancelPending(item)) {
                count++
                item.copy(state = "CANCELLED", error = null)
            } else item
        }
        if (count > 0) {
            val cancelledDrime = all.filter { prior ->
                prior.storageProvider == "drime" && isPending(prior) &&
                    updated.any { it.id == prior.id && it.state == "CANCELLED" }
            }
            if (cancelledDrime.isEmpty()) writeAll(context, updated, durable = true)
            else writeAll(context, updated, durable = true, cancelledDrime = cancelledDrime)
        }
        return count
    }

    @Synchronized
    fun markDone(context: Context, id: String): Boolean {
        val all = readAll(context)
        val index = all.indexOfFirst { it.id == id }
        if (index >= 0) {
            val item = all[index]
            // A late callback must not resurrect a cancelled direct job.
            // Its exact receipt and cancellation tombstone stay available.
            if (item.drimeDirectV2 && (!isPending(item) || item.remoteId.isNullOrBlank() ||
                    item.uploadedBytes != item.size)) return false
            all[index] = item.copy(
                state = "DONE",
                uploadedBytes = item.size,
                error = null,
            )
            writeAll(context, all, durable = true)
            return true
        }
        return false
    }

    @Synchronized
    fun status(context: Context): JSONObject = NativeDrimeUploadTiming.measure("queueStatus") {
        val queue = readAll(context)
        val activeCategory = queue.firstOrNull { it.state == "UPLOADING" }?.category
            ?: queue.firstOrNull(::isPending)?.category
        statusOf(queue)
            .put("activeCategory", activeCategory)
            .put("gallery", statusOf(queue.filter { it.category == "gallery" }))
            .put("audio", statusOf(queue.filter { it.category == "audio" }))
    }

    private fun statusOf(queue: List<QueueItem>): JSONObject {
        if (queue.isEmpty()) {
            return JSONObject()
                .put("active", false)
                .put("total", 0)
                .put("current", 0)
                .put("percent", 0)
                .put("sentBytes", 0L)
                .put("totalBytes", 0L)
                .put("text", "")
                .put("completed", false)
        }

        val totals = summarizeUploadStatus(queue, inFlightBytes, ::canCancelPending)
        val pending = totals.firstUploading ?: totals.firstPending
        val completed = pending == null
        val totalBytes = totals.totalBytes.coerceAtLeast(1L)
        val confirmedBytes = totals.confirmedBytes
        val sentBytes = totals.sentBytes
        val percent = ((sentBytes * 100L) / totalBytes).toInt().coerceIn(0, 100)
        val done = totals.done
        val skipped = totals.skipped
        val current = if (completed) queue.size else (done + skipped + 1).coerceAtMost(queue.size)
        val error = if (pending?.state == "UPLOADING") pending.error else
            pending?.error ?: totals.firstPendingError ?: totals.lastSkippedError

        return JSONObject()
            .put("active", !completed)
            .put("transferState", when {
                completed -> "completed"
                pending?.state == "UPLOADING" -> "transferring"
                pending?.error != null -> "waiting"
                else -> "queued"
            })
            .put("queueId", queue.first().id)
            .put("completedRemoteIds", JSONArray(totals.completedRemoteIds))
            .put("completedDrimeRemoteIds", JSONArray(totals.completedDrimeRemoteIds))
            .put("total", queue.size)
            .put("current", current)
            .put("percent", if (completed && skipped == 0) 100 else percent)
            .put("sentBytes", sentBytes)
            .put("confirmedBytes", confirmedBytes)
            .put("done", done)
            .put("skipped", skipped)
            .put("cancelable", totals.cancelable)
            .put("totalBytes", totalBytes)
            .put(
                "text",
                if (completed) {
                    "$done completados${if (skipped > 0) " · $skipped omitidos o cancelados" else ""}"
                } else {
                    "Subiendo $current de ${queue.size} · ${percent}%${if (skipped > 0) " · $skipped omitidos o cancelados" else ""}"
                },
            )
            .put("completed", completed)
            .put("error", error)
    }

    @Synchronized
    fun clearCompletedBatches(context: Context) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val activeBatch = prefs.getString(ACTIVE_BATCH, null)
        val all = readAll(context)
        val latestByCategory = all.groupBy { it.category }.mapValues { (_, items) -> items.last().batchId }
        val kept = all.filter { it.batchId == activeBatch || it.batchId == latestByCategory[it.category] || isPending(it) }
        writeAll(context, kept)
    }

    // Atomic local tombstones survive the next batch summary. They retain
    // identity for later read-only reconciliation, not media or credentials.
    private fun writeAll(context: Context, items: List<QueueItem>, durable: Boolean = false,
                         cancelledDrime: List<QueueItem> = emptyList()) {
        val encoded = NativeDrimeUploadTiming.measure("queueEncode") {
            val array = JSONArray()
            items.forEach { array.put(it.toJson()) }
            array.toString()
        }
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val editor = prefs.edit().putString(QUEUE, encoded)
        if (cancelledDrime.isNotEmpty()) {
            val tombstones = JSONObject(prefs.getString(DRIME_CANCELLED, "{}") ?: "{}")
            cancelledDrime.forEach { item ->
                tombstones.put(item.id, JSONObject().put("id", item.id)
                    .put("size", item.size).put("sha256", item.drimeSha256)
                    .put("direct", item.drimeDirectV2).put("partBytes", item.drimeDirectPartBytes)
                    .put("confirmedBytes", item.uploadedBytes).put("cancelledAt", System.currentTimeMillis()))
            }
            editor.putString(DRIME_CANCELLED, tombstones.toString())
        }
        if (durable) {
            NativeDrimeUploadTiming.measure("queueCommit") {
                check(editor.commit()) { "No se pudo guardar el estado de la subida." }
            }
        } else NativeDrimeUploadTiming.measure("queueApply") { editor.apply() }
    }

    private fun metadata(context: Context, uri: Uri): Pair<String, Long> {
        var name = "archivo"
        var size = -1L

        context.contentResolver.query(
            uri,
            arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE),
            null,
            null,
            null,
        )?.use { cursor ->
            if (cursor.moveToFirst()) {
                val nameIndex = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                val sizeIndex = cursor.getColumnIndex(OpenableColumns.SIZE)
                if (nameIndex >= 0) name = cursor.getString(nameIndex) ?: name
                if (sizeIndex >= 0 && !cursor.isNull(sizeIndex)) size = cursor.getLong(sizeIndex)
            }
        }

        if (size <= 0L) {
            size = runCatching {
                context.contentResolver.openAssetFileDescriptor(uri, "r")?.use { it.length } ?: -1L
            }.getOrDefault(-1L)
        }

        return name to size
    }
}


// Process-only read optimization. The exact persisted JSON remains authoritative.
// QueueItem contains only immutable values; callers always get their own list.
// Never seed from a proposed write, including a failed commit or a noncanonical
// item: decode the actual stored string using the existing parser on every miss.
internal class UploadQueueReadCache<T>(private val maxChars: Int = 2_000_000,
                                       private val maxItems: Int = 2_000) {
    private var encoded: String? = null
    private var snapshot: List<T>? = null

    @Synchronized
    fun read(raw: String?, decode: (String) -> List<T>): MutableList<T> {
        if (raw != null && raw == encoded) snapshot?.let { return it.toMutableList() }
        encoded = null
        snapshot = null
        if (raw == null) return mutableListOf()
        val decoded = runCatching { decode(raw) }.getOrElse { return mutableListOf() }
        if (raw.length <= maxChars && decoded.size <= maxItems) {
            encoded = raw
            snapshot = decoded.toList()
        }
        return decoded.toMutableList()
    }
}

// Keep the first encounter on ties, exactly like Kotlin's stable sortedBy.
internal fun selectNextPendingUpload(items: List<QueueItem>, attempted: Set<String>): QueueItem? {
    var best: QueueItem? = null
    for (item in items) {
        if ((item.state != "QUEUED" && item.state != "UPLOADING") || item.id in attempted) continue
        val current = best
        if (current == null || item.retryCount < current.retryCount) best = item
        if (item.retryCount == 0) break // QueueItem.fromJson clamps retries to >= 0.
    }
    return best
}


// Display-only projection, with exactly the existing state and error precedence.
// The caller holds the UploadStore monitor while reading live and durable state.
internal class UploadStatusTotals {
    var firstUploading: QueueItem? = null
    var firstPending: QueueItem? = null
    var firstPendingError: String? = null
    var lastSkippedError: String? = null
    var totalBytes = 0L
    var confirmedBytes = 0L
    var sentBytes = 0L
    var done = 0
    var skipped = 0
    var cancelable = 0
    val completedRemoteIds = mutableListOf<String>()
    val completedDrimeRemoteIds = mutableListOf<String>()
}

internal fun summarizeUploadStatus(queue: List<QueueItem>, liveBytes: Map<String, Long>,
                                   canCancel: (QueueItem) -> Boolean): UploadStatusTotals {
    val result = UploadStatusTotals()
    for (item in queue) {
        val uploading = item.state == "UPLOADING"
        val pending = uploading || item.state == "QUEUED"
        if (uploading && result.firstUploading == null) result.firstUploading = item
        if (pending && result.firstPending == null) result.firstPending = item
        if (pending && result.firstPendingError == null) result.firstPendingError = item.error
        // A last skipped item with no error must replace any earlier error.
        if (item.state == "SKIPPED") result.lastSkippedError = item.error
        result.totalBytes += item.size
        result.confirmedBytes += item.uploadedBytes.coerceIn(0L, item.size)
        val live = if (uploading) liveBytes[item.id] ?: 0L else 0L
        result.sentBytes += maxOf(item.uploadedBytes, live).coerceIn(0L, item.size)
        if (item.state == "DONE") {
            result.done++
            item.remoteId?.let { id ->
                result.completedRemoteIds.add(id)
                if (item.storageProvider == "drime") result.completedDrimeRemoteIds.add(id)
            }
        }
        if (item.state == "SKIPPED" || item.state == "CANCELLED") result.skipped++
        if (canCancel(item)) result.cancelable++
    }
    return result
}
