package com.havananice.cloud

import android.content.Context
import android.net.Uri
import kotlinx.coroutines.CancellationException
import java.io.FileInputStream
import java.io.FileNotFoundException
import java.security.MessageDigest

/** Reads only the user's existing SAF grant; bounded memory and no local duplicate. */
internal class NativeDrimeSource(private val context: Context, private val item: QueueItem, private val stopped: () -> Boolean) {
    private val uri = Uri.parse(item.uri)

    private fun checkActive() { if (stopped() || Thread.currentThread().isInterrupted) throw CancellationException("Subida interrumpida.") }

    private fun <T> read(block: (FileInputStream) -> T): T {
        val fd = try { context.contentResolver.openFileDescriptor(uri, "r") }
        catch (e: FileNotFoundException) { throw UploadSourceUnavailable("Archivo no disponible.", e) }
        catch (e: SecurityException) { throw UploadSourceUnavailable("Permiso de lectura no disponible.", e) }
            ?: throw UploadSourceUnavailable("Archivo no disponible.")
        return fd.use { FileInputStream(it.fileDescriptor).use(block) }
    }

    fun checksum(): String = read { input ->
        val digest = MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(256 * 1024)
        var count = 0L
        while (true) {
            checkActive()
            val n = input.read(buffer)
            if (n < 0) break
            if (n == 0) continue
            count += n
            if (count > item.size) throw UploadSourceUnavailable("El archivo cambió de tamaño.")
            digest.update(buffer, 0, n)
        }
        if (count != item.size) throw UploadSourceUnavailable("El archivo cambió de tamaño.")
        hex(digest.digest())
    }

    fun part(number: Int): ByteArray = read { input ->
        input.channel.position((number - 1L) * NativeDrimePolicy.PART_BYTES)
        val bytes = ByteArray(NativeDrimePolicy.partLength(item.size, number))
        var offset = 0
        while (offset < bytes.size) {
            checkActive()
            val n = input.read(bytes, offset, bytes.size - offset)
            if (n <= 0) throw UploadSourceUnavailable("El archivo está incompleto.")
            offset += n
        }
        bytes
    }

    companion object {
        private fun hex(bytes: ByteArray) = bytes.joinToString("") { "%02x".format(it.toInt() and 255) }
        fun checksum(bytes: ByteArray) = hex(MessageDigest.getInstance("SHA-256").digest(bytes))
    }
}
