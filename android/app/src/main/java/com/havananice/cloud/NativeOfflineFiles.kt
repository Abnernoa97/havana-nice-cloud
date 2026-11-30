package com.havananice.cloud

import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStream
import java.security.MessageDigest
import java.util.UUID

/** Byte-level primitives only. The inventory owner supplies authorization,
 * quota, expected revision/size and destination; no network or DB access here. */
internal object NativeOfflineFiles {
    enum class Kind(val extension: String) { PHOTO("photo"), VIDEO("video"), AUDIO("audio") }
    data class VerifiedCopy(val file: File, val sha: String)
    private val digestPattern = Regex("[a-f0-9]{64}")
    fun validDigest(sha: String): Boolean = digestPattern.matches(sha)
    private fun hex(bytes: ByteArray): String = bytes.joinToString("") { "%02x".format(it.toInt() and 255) }
    fun sha256(bytes: ByteArray): String = hex(MessageDigest.getInstance("SHA-256").digest(bytes))

    fun verify(file: File, bytes: Long, sha: String, maxBytes: Long,
               shouldContinue: () -> Boolean = { true }): Boolean = runCatching {
        if (!file.isFile || java.nio.file.Files.isSymbolicLink(file.toPath()) ||
            file.length() != bytes || bytes !in 1..maxBytes || !validDigest(sha)) return@runCatching false
        val digest = MessageDigest.getInstance("SHA-256")
        FileInputStream(file).use { input ->
            val buffer = ByteArray(64 * 1024)
            var remaining = bytes
            while (true) {
                check(shouldContinue())
                val read = input.read(buffer)
                if (read < 0) break
                check(read > 0 && read.toLong() <= remaining)
                remaining -= read
                digest.update(buffer, 0, read)
            }
            check(remaining == 0L)
        }
        shouldContinue() && hex(digest.digest()) == sha
    }.getOrDefault(false)

    /** Stream with bounded memory, sync, verify persisted bytes and publish by
     * same-directory rename. With no source digest, hash identifies the local
     * copy only; the inventory must independently authenticate source/revision.
     * Caller owns input and must commit its receipt after success. */
    fun writeVerified(root: File, source: InputStream, bytes: Long, expectedSha: String?,
                      maxBytes: Long, kind: Kind,
                      shouldContinue: () -> Boolean = { true }): VerifiedCopy? {
        if (bytes !in 1..maxBytes || (expectedSha != null && !validDigest(expectedSha))) return null
        val token = UUID.randomUUID().toString()
        val temp = File(root, "$token.tmp")
        val final = File(root, "$token.${kind.extension}")
        try {
            check(shouldContinue() && (root.isDirectory || root.mkdirs()))
            check(temp.createNewFile())
            val digest = MessageDigest.getInstance("SHA-256")
            FileOutputStream(temp).use { output ->
                val buffer = ByteArray(64 * 1024)
                var remaining = bytes
                while (true) {
                    check(shouldContinue())
                    val read = source.read(buffer)
                    if (read < 0) break
                    check(read > 0 && read.toLong() <= remaining)
                    remaining -= read
                    output.write(buffer, 0, read)
                    digest.update(buffer, 0, read)
                }
                check(remaining == 0L)
                output.fd.sync()
            }
            val sha = hex(digest.digest())
            check(expectedSha == null || expectedSha == sha)
            check(verify(temp, bytes, sha, maxBytes, shouldContinue))
            check(shouldContinue() && !final.exists() && temp.renameTo(final))
            return VerifiedCopy(final, sha)
        } catch (_: Exception) {
            return null
        } finally {
            if (temp.exists()) temp.delete()
        }
    }
}
