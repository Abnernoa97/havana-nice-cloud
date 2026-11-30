package com.havananice.cloud

import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStream
import java.security.MessageDigest
import java.util.UUID

/** Only display-size photo copies, never original video/audio. */
internal data class NativePhotoIdentity(
    val accountId: String, val mediaKey: String, val revision: String, val kind: String,
) {
    fun valid(): Boolean = kind in setOf("thumbnail", "preview") &&
        listOf(accountId, mediaKey, revision).all { value ->
            value.isNotBlank() && value.length <= 512 && value.none { it.isISOControl() }
        }
    fun storageId(): String {
        require(valid())
        // Length-prefix fields so separators cannot alias identities.
        val canonical = listOf(accountId, mediaKey, revision, kind)
            .joinToString("") { it.length.toString() + ":" + it }
        return NativePhotoFiles.sha256(canonical.toByteArray(Charsets.UTF_8))
    }
}

internal object NativePhotoFiles {
    const val MAX_IMAGE_BYTES = 15L * 1024 * 1024
    const val MAX_BRIDGE_BYTES = 1024L * 1024
    const val PILOT_BYTES = 128L * 1024 * 1024
    const val FREE_RESERVE_BYTES = 128L * 1024 * 1024
    private const val MIB = 1024L * 1024
    fun validQuota(bytes: Long): Boolean = bytes in setOf(32 * MIB, 64 * MIB, PILOT_BYTES)

    /** Admission counts both physical files and reservations, without overflow.
     * User limits can restrict the pilot but cannot raise its hard ceiling.
     */
    fun fitsCapacity(used: Long, free: Long, reserved: Long, incoming: Long,
                     quota: Long = PILOT_BYTES): Boolean {
        if (!validQuota(quota) || incoming !in 1..MAX_IMAGE_BYTES || used < 0 || free < 0 ||
            reserved !in 0..quota || used > quota) return false
        if (reserved > quota - used) return false
        return incoming <= quota - used - reserved &&
            free >= FREE_RESERVE_BYTES + reserved + incoming
    }

    private val digestPattern = Regex("[a-f0-9]{64}")
    private val filePattern = Regex("[a-f0-9-]{36}\\.photo")
    private val tempPattern = Regex("[a-f0-9-]{36}\\.tmp")
    private const val ORPHAN_GRACE_MS = 24L * 60 * 60 * 1000

    /** Only known private files, unreferenced by a successfully read inventory.
     * Keep fresh crash remnants for a day and never follow symbolic links.
     * Caller serializes this with imports and receipt writes.
     */
    fun reclaimOrphans(root: File, referenced: Set<String>, now: Long): Int {
        var removed = 0
        for (file in root.listFiles() ?: return 0) {
            if (removed >= 32) break
            if (file.name in referenced ||
                (!filePattern.matches(file.name) && !tempPattern.matches(file.name))) continue
            if (!file.isFile || java.nio.file.Files.isSymbolicLink(file.toPath()) ||
                file.canonicalFile.parentFile != root.canonicalFile) continue
            val modified = file.lastModified()
            if (modified <= 0 || modified > now - ORPHAN_GRACE_MS) continue
            if (file.delete()) removed++
        }
        return removed
    }

    private val photoMimeTypes = setOf("image/jpeg", "image/png", "image/webp", "image/gif",
        "image/heic", "image/heif", "image/avif", "image/bmp")

    fun validMetadata(mime: String, bytes: Long, sha: String): Boolean =
        mime in photoMimeTypes && bytes in 1..MAX_IMAGE_BYTES && digestPattern.matches(sha)

    fun sha256(bytes: ByteArray): String =
        hex(MessageDigest.getInstance("SHA-256").digest(bytes))

    private fun hex(bytes: ByteArray): String = bytes.joinToString("") { "%02x".format(it.toInt() and 255) }

    fun resolve(root: File, name: String): File? {
        if (!filePattern.matches(name)) return null
        val file = File(root, name)
        return file.takeIf {
            !java.nio.file.Files.isSymbolicLink(it.toPath()) &&
                it.canonicalFile.parentFile == root.canonicalFile
        }
    }

    fun verify(file: File, bytes: Long, sha: String): Boolean = runCatching {
        if (!file.isFile || file.length() != bytes || bytes !in 1..MAX_IMAGE_BYTES ||
            !digestPattern.matches(sha)) return@runCatching false
        val digest = MessageDigest.getInstance("SHA-256")
        FileInputStream(file).use { input ->
            val buffer = ByteArray(64 * 1024)
            while (true) {
                val read = input.read(buffer)
                if (read < 0) break
                digest.update(buffer, 0, read)
            }
        }
        hex(digest.digest()) == sha
    }.getOrDefault(false)

    /** Publish by same-volume rename only after byte and digest verification.
     * The database owner commits the receipt afterwards.
     */
    fun writeVerified(root: File, source: InputStream, bytes: Long, sha: String): File? {
        if (bytes !in 1..MAX_IMAGE_BYTES || !digestPattern.matches(sha)) return null
        val token = UUID.randomUUID().toString()
        val temp = File(root, "$token.tmp")
        val final = File(root, "$token.photo")
        try {
            check(root.isDirectory || root.mkdirs())
            FileOutputStream(temp).use { output ->
                val buffer = ByteArray(64 * 1024)
                var total = 0L
                while (true) {
                    val read = source.read(buffer)
                    if (read < 0) break
                    if (read == 0) error("Empty stream read")
                    total += read
                    check(total <= bytes)
                    output.write(buffer, 0, read)
                }
                check(total == bytes)
                output.fd.sync()
            }
            check(verify(temp, bytes, sha))
            check(!final.exists() && temp.renameTo(final))
            return final
        } catch (_: Exception) {
            return null
        } finally {
            if (temp.exists()) temp.delete()
        }
    }
}
