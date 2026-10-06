package com.havananice.cloud

import android.content.Context
import android.net.Uri
import okhttp3.MediaType
import okhttp3.RequestBody
import okio.BufferedSink
import java.io.FileInputStream

class UriChunkRequestBody(
    private val context: Context,
    private val uri: Uri,
    private val offset: Long,
    private val length: Long,
    private val mediaType: MediaType?,
    private val onProgress: (Long) -> Unit,
) : RequestBody() {
    override fun contentType(): MediaType? = mediaType

    override fun contentLength(): Long = length

    override fun writeTo(sink: BufferedSink) {
        context.contentResolver.openFileDescriptor(uri, "r")?.use { descriptor ->
            FileInputStream(descriptor.fileDescriptor).use { input ->
                input.channel.position(offset)

                val buffer = ByteArray(256 * 1024)
                var remaining = length
                var sent = 0L

                while (remaining > 0L) {
                    val read = input.read(
                        buffer,
                        0,
                        minOf(buffer.size.toLong(), remaining).toInt(),
                    )

                    if (read <= 0) break

                    sink.write(buffer, 0, read)
                    sent += read
                    remaining -= read
                    onProgress(sent)
                }
            }
        } ?: error("No se pudo abrir el archivo seleccionado.")
    }
}
