package com.havananice.cloud

/** Drive resumable transfers: non-final chunks are multiples of 256 KiB.
 * Adapt only after an acknowledgement; never infer committed bytes from the socket.
 */
internal object UploadTransferPolicy {
    private const val MIB = 1024L * 1024L
    private const val MIN_CHUNK = 256L * 1024L
    private const val MAX_CHUNK = 8L * MIB

    fun googleChunkCeiling(category: String, mimeType: String, size: Long): Long =
        if (category == "gallery" && mimeType.startsWith("video/") && size >= 64L * MIB) 16L * MIB else MAX_CHUNK

    fun initialChunkSize(retryCount: Int): Long =
        if (retryCount > 0) MIN_CHUNK else 2L * MIB

    fun afterFailure(chunkSize: Long): Long = maxOf(MIN_CHUNK, chunkSize / 2L)

    fun retryableHttp(code: Int): Boolean = code == 408 || code == 429 || code in 500..599

    fun nextLength(chunkSize: Long, remaining: Long): Long {
        require(remaining > 0L)
        return minOf(chunkSize, remaining)
    }

    fun afterAcknowledgement(
        chunkSize: Long,
        elapsedMillis: Long,
        acknowledged: Long,
        requested: Long,
        ceiling: Long = MAX_CHUNK,
    ): Long {
        require(ceiling == MAX_CHUNK || ceiling == 16L * MIB)
        require(chunkSize in MIN_CHUNK..ceiling && chunkSize % MIN_CHUNK == 0L)
        require(acknowledged in 1L..requested)
        return when {
            acknowledged < requested || elapsedMillis >= 12_000L -> maxOf(MIN_CHUNK, chunkSize / 2L)
            elapsedMillis <= 2_000L -> minOf(ceiling, chunkSize * 2L)
            else -> chunkSize
        }
    }
}
