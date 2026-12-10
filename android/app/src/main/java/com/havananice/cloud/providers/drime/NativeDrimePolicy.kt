package com.havananice.cloud

/** Same wire geometry and immutable identity as integrations/drime/coordinator.ts. */
internal object NativeDrimePolicy {
    const val PART_BYTES = 5 * 1024 * 1024
    const val MAX_BYTES = 20_000_000_000L
    const val MAX_THUMB_BYTES = 128 * 1024

    fun eligible(category: String, name: String, size: Long, mime: String, folder: String?, event: String): Boolean =
        category == "gallery" && size in 1L..MAX_BYTES && name.length in 1..255 &&
            name.none { it == '/' || it == '\\' || it.code < 32 } &&
            Regex("\\.[a-zA-Z0-9]{1,16}$").containsMatchIn(name) &&
            Regex("^(image|video)/[A-Za-z0-9_.+-]+$").matches(mime) &&
            (folder == null || folder.length <= 256) && event.length in 1..256

    // Reconsider only a Google capacity rejection before any transfer or
    // physical identity. Never migrate active, uncertain, or registered files.
    fun canReadmitUnstartedGoogle(item: QueueItem): Boolean =
        item.storageProvider == "google" && item.uploadedBytes == 0L &&
            !item.finalChunkUncertain && item.sessionUrl.isNullOrBlank() &&
            item.nativeUploadKey.isNullOrBlank() && item.accountId.isNullOrBlank() &&
            item.remoteId.isNullOrBlank() && item.drimeSha256.isNullOrBlank() &&
            eligible(item.category, item.name, item.size, item.mimeType, item.folderKey, item.folderName)

    fun parts(size: Long): Int {
        require(size in 1L..MAX_BYTES)
        return ((size + PART_BYTES - 1L) / PART_BYTES).toInt()
    }

    fun partLength(size: Long, part: Int): Int {
        require(part in 1..parts(size))
        return minOf(PART_BYTES.toLong(), size - (part - 1L) * PART_BYTES).toInt()
    }

    // A decline is a fallback only on the first unambiguous request.
    fun canFallback(firstAdmission: Boolean, selected: Boolean?, hasJournal: Boolean, hasError: Boolean): Boolean =
        firstAdmission && selected == false && !hasJournal && !hasError

    fun allBytesAcknowledged(stage: String): Boolean =
        stage in setOf("bytes_complete", "registering", "remote_saved", "verified", "catalogued")

    fun validReceipt(key: String, provider: String, account: String, id: String, size: Long,
                     expectedSize: Long, checksum: String, expectedChecksum: String, remoteId: String): Boolean =
        key == "drime:$id" && provider == "drime" && account == "drime:primary" &&
            size == expectedSize && checksum == expectedChecksum && remoteId.matches(Regex("[1-9][0-9]*"))
}
