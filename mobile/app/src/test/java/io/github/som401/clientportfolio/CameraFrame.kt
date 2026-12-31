package io.github.som401.clientportfolio

import io.github.som401.clientportfolio.ui.readQrCode
import java.awt.Color
import java.awt.RenderingHints
import java.awt.geom.AffineTransform
import java.awt.image.BufferedImage
import java.util.Random

/** What a phone held by hand sees: the screen turned, unevenly lit and noisy. */
fun readFromCamera(screen: BufferedImage, turn: Double, zoom: Double): String? {
    val (width, height) = 1280 to 960
    val frame = BufferedImage(width, height, BufferedImage.TYPE_BYTE_GRAY)
    frame.createGraphics().apply {
        color = Color(70, 70, 70)
        fillRect(0, 0, width, height)
        setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR)
        transform(AffineTransform().apply {
            translate(width / 2.0, height / 2.0)
            rotate(Math.toRadians(turn))
            shear(0.06, 0.02)
            scale(zoom, zoom)
            translate(-screen.width / 2.0, -screen.height / 2.0)
        })
        drawImage(screen, 0, 0, null)
    }
    val random = Random(1)
    val stride = width + 32
    val luma = ByteArray(stride * height)
    for (y in 0 until height) for (x in 0 until width) {
        val light = 0.55 + 0.4 * x / width
        val value = (frame.raster.getSample(x, y, 0) * light + random.nextGaussian() * 8).toInt()
        luma[y * stride + x] = value.coerceIn(0, 255).toByte()
    }
    return readQrCode(luma, stride, width, height)
}
