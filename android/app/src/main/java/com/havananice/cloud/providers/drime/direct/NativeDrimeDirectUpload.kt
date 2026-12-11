package com.havananice.cloud

import android.content.Context
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.security.SecureRandom
import java.util.UUID

// Secret is not a queue field, never appears in UI/JSON, and is not backed up.
// Creation happens BEFORE persisting the direct intent and before network IO.
internal class DirectUploadProof(private val directory: File, private val id: String) {
    init { require(UUID.fromString(id).toString() == id) }
    private val target = File(directory, "owner-$id")
    fun readOrCreate(allowCreate: Boolean): String {
        if (!target.exists()) {
            if (!allowCreate) throw IOException("Drime: recuperación pendiente; identificación local no disponible.")
            if (!directory.isDirectory && !directory.mkdirs() && !directory.isDirectory)
                throw IOException("Drime: no se pudo guardar la identificación.")
            // Atomic exclusive creation. A truncated record after a crash
            // fails closed and is never overwritten with a different owner.
            if (target.createNewFile()) {
                val secret = ByteArray(32).also { SecureRandom().nextBytes(it) }
                    .joinToString("") { "%02x".format(it.toInt() and 255) }
                FileOutputStream(target).use { out -> out.write(secret.toByteArray(Charsets.US_ASCII)); out.fd.sync() }
            }
        }
        if (!target.isFile || target.length() != 64L)
            throw IOException("Drime: recuperación pendiente; identificación local incompleta.")
        return target.readText(Charsets.US_ASCII).also {
            if (!Regex("[a-f0-9]{64}").matches(it))
                throw IOException("Drime: recuperación pendiente; identificación local inválida.")
        }
    }
}

/** Direct-v2 uses the existing scheduling owner and queue. No migration of v1
 * or Drive sessions, no alternate destination once the intent is durable.
 */
internal class NativeDrimeDirectUpload(private val context: Context) {
    fun upload(original: QueueItem, cookie: String, persist: (QueueItem) -> Unit,
               progress: () -> Unit, stopped: () -> Boolean): QueueItem {
        val first = !original.drimeDirectV2
        if (first) require(eligible(original))
        else require(original.storageProvider == "drime")
        val partBytes = if (first) preferredPartBytes(original.size) else original.drimeDirectPartBytes
        val g = NativeDrimeDirectGeometry(original.size, partBytes)
        val proof = DirectUploadProof(File(context.noBackupFilesDir, "drime-direct-owners"), original.id)
            .readOrCreate(first)
        val hash = if (first) NativeDrimeSource(context, original, stopped).checksum()
            else original.drimeSha256 ?: throw IOException("Drime: recuperación pendiente; firma del archivo no disponible.")
        var item = original.copy(storageProvider = "drime", drimeDirectV2 = true, drimeSha256 = hash, drimeDirectPartBytes = partBytes)
        // Durable queue ownership BEFORE the very first request that could
        // create a provider session. Even a lost reply must remain direct-v2.
        persist(item); progress()
        val api = NativeDrimeDirectApi(cookie, proof, item.id, hash, g)
        val receipt = if (!item.remoteId.isNullOrBlank()) {
            // Queue receipt persisted, but markDone may have been interrupted.
            // Read the same final receipt, never start a new transfer.
            api.finish().also { r ->
                require(r.id == item.id && r.size == item.size && r.sha256 == hash &&
                    r.remoteId == item.remoteId && r.privateEntry && r.exactObject && r.verified && r.catalogued)
            }
        } else {
            if (stopped()) throw IOException("Drime: transferencia interrumpida.")
            api.begin(item)
            newNativeDrimeDirectEngine(context, item, g, hash, api, stopped, progress = { bytes ->
                if (bytes < item.uploadedBytes || bytes > item.size)
                    throw IOException("Drime: recuperación pendiente; progreso remoto no confirmado.")
                if (bytes != item.uploadedBytes) {
                    item = item.copy(uploadedBytes = bytes, error = null)
                    persist(item); progress()
                }
            }, liveProgress = { bytes ->
                UploadStore.reportInFlight(original.id, bytes)
                progress()
            }).run()
        }
        item = item.copy(uploadedBytes = item.size, remoteId = receipt.remoteId, accountId = "drime:primary",
            accountEmail = "Drime Cloud", remoteName = item.name, remoteSize = item.size,
            remoteMimeType = item.mimeType, error = null)
        persist(item); progress()
        return item
    }
    companion object {
        // Choose once at admission; never recompute geometry on resume.
        // Prefer the already supported 5 MiB geometry for everyday files.
        // Above 1 GiB retain 64 MiB to bound list size and control traffic.
        // A previously pinned upload never changes its geometry.
        fun preferredPartBytes(size: Long): Long = if (size > 1024L*1024*1024) 64L*1024*1024 else NativeDrimePolicy.PART_BYTES.toLong()
        const val MAX_NEW_BYTES = 10_000_000_000L
        const val VERIFIED_PILOT_BYTES = MAX_NEW_BYTES
        // The 10 GB ceiling passed the live provider and independent digest.
        // Existing sessions are never resized.
        fun eligible(item: QueueItem): Boolean = item.storageProvider == "auto" &&
            !item.drimeDirectV2 && item.drimeSha256.isNullOrBlank() && item.uploadedBytes == 0L &&
            !item.finalChunkUncertain && item.sessionUrl.isNullOrBlank() && item.nativeUploadKey.isNullOrBlank() &&
            item.accountId.isNullOrBlank() && item.remoteId.isNullOrBlank() &&
            item.size in 1L..minOf(MAX_NEW_BYTES, VERIFIED_PILOT_BYTES) &&
            NativeDrimePolicy.eligible(item.category, item.name, item.size, item.mimeType, item.folderKey, item.folderName)
    }
}
