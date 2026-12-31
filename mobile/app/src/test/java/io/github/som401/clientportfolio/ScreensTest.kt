package io.github.som401.clientportfolio

import android.app.Application
import android.graphics.BitmapFactory
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.unit.dp
import com.github.takahirom.roborazzi.captureRoboImage
import io.github.som401.clientportfolio.data.LastSync
import io.github.som401.clientportfolio.data.PendingClient
import io.github.som401.clientportfolio.sync.ItemState
import io.github.som401.clientportfolio.sync.Link
import io.github.som401.clientportfolio.sync.Round
import io.github.som401.clientportfolio.sync.SyncItem
import io.github.som401.clientportfolio.sync.SyncState
import io.github.som401.clientportfolio.ui.AppTheme
import io.github.som401.clientportfolio.ui.ClientDetails
import io.github.som401.clientportfolio.ui.Colors
import io.github.som401.clientportfolio.ui.Draft
import io.github.som401.clientportfolio.ui.FormScreen
import io.github.som401.clientportfolio.ui.HomeScreen
import io.github.som401.clientportfolio.ui.Options
import io.github.som401.clientportfolio.ui.PairScreen
import io.github.som401.clientportfolio.ui.PhotoScreen
import io.github.som401.clientportfolio.ui.ScanScreen
import io.github.som401.clientportfolio.ui.SyncScreen
import java.io.File
import java.time.Instant
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Pictures of every screen, in app/build/outputs/screens. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], application = Application::class, qualifiers = "w390dp-h844dp-xxhdpi")
class ScreensTest {
    @get:Rule
    val compose = createComposeRule()

    // The made-up faces of the PC app.
    private val faces = File("../../desktop/resources/demo")
    private val now = Instant.now().toString()
    private val clients = listOf(
        PendingClient("1", "Hédi Trabelsi", "98 000 104", "El Hencha", listOf("Pneus"), now, true),
        PendingClient("2", "Amel Hammami", "98 000 112", "Route de Kairouan, Sidi Bouzid", listOf("John Deere", "Hydraulique"), now, true),
        PendingClient("3", "Slim Rekik", "98 000 111", "Route de l’Aéroport km 3, Sfax", listOf("Embrayage", "Fiat"), "2026-01-02T09:40:00Z", false, refused = true),
    )

    /** Robolectric's native code crashes when it is first loaded from several threads at once. */
    @Before fun loadNativeCode() {
        BitmapFactory.decodeFile(File(faces, "1.jpg").path)
    }

    private fun face(client: PendingClient) = if (client.hasPhoto) File(faces, "${client.id}.jpg") else null

    private fun shoot(name: String, content: @Composable () -> Unit) {
        compose.setContent { AppTheme { Box(Modifier.background(Colors.ground)) { content() } } }
        compose.waitForIdle()
        // The photos are decoded on another thread.
        Thread.sleep(700)
        compose.waitForIdle()
        compose.onRoot().captureRoboImage("build/outputs/screens/$name.png")
    }

    @Composable
    private fun Home(list: List<PendingClient>, link: Link, paired: Boolean = true, ask: Boolean = false, last: LastSync? = null) =
        HomeScreen(list, SyncState(link), paired, last, ::face, ask, {}, {}, {}, {}, {}, {}, {}, {})

    @Test fun home() = shoot("home") { Home(clients, Link.READY) }

    @Test fun homeAway() = shoot("home-away") { Home(clients, Link.NO_WIFI, ask = true) }

    @Test fun homeEmpty() = shoot("home-empty") { Home(emptyList(), Link.READY, last = LastSync(now, 3)) }

    @Test fun homeLargeText() {
        RuntimeEnvironment.setFontScale(1.6f)
        shoot("home-large-text") { Home(clients, Link.NOT_FOUND) }
    }

    @Test fun photo() = shoot("photo") { PhotoScreen(null, {}, {}, {}, {}) { _, modifier -> Box(modifier.background(Color.Gray)) } }

    @Test fun photoTaken() = shoot("photo-taken") { PhotoScreen(File(faces, "4.jpg").readBytes(), {}, {}, {}, {}) { _, _ -> } }

    @Composable
    private fun Form(draft: Draft, missing: Boolean = false) =
        FormScreen(draft, {}, listOf("Kubota"), missing, if (draft.hasPhoto) File(faces, "4.jpg") else null, 0, {}, {}, {}, {}, {})

    @Test fun form() = shoot("form") {
        Form(Draft("Taoufik Sellami", "98 000 113", "Route de Mahdia km 11, Sfax", listOf("Fiat", "Filtres"), hasPhoto = true))
    }

    @Test fun formEmpty() {
        RuntimeEnvironment.setFontScale(1.6f)
        shoot("form-large-text") { Form(Draft(), missing = true) }
    }

    @Test fun details() = shoot("details") {
        Column(Modifier.fillMaxWidth().background(Color.White).padding(20.dp)) { ClientDetails(clients[1], face(clients[1]), {}, {}) }
    }

    @Test fun options() = shoot("options") {
        Column(Modifier.fillMaxWidth().background(Color.White).padding(20.dp)) { Options(3, true, false, {}, {}, {}) }
    }

    private fun round(vararg states: ItemState, finished: Boolean) = Round(clients.zip(states) { client, state -> SyncItem(client, state) }, finished)

    @Test fun sending() = shoot("sending") {
        SyncScreen(SyncState(Link.READY, round(ItemState.SENT, ItemState.SENDING, ItemState.WAITING, finished = false)), 2, ::face, {}, {}, {})
    }

    @Test fun interrupted() = shoot("interrupted") {
        SyncScreen(SyncState(Link.NOT_FOUND, round(ItemState.SENT, ItemState.FAILED, ItemState.WAITING, finished = true)), 2, ::face, {}, {}, {})
    }

    @Test fun pair() = shoot("pair") { PairScreen(false, {}, {}) }

    @Test fun scanError() = shoot("scan-error") {
        ScanScreen(false, "Le PC ne répond pas. Connectez le téléphone au Wi-Fi du bureau, puis réessayez.", {}, {}) { Box(it.background(Color.Gray)) }
    }
}
