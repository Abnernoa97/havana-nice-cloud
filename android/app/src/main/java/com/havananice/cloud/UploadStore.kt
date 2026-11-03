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
    private const val LAST_PROGRESS_AT = "last_progress_at"

    @Synchronized
    fun enqueueBatch(
        context: Context,
        uris: List<Uri>,
        folderKey: String?,
        folderName: String,
    ): Int {
        if (uris.isEmpty()) return 0

        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val currentQueue = readAll(context)
        val existing = if (currentQueue.any { it.state != "DONE" }) {
            // Keep the whole active queue, including already-finished items, so adding
            // another batch extends the same visible FIFO queue instead of resetting it.
            currentQueue.toMutableList()
        } else {
            mutableListOf()
        }

        val batchId = UUID.randomUUID().toString()
        val total = uris.size

        uris.forEachIndexed { index, uri ->
            val metadata = metadata(context, uri)
            if (metadata.second <= 0L) return@forEachIndexed

            existing += QueueItem(
                id = UUID.randomUUID().toString(),
                batchId = batchId,
                order = index,
                batchTotal = total,
                uri = uri.toString(),
                name = metadata.first,
                size = metadata.second,
                mimeType = resolvedMimeType(context.contentResolver.getType(uri), metadata.first),
                folderKey = folderKey,
                folderName = folderName.ifBlank { "RAÍZ" },
            )
        }

        writeAll(context, existing)
        prefs.edit()
            .putString(ACTIVE_BATCH, batchId)
            .putLong(LAST_PROGRESS_AT, System.currentTimeMillis())
            .apply()
        return existing.count { it.batchId == batchId }
    }

    @Synchronized
    fun readAll(context: Context): MutableList<QueueItem> {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val raw = prefs.getString(QUEUE, null) ?: return mutableListOf()

        return runCatching {
            val array = JSONArray(raw)
            MutableList(array.length()) { index ->
                QueueItem.fromJson(array.getJSONObject(index))
            }
        }.getOrDefault(mutableListOf())
    }

    @Synchronized
    fun pending(context: Context): List<QueueItem> =
        readAll(context).filter { it.state != "DONE" }

    @Synchronized
    fun update(context: Context, updated: QueueItem) {
        val all = readAll(context)
        val index = all.indexOfFirst { it.id == updated.id }
        if (index >= 0) {
            val progressed = updated.uploadedBytes > all[index].uploadedBytes ||
                (updated.state == "UPLOADING" && all[index].state != "UPLOADING")
            all[index] = updated
            writeAll(context, all)
            if (progressed) context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().putLong(LAST_PROGRESS_AT, System.currentTimeMillis()).apply()
        }
    }

    @Synchronized
    fun markDone(context: Context, id: String) {
        val all = readAll(context)
        val index = all.indexOfFirst { it.id == id }
        if (index >= 0) {
            val item = all[index]
            all[index] = item.copy(
                state = "DONE",
                uploadedBytes = item.size,
                error = null,
            )
            writeAll(context, all)
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().putLong(LAST_PROGRESS_AT, System.currentTimeMillis()).apply()
        }
    }

    @Synchronized
    fun status(context: Context): JSONObject {
        val queue = readAll(context)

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

        val pendingIndex = queue.indexOfFirst { it.state != "DONE" }
        val completed = pendingIndex < 0
        val pending = if (completed) null else queue[pendingIndex]
        val totalBytes = queue.sumOf { it.size }.coerceAtLeast(1L)
        val sentBytes = queue.sumOf { it.uploadedBytes.coerceIn(0L, it.size) }
        val percent = ((sentBytes * 100L) / totalBytes).toInt().coerceIn(0, 100)
        val current = if (completed) queue.size else pendingIndex + 1
        val error = pending?.error
        val progressTime = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getLong(LAST_PROGRESS_AT, System.currentTimeMillis())

        return JSONObject()
            .put("active", !completed)
            .put("total", queue.size)
            .put("current", current)
            .put("percent", if (completed) 100 else percent)
            .put("sentBytes", if (completed) totalBytes else sentBytes)
            .put("totalBytes", totalBytes)
            .put("lastProgressAt", progressTime)
            .put(
                "text",
                if (completed) {
                    "${queue.size} archivo${if (queue.size == 1) "" else "s"} subido${if (queue.size == 1) "" else "s"}"
                } else {
                    "Subiendo $current de ${queue.size} · ${percent}%"
                },
            )
            .put("completed", completed)
            .put("error", error)
    }

    @Synchronized
    fun clearCompletedBatches(context: Context) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val activeBatch = prefs.getString(ACTIVE_BATCH, null)
        val kept = readAll(context).filter { it.batchId == activeBatch || it.state != "DONE" }
        writeAll(context, kept)
    }

    private fun writeAll(context: Context, items: List<QueueItem>) {
        val array = JSONArray()
        items.forEach { array.put(it.toJson()) }
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(QUEUE, array.toString())
            .apply()
    }

    // Do not transcode or rewrite bytes. Only resolve providers that report generic MIME.
    private fun resolvedMimeType(provided: String?, name: String): String {
        if (!provided.isNullOrBlank() && provided != "application/octet-stream") return provided
        return when (name.substringAfterLast('.', "").lowercase()) {
            "mp3" -> "audio/mpeg"
            "wav" -> "audio/wav"
            "m4a" -> "audio/mp4"
            "aac" -> "audio/aac"
            "flac" -> "audio/flac"
            "ogg", "oga" -> "audio/ogg"
            "opus" -> "audio/opus"
            "aif", "aiff" -> "audio/aiff"
            else -> provided ?: "application/octet-stream"
        }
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
