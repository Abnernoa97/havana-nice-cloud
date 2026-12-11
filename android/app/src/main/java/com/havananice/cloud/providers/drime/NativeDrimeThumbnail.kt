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
    fun create(context: Context, item: QueueItem, preferRepresentativeFrame: Boolean = false): String? = runCatching {
        val uri = Uri.parse(item.uri)
        val bitmap = if (item.mimeType.startsWith("video/")) {
            val retriever = MediaMetadataRetriever()
            try {
                retriever.setDataSource(context, uri)
                if (Build.VERSION.SDK_INT >= 27) {
                    val first = retriever.getScaledFrameAtTime(0, MediaMetadataRetriever.OPTION_CLOSEST_SYNC, 480, 480)
                    if (preferRepresentativeFrame) representativeFrame(retriever, first) else first
                } else retriever.getFrameAtTime(0, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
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

    // Direct V2 local video only. Keep a good first frame; otherwise probe
    // at most three distinct, bounded positions. The time budget is checked
    // between decoder calls (a platform decoder call itself can block).
    internal fun posterSampleTimesUs(durationMs: Long): List<Long> =
        if (durationMs < 200) emptyList() else listOf(
            minOf(1000L, durationMs / 4),
            minOf(10_000L, durationMs / 2),
            minOf(30_000L, durationMs - durationMs / 4)
        ).distinct().map { it * 1000L }

    private fun nearBlack(bitmap: Bitmap): Boolean {
        for (y in 0..4) for (x in 0..4) {
            val color = bitmap.getPixel(x * (bitmap.width - 1) / 4, y * (bitmap.height - 1) / 4)
            if (android.graphics.Color.red(color) > 24 || android.graphics.Color.green(color) > 24 ||
                android.graphics.Color.blue(color) > 24) return false
        }
        return true
    }

    @android.annotation.TargetApi(27)
    private fun representativeFrame(retriever: MediaMetadataRetriever, first: Bitmap?): Bitmap? {
        if (first != null && !nearBlack(first)) return first
        var fallback = first
        val started = android.os.SystemClock.elapsedRealtime()
        val duration = runCatching {
            retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull()
        }.getOrNull() ?: 0L
        for (at in posterSampleTimesUs(duration)) {
            if (android.os.SystemClock.elapsedRealtime() - started >= 2000L) break
            val alternate = runCatching {
                retriever.getScaledFrameAtTime(at, MediaMetadataRetriever.OPTION_CLOSEST, 480, 480)
            }.getOrNull() ?: continue
            if (alternate === fallback) continue
            if (!nearBlack(alternate)) {
                fallback?.recycle()
                return alternate
            }
            if (fallback == null) fallback = alternate else alternate.recycle()
        }
        // A legitimately dark clip is still a valid video. Never discard its
        // only usable frame, and never download the original to find a poster.
        return fallback
    }

    // Direct V2 only. ImageDecoder applies all eight EXIF orientations on
    // API 28+, with a bounded software bitmap; API 26/27 use the same matrix.
    fun createDirectPhoto(context: Context, item: QueueItem, display: Boolean): ByteArray? = runCatching {
        if (!item.mimeType.startsWith("image/")) return@runCatching null
        val limit = if (display) 1600 else 480
        val budget = if (display) 1024 * 1024 else NativeDrimePolicy.MAX_THUMB_BYTES
        val uri = Uri.parse(item.uri)
        val source = if (Build.VERSION.SDK_INT >= 28) {
            android.graphics.ImageDecoder.decodeBitmap(android.graphics.ImageDecoder.createSource(context.contentResolver, uri)) { decoder, info, _ ->
                val w = info.size.width
                val h = info.size.height
                require(w > 0 && h > 0 && w.toLong() * h <= 64_000_000)
                val scale = minOf(1.0, limit.toDouble() / maxOf(w, h))
                decoder.allocator = android.graphics.ImageDecoder.ALLOCATOR_SOFTWARE
                decoder.setTargetSize(maxOf(1, (w * scale).toInt()), maxOf(1, (h * scale).toInt()))
            }
        } else {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
            require(bounds.outWidth > 0 && bounds.outHeight > 0 && bounds.outWidth.toLong() * bounds.outHeight <= 64_000_000)
            var sample = 1
            while (maxOf(bounds.outWidth, bounds.outHeight) / sample > limit * 2) sample *= 2
            val decoded = context.contentResolver.openInputStream(uri)?.use {
                BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample })
            } ?: return@runCatching null
            try {
                val orientation = context.contentResolver.openInputStream(uri)?.use {
                    runCatching { android.media.ExifInterface(it).getAttributeInt(android.media.ExifInterface.TAG_ORIENTATION, 1) }.getOrDefault(1)
                } ?: 1
                val matrix = android.graphics.Matrix()
                when (orientation) {
                    2 -> matrix.setScale(-1f, 1f)
                    3 -> matrix.setRotate(180f)
                    4 -> matrix.setScale(1f, -1f)
                    5 -> { matrix.setRotate(90f); matrix.postScale(-1f, 1f) }
                    6 -> matrix.setRotate(90f)
                    7 -> { matrix.setRotate(-90f); matrix.postScale(-1f, 1f) }
                    8 -> matrix.setRotate(-90f)
                }
                Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, matrix, true).also {
                    if (it !== decoded) decoded.recycle()
                }
            } catch (e: Exception) { decoded.recycle(); throw e }
        }
        try {
            val sizes = if (display) listOf(1600) else listOf(480, 320, 160)
            for (max in sizes) {
                val scale = minOf(1.0, max.toDouble() / maxOf(source.width, source.height))
                val w = maxOf(1, (source.width * scale).toInt())
                val h = maxOf(1, (source.height * scale).toInt())
                val flattened = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
                try {
                    val canvas = android.graphics.Canvas(flattened)
                    canvas.drawColor(android.graphics.Color.WHITE)
                    canvas.drawBitmap(source, null, android.graphics.Rect(0, 0, w, h),
                        android.graphics.Paint(android.graphics.Paint.FILTER_BITMAP_FLAG))
                    for (quality in if (display) listOf(90, 84, 78) else listOf(72)) {
                        val out = ByteArrayOutputStream()
                        if (flattened.compress(Bitmap.CompressFormat.JPEG, quality, out) && out.size() in 12..budget)
                            return@runCatching out.toByteArray()
                    }
                } finally { flattened.recycle() }
            }
        } finally { source.recycle() }
        null
    }.getOrNull()
}
