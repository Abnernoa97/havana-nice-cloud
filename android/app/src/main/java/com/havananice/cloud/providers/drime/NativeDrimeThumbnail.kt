package com.havananice.cloud

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.util.Base64
import java.io.ByteArrayOutputStream

/** The same bounded JPEG derivative accepted by the PWA coordinator. */
internal object NativeDrimeThumbnail {
    fun create(context: Context, item: QueueItem): String? = runCatching {
        val uri = Uri.parse(item.uri)
        val bitmap = if (item.mimeType.startsWith("video/")) {
            val retriever = MediaMetadataRetriever()
            try {
                retriever.setDataSource(context, uri)
                if (Build.VERSION.SDK_INT >= 27) retriever.getScaledFrameAtTime(0, MediaMetadataRetriever.OPTION_CLOSEST_SYNC, 480, 480)
                else retriever.getFrameAtTime(0, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
            } finally { retriever.release() }
        } else {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
            var sample = 1
            while (maxOf(bounds.outWidth, bounds.outHeight) / sample > 960) sample *= 2
            context.contentResolver.openInputStream(uri)?.use {
                BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample })
            }
        } ?: return@runCatching null
        try {
            for (limit in listOf(480, 320, 160)) {
                val scale = minOf(1.0, limit.toDouble() / maxOf(bitmap.width, bitmap.height))
                val scaled = Bitmap.createScaledBitmap(bitmap, maxOf(1, (bitmap.width * scale).toInt()),
                    maxOf(1, (bitmap.height * scale).toInt()), true)
                try {
                    val out = ByteArrayOutputStream()
                    if (scaled.compress(Bitmap.CompressFormat.JPEG, 72, out) && out.size() in 4..NativeDrimePolicy.MAX_THUMB_BYTES) {
                        return@runCatching Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
                    }
                } finally { if (scaled !== bitmap) scaled.recycle() }
            }
        } finally { bitmap.recycle() }
        null
    }.getOrNull()
}
