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
import java.io.File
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

    @Test
    fun `reads the code on the PC screen, pairs and sends clients`() = runBlocking {
        val image = System.getenv("CP_QR_IMAGE")
        assumeTrue("needs e2e/run.mjs", image != null)
        val screen = ImageIO.read(File(image!!))
        val texts = listOf(0.0 to 1.5, 90.0 to 1.5, 8.0 to 2.0, -97.0 to 2.4).map { (turn, zoom) -> readFromCamera(screen, turn, zoom) }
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
