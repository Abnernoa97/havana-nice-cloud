package com.havananice.cloud

import android.content.Context
import android.net.Uri
import okhttp3.MediaType
import okhttp3.RequestBody
import okio.BufferedSink
import java.io.FileInputStream
import java.io.FileNotFoundException
import java.io.IOException

class UploadSourceUnavailable(message: String, cause: Throwable? = null) : IOException(message, cause)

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

    // Ambiguous network failures must be reconciled with Drive before sending again.
    override fun isOneShot(): Boolean = true

    override fun writeTo(sink: BufferedSink) {
        val descriptor = try {
            context.contentResolver.openFileDescriptor(uri, "r")
        } catch (error: FileNotFoundException) {
            throw UploadSourceUnavailable("El archivo de origen ya no está disponible.", error)
        } catch (error: SecurityException) {
            throw UploadSourceUnavailable("Se perdió el permiso de lectura del archivo.", error)
        } ?: throw UploadSourceUnavailable("No se pudo abrir el archivo seleccionado.")
        descriptor.use { descriptor ->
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

                    if (read <= 0) throw UploadSourceUnavailable("El archivo de origen cambió o está incompleto.")

                    sink.write(buffer, 0, read)
                    sent += read
                    remaining -= read
                    onProgress(sent)
                }
            }
        }
    }
}
