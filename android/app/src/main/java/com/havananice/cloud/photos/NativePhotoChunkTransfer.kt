package com.havananice.cloud

import android.content.Context
import android.util.Base64
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.UUID

internal class NativePhotoCapacityDenied : IllegalStateException()

/** One bounded transfer. The body stays on private disk, never in a bridge-sized byte array. */
internal class NativePhotoChunkTransfer(context: Context, private val store: NativePhotoStore,
    private val identity: NativePhotoIdentity, private val mime: String, private val bytes: Long,
    private val expectedSha: String?) {
    private val root = File(context.filesDir, "hn_native_photo_stage_v1")
    private val temp: File
    private val output: FileOutputStream
    private val digest = MessageDigest.getInstance("SHA-256")
    private var received = 0L
    private var closed = false
    var capacityDenied = false
        private set

    init {
        require(identity.valid() && bytes in 1..NativePhotoFiles.MAX_IMAGE_BYTES &&
            NativePhotoFiles.validMetadata(mime, bytes, "0".repeat(64)) &&
            (expectedSha == null || NativeOfflineFiles.validDigest(expectedSha)))
        // The existing verified importer needs one temporary final copy while
        // this staging file exists. Reserve both disk bodies before accepting.
        require(root.isDirectory || root.mkdirs())
        reclaimStale(root)
        if (!store.canFit(bytes, stagingBytes = bytes)) throw NativePhotoCapacityDenied()
        temp = File(root, UUID.randomUUID().toString() + ".tmp")
        check(temp.createNewFile())
        output = try { FileOutputStream(temp) } catch (error: Exception) {
            temp.delete()
            throw error
        }
    }

    fun append(data: String, offset: Long): Boolean = runCatching {
        check(!closed && offset == received)
        val part = Base64.decode(data, Base64.NO_WRAP)
        check(part.size in 1..65536 && received + part.size <= bytes)
        // Physical space can change after admission. Stop this staging write
        // before consuming the reserve or the remaining verified-copy budget.
        if (root.usableSpace < NativePhotoFiles.FREE_RESERVE_BYTES + 2L * bytes - received) {
            capacityDenied = true
            return@runCatching false
        }
        output.write(part)
        digest.update(part)
        received += part.size
        true
    }.getOrElse {
        if (root.usableSpace < NativePhotoFiles.FREE_RESERVE_BYTES + 2L * bytes - received)
            capacityDenied = true
        false
    }

    fun commit(): Boolean = try {
        check(!closed && received == bytes)
        output.fd.sync()
        output.close()
        closed = true
        val sha = digest.digest().joinToString("") { "%02x".format(it.toInt() and 255) }
        check(expectedSha == null || expectedSha == sha)
        temp.inputStream().use { store.importVerified(identity, mime, bytes, sha, it,
            onCapacityDenied = { capacityDenied = true }) }
    } catch (_: Exception) {
        if (root.usableSpace < NativePhotoFiles.FREE_RESERVE_BYTES + bytes) capacityDenied = true
        false
    } finally { abort() }

    fun abort() {
        if (!closed) runCatching { output.close() }
        closed = true
        temp.delete()
    }

    companion object {
        private fun reclaimStale(root: File) {
            val cutoff = System.currentTimeMillis() - 24L * 60 * 60 * 1000
            root.listFiles()?.filter { it.isFile && it.name.matches(Regex("[a-f0-9-]{36}\\.tmp")) &&
                it.lastModified() in 1..cutoff }?.take(32)?.forEach { it.delete() }
        }
        fun clearStaging(context: Context): Boolean {
            val root = File(context.filesDir, "hn_native_photo_stage_v1")
            val files = root.listFiles() ?: return !root.exists()
            var success = true
            for (file in files) {
                if (!file.isFile || !file.name.matches(Regex("[a-f0-9-]{36}\\.tmp")) || !file.delete()) success = false
            }
            return success
        }
    }
}
