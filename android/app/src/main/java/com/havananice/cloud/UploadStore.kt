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

    @Synchronized
    fun enqueueBatch(
        context: Context,
        uris: List<Uri>,
        folderKey: String?,
        folderName: String,
    ): Int {
        if (uris.isEmpty()) return 0

        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val existing = readAll(context)
            .filterNot { it.state == "DONE" }
            .toMutableList()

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
                mimeType = context.contentResolver.getType(uri) ?: "application/octet-stream",
                folderKey = folderKey,
                folderName = folderName.ifBlank { "RAÍZ" },
            )
        }

        writeAll(context, existing)
        prefs.edit().putString(ACTIVE_BATCH, batchId).apply()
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
            all[index] = updated
            writeAll(context, all)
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
        }
    }

    @Synchronized
    fun status(context: Context): JSONObject {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val activeBatch = prefs.getString(ACTIVE_BATCH, null)
        val all = readAll(context)
        val batch = if (activeBatch != null) {
            all.filter { it.batchId == activeBatch }.sortedBy { it.order }
        } else {
            emptyList()
        }

        if (batch.isEmpty()) {
            return JSONObject()
                .put("active", false)
                .put("total", 0)
                .put("current", 0)
                .put("percent", 0)
                .put("text", "")
                .put("completed", false)
        }

        val totalBytes = batch.sumOf { it.size }.coerceAtLeast(1L)
        val sentBytes = batch.sumOf { it.uploadedBytes.coerceIn(0L, it.size) }
        val pending = batch.firstOrNull { it.state != "DONE" }
        val percent = ((sentBytes * 100L) / totalBytes).toInt().coerceIn(0, 100)
        val completed = pending == null
        val error = pending?.error

        return JSONObject()
            .put("active", !completed)
            .put("total", batch.size)
            .put("current", if (completed) batch.size else (pending?.order ?: 0) + 1)
            .put("percent", if (completed) 100 else percent)
            .put(
                "text",
                if (completed) {
                    "${batch.size} archivo${if (batch.size == 1) "" else "s"} subido${if (batch.size == 1) "" else "s"}"
                } else {
                    "Subiendo ${(pending?.order ?: 0) + 1} de ${batch.size} · ${percent}%"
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
