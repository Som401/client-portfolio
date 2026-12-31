package io.github.som401.clientportfolio

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import io.github.som401.clientportfolio.data.ClientStore
import io.github.som401.clientportfolio.data.Settings
import io.github.som401.clientportfolio.data.writeExport
import io.github.som401.clientportfolio.sync.Link
import io.github.som401.clientportfolio.sync.PcException
import io.github.som401.clientportfolio.sync.Problem
import io.github.som401.clientportfolio.sync.Syncer
import io.github.som401.clientportfolio.sync.parseQr
import io.github.som401.clientportfolio.ui.readQrCode
import java.awt.Color
import java.awt.RenderingHints
import java.awt.geom.AffineTransform
import java.awt.image.BufferedImage
import java.io.File
import java.util.Random
import javax.imageio.ImageIO
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** Started by e2e/run.mjs, which opens the real PC app and takes a picture of its window. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], application = Application::class)
class RealPcTest {
    @get:Rule
    val folder = TemporaryFolder()

    /** What a phone held by hand sees: the screen turned, unevenly lit and noisy. */
    private fun cameraFrame(screen: BufferedImage, turn: Double, zoom: Double): String? {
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

    @Test
    fun `reads the code on the PC screen, pairs and sends clients`() = runBlocking {
        val image = System.getenv("CP_QR_IMAGE")
        assumeTrue("needs e2e/run.mjs", image != null)
        val screen = ImageIO.read(File(image!!))
        val texts = listOf(0.0 to 1.5, 90.0 to 1.5, 8.0 to 2.0, -97.0 to 2.4).map { (turn, zoom) -> cameraFrame(screen, turn, zoom) }
        assertTrue("read from every angle: $texts", null !in texts)
        assertEquals("the same code from every angle", 1, texts.toSet().size)
        val qr = parseQr(texts.first()!!)!!

        val store = ClientStore(File(folder.root, "clients"))
        val settings = Settings(ApplicationProvider.getApplicationContext(), PlainKeyBox)
        val syncer = Syncer(store, settings, { LocalLan })
        syncer.pair(qr, "Téléphone de test")
        val again = assertThrows(PcException::class.java) { runBlocking { syncer.pair(qr, "Autre") } }
        assertEquals("a code works once", Problem.PAIRING_EXPIRED, again.problem)

        val photo = File(System.getenv("CP_PHOTO")!!).readBytes()
        store.add(newClient("Client Wifi"), photo)
        // The PC got a new address: the broadcast has to find it.
        settings.setPairing(settings.pairing.value!!.copy(host = "127.0.0.9", port = 9))
        syncer.sync()
        assertEquals(Link.READY, syncer.state.value.link)
        assertEquals(0, store.clients.value.size)
        assertEquals("127.0.0.1", settings.pairing.value!!.host)

        File(System.getenv("CP_EXPORT")!!).outputStream().use { writeExport(it, listOf(newClient("Client Câble")), { null }) }
    }
}
