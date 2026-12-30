package io.github.som401.clientportfolio.data

import android.graphics.Bitmap
import android.graphics.Matrix
import android.graphics.Rect
import java.io.ByteArrayOutputStream
import kotlin.math.max

private const val LONGEST_SIDE = 1200

/** Upright, cropped to what the screen showed, 1200 px at most, and without any metadata. */
fun toJpeg(image: Bitmap, crop: Rect, rotation: Int): ByteArray {
    val scale = minOf(1f, LONGEST_SIDE.toFloat() / max(crop.width(), crop.height()))
    val matrix = Matrix().apply {
        postScale(scale, scale)
        postRotate(rotation.toFloat())
    }
    val ready = Bitmap.createBitmap(image, crop.left, crop.top, crop.width(), crop.height(), matrix, true)
    var quality = 80
    while (true) {
        val out = ByteArrayOutputStream()
        ready.compress(Bitmap.CompressFormat.JPEG, quality, out)
        if (out.size() <= Limits.PHOTO_BYTES || quality <= 20) return out.toByteArray()
        quality -= 20
    }
}
