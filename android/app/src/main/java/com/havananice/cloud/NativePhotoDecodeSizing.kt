package com.havananice.cloud

/**
 * Compute a conservative BitmapFactory inSampleSize without requiring Android
 * classes. Preserve orientation/aspect ratio and never try to keep a decoded
 * image larger than the phone's active-photo RAM budget.
 */
internal object NativePhotoDecodeSizing {
    fun sampleSize(width: Int, height: Int, maxSide: Int = 2560, maxPixels: Long = 6_000_000L): Int {
        if (width <= 0 || height <= 0 || maxSide <= 0 || maxPixels <= 0) return 1
        var factor = 1
        while (factor < 512) {
            val w = (width.toLong() + factor - 1) / factor
            val h = (height.toLong() + factor - 1) / factor
            if (w <= maxSide && h <= maxSide && w * h <= maxPixels) return factor
            factor *= 2
        }
        return factor
    }
}
