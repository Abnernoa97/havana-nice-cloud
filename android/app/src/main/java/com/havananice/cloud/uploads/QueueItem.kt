package com.havananice.cloud

import org.json.JSONObject

data class QueueItem(
    val id: String,
    val batchId: String,
    val order: Int,
    val batchTotal: Int,
    val uri: String,
    val name: String,
    val size: Long,
    val mimeType: String,
    val folderKey: String?,
    val folderName: String,
    val state: String = "QUEUED",
    val uploadedBytes: Long = 0L,
    val sessionUrl: String? = null,
    val accountId: String? = null,
    val accountEmail: String? = null,
    val accountDisplayName: String? = null,
    val remoteId: String? = null,
    val remoteName: String? = null,
    val remoteSize: Long? = null,
    val remoteMimeType: String? = null,
    val error: String? = null,
    val retryCount: Int = 0,
    val category: String = "gallery",
    val nativeUploadKey: String? = null,
    val finalChunkUncertain: Boolean = false,
    // Legacy queue items always remain Google; only newly enqueued gallery items are auto.
    val storageProvider: String = "google",
    val drimeSha256: String? = null,
    val drimeDirectV2: Boolean = false,
    val drimeDirectPartBytes: Long = 5L*1024*1024,
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("id", id)
        put("batchId", batchId)
        put("order", order)
        put("batchTotal", batchTotal)
        put("uri", uri)
        put("name", name)
        put("size", size)
        put("mimeType", mimeType)
        put("folderKey", folderKey)
        put("folderName", folderName)
        put("state", state)
        put("uploadedBytes", uploadedBytes)
        put("sessionUrl", sessionUrl)
        put("accountId", accountId)
        put("accountEmail", accountEmail)
        put("accountDisplayName", accountDisplayName)
        put("remoteId", remoteId)
        put("remoteName", remoteName)
        put("remoteSize", remoteSize)
        put("remoteMimeType", remoteMimeType)
        put("error", error)
        put("retryCount", retryCount)
        put("category", category)
        put("nativeUploadKey", nativeUploadKey)
        put("finalChunkUncertain", finalChunkUncertain)
        put("storageProvider", storageProvider)
        put("drimeSha256", drimeSha256)
        put("drimeDirectV2", drimeDirectV2)
        put("drimeDirectPartBytes", drimeDirectPartBytes)
    }

    companion object {
        fun fromJson(json: JSONObject): QueueItem = QueueItem(
            id = json.getString("id"),
            batchId = json.getString("batchId"),
            order = json.getInt("order"),
            batchTotal = json.getInt("batchTotal"),
            uri = json.getString("uri"),
            name = json.getString("name"),
            size = json.getLong("size"),
            mimeType = json.optString("mimeType", "application/octet-stream"),
            folderKey = json.optString("folderKey").takeIf { it.isNotBlank() && it != "null" },
            folderName = json.optString("folderName", "RAÍZ"),
            state = json.optString("state", "QUEUED"),
            uploadedBytes = json.optLong("uploadedBytes", 0L),
            sessionUrl = json.optString("sessionUrl").takeIf { it.isNotBlank() && it != "null" },
            accountId = json.optString("accountId").takeIf { it.isNotBlank() && it != "null" },
            accountEmail = json.optString("accountEmail").takeIf { it.isNotBlank() && it != "null" },
            accountDisplayName = json.optString("accountDisplayName").takeIf { it.isNotBlank() && it != "null" },
            remoteId = json.optString("remoteId").takeIf { it.isNotBlank() && it != "null" },
            remoteName = json.optString("remoteName").takeIf { it.isNotBlank() && it != "null" },
            remoteSize = if (json.has("remoteSize") && !json.isNull("remoteSize")) json.optLong("remoteSize") else null,
            remoteMimeType = json.optString("remoteMimeType").takeIf { it.isNotBlank() && it != "null" },
            error = json.optString("error").takeIf { it.isNotBlank() && it != "null" },
            retryCount = json.optInt("retryCount", 0).coerceAtLeast(0),
            category = if (json.optString("category") == "audio") "audio" else "gallery",
            nativeUploadKey = json.optString("nativeUploadKey").takeIf { it.isNotBlank() && it != "null" },
            storageProvider = when (json.optString("storageProvider", "google")) {
                "drime" -> "drime"
                "auto" -> if (json.optString("category") != "audio" &&
                    json.optString("sessionUrl").let { it.isBlank() || it == "null" } &&
                    json.optString("accountId").let { it.isBlank() || it == "null" } &&
                    json.optString("remoteId").let { it.isBlank() || it == "null" }) "auto" else "google"
                else -> "google"
            },
            drimeDirectV2 = json.optBoolean("drimeDirectV2", false),
            drimeDirectPartBytes = json.optLong("drimeDirectPartBytes", 5L*1024*1024),
            drimeSha256 = json.optString("drimeSha256").takeIf { it.matches(Regex("[a-f0-9]{64}")) },
            // A legacy AUDIO session may have lost its final response before upgrade.
            finalChunkUncertain = json.optBoolean("finalChunkUncertain",
                json.optString("category") == "audio" && json.optString("sessionUrl").let { it.isNotBlank() && it != "null" }),
        )
    }
}
