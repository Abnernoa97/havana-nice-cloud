package com.havananice.cloud

import java.io.File
import java.io.InputStream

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
    const val DEFAULT_QUOTA_BYTES = 2L * 1024 * 1024 * 1024
    const val FREE_RESERVE_BYTES = 128L * 1024 * 1024
    private const val MIB = 1024L * 1024
    fun validQuota(bytes: Long): Boolean = bytes in setOf(32 * MIB, 64 * MIB, PILOT_BYTES,
        512 * MIB, DEFAULT_QUOTA_BYTES, 5L * 1024 * MIB, 10L * 1024 * MIB)

    /** Admission counts both physical files and reservations, without overflow.
     * User limits can restrict the pilot but cannot raise its hard ceiling.
     */
    fun fitsCapacity(used: Long, free: Long, reserved: Long, incoming: Long,
                     quota: Long = DEFAULT_QUOTA_BYTES, stagingBytes: Long = 0): Boolean {
        if (!validQuota(quota) || incoming !in 1..MAX_IMAGE_BYTES || used < 0 || free < 0 ||
            reserved !in 0..quota || used > quota || stagingBytes !in 0..incoming) return false
        if (reserved > quota - used) return false
        return incoming <= quota - used - reserved &&
            free >= FREE_RESERVE_BYTES + reserved + incoming + stagingBytes
    }

    private val filePattern = Regex("[a-f0-9-]{36}\\.photo")
    private val tempPattern = Regex("[a-f0-9-]{36}\\.tmp")
    private const val ORPHAN_GRACE_MS = 24L * 60 * 60 * 1000

    /** Only abandoned temporary writes may be reclaimed under storage pressure.
     * A missing receipt does not prove a finalized photo is disposable: keep it
     * available for index recovery. Caller serializes this with imports.
     */
    fun reclaimOrphans(root: File, referenced: Set<String>, now: Long): Int {
        var removed = 0
        for (file in root.listFiles() ?: return 0) {
            if (removed >= 32) break
            if (file.name in referenced || !tempPattern.matches(file.name)) continue
            if (!file.isFile || java.nio.file.Files.isSymbolicLink(file.toPath()) ||
                file.canonicalFile.parentFile != root.canonicalFile) continue
            val modified = file.lastModified()
            if (modified <= 0 || modified > now - ORPHAN_GRACE_MS) continue
            if (file.delete()) removed++
        }
        return removed
    }

    // Both the UI snapshot and admission gate count the same physical files,
    // including crash remnants. A failed directory listing is not zero usage.
    fun physicalBytes(root: File): Long? =
        if (!root.exists()) 0L else root.listFiles()?.filter { it.isFile }?.sumOf { it.length() }

    /** Only the inventory may call this, after removing its authorization receipts. */
    fun clearPrivateBodies(root: File): Boolean {
        val files = root.listFiles() ?: return !root.exists()
        var success = true
        for (file in files) {
            if (!file.isFile || file.canonicalFile.parentFile != root.canonicalFile || !file.delete()) success = false
        }
        return success
    }

    private val photoMimeTypes = setOf("image/jpeg", "image/png", "image/webp", "image/gif",
        "image/heic", "image/heif", "image/avif", "image/bmp")

    fun validMetadata(mime: String, bytes: Long, sha: String): Boolean =
        mime in photoMimeTypes && bytes in 1..MAX_IMAGE_BYTES && NativeOfflineFiles.validDigest(sha)

    fun sha256(bytes: ByteArray): String = NativeOfflineFiles.sha256(bytes)

    fun resolve(root: File, name: String): File? {
        if (!filePattern.matches(name)) return null
        val file = File(root, name)
        return file.takeIf {
            !java.nio.file.Files.isSymbolicLink(it.toPath()) &&
                it.canonicalFile.parentFile == root.canonicalFile
        }
    }

    fun verify(file: File, bytes: Long, sha: String): Boolean =
        NativeOfflineFiles.verify(file, bytes, sha, MAX_IMAGE_BYTES)

    fun verifiedFile(root: File, fileName: String, mime: String, bytes: Long, sha: String): File? {
        if (!validMetadata(mime, bytes, sha)) return null
        val file = resolve(root, fileName) ?: return null
        if (!verify(file, bytes, sha)) return null
        return file
    }

    /** Verify the exact delivered bytes in one bounded read. The small
     * display path must not hash one stream and then reopen another. */
    fun readVerifiedSmall(root: File, fileName: String, mime: String, bytes: Long, sha: String): ByteArray? = runCatching {
        if (!validMetadata(mime, bytes, sha) || bytes > 131072L) return null
        val file = resolve(root,fileName) ?: return null
        if(!file.isFile || file.length()!=bytes)return null
        val body=ByteArray(bytes.toInt())
        file.inputStream().use{ input ->
            var offset=0
            while(offset<body.size){
                val count=input.read(body,offset,body.size-offset)
                check(count>0);offset+=count
            }
            check(input.read()==-1)
        }
        if(sha256(body)!=sha)return null
        body
    }.getOrNull()

    /** Retain exact photo format, limit, and mandatory source digest. */
    fun writeVerified(root: File, source: InputStream, bytes: Long, sha: String): File? =
        NativeOfflineFiles.writeVerified(root, source, bytes, sha, MAX_IMAGE_BYTES,
            NativeOfflineFiles.Kind.PHOTO)?.file
}

/** Run-scoped physical accounting; caller holds the one NativePhotoStore
 * monitor across scan, admission and mutation. Never persist or infer bytes
 * from receipts. Reconcile periodically and after any uncertain mutation.
 * Outside a native queue run, retain the original full physical scan. */
internal class NativePhotoPhysicalBudget(private val scan:()->Long?) {
    private var active=false
    private var known:Long?=null
    private var checks=0
    fun begin(){check(!active);active=true;invalidate()}
    fun end(){active=false;invalidate()}
    fun invalidate(){known=null;checks=0}
    fun used():Long? {
        if(!active || known==null || checks>=128){
            val bytes=scan()?.takeIf{it>=0}
            known=if(active)bytes else null
            checks=0
            return bytes
        }
        checks++
        return known
    }
    /** Only after an exact newly-created, verified body is published. An
     * uncertain write/deletion must invalidate instead of assuming zero. */
    fun added(bytes:Long) {
        val previous=known?:return
        if(bytes<=0||previous>Long.MAX_VALUE-bytes){invalidate();return}
        known=previous+bytes
    }
}
