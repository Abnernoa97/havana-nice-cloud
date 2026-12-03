package com.havananice.cloud

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import java.net.HttpURLConnection
import java.net.URL

/** Poster network/decode only. Activity retains thread and current-item/first-frame guard. */
internal object NativeVideoPoster {
    fun read(url: String, mediaCookie: String): Bitmap? {
        val safeUrl = NativeUrlPolicy.mediaUrl(url, thumbnail = true) ?: return null
        val connection = (URL(safeUrl).openConnection() as HttpURLConnection).apply {
            instanceFollowRedirects = false
            connectTimeout = 10_000
            readTimeout = 15_000
            setRequestProperty("User-Agent", "HAVANA NICE CLOUD Android")
            setRequestProperty("Accept-Encoding", "identity")
            if (mediaCookie.isNotBlank()) setRequestProperty("Cookie", mediaCookie)
        }

        return try {
            if (connection.responseCode !in 200..299) null
            else connection.inputStream.use { BitmapFactory.decodeStream(it) }
        } finally {
            connection.disconnect()
        }
    }
}
