package io.github.som401.clientportfolio

import io.github.som401.clientportfolio.sync.parseQr
import javax.imageio.ImageIO
import org.junit.Assert.assertEquals
import org.junit.Test

class QrCodeTest {
    /** A code of the PC app, expired, that an earlier version missed at some angles. */
    @Test
    fun `reads a difficult code at every angle and size`() {
        val screen = ImageIO.read(javaClass.getResource("/hard-code.png"))
        val missed = listOf(1.3, 1.5, 2.0, 2.6).flatMap { zoom -> listOf(0.0, 3.0, 7.0, 90.0, -12.0, -97.0).map { zoom to it } }
            .filter { (zoom, turn) -> readFromCamera(screen, turn, zoom)?.let(::parseQr) == null }
        assertEquals(emptyList<Any>(), missed)
    }
}
