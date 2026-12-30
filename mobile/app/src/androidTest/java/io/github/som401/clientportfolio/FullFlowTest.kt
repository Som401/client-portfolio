package io.github.som401.clientportfolio

import android.Manifest
import android.graphics.Bitmap
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.rule.GrantPermissionRule
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/**
 * On an emulator whose camera shows the window of the real PC app (see .github/workflows/mobile.yml):
 * scan the code, take a photo, fill in the form and send. e2e/run.mjs then checks the PC.
 */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class FullFlowTest {
    @get:Rule(order = 0)
    val camera: GrantPermissionRule = GrantPermissionRule.grant(Manifest.permission.CAMERA)

    @get:Rule(order = 1)
    val compose = createAndroidComposeRule<MainActivity>()

    private fun picture(name: String) {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val folder = File(instrumentation.targetContext.getExternalFilesDir(null), "e2e").apply { mkdirs() }
        File(folder, "$name.png").outputStream().use { instrumentation.uiAutomation.takeScreenshot().compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    private fun wait(text: String, seconds: Long = 30) = try {
        compose.waitUntilAtLeastOneExists(hasText(text, substring = true), seconds * 1000)
    } catch (error: Throwable) {
        picture("failure")
        throw error
    }

    @Test
    fun scanAddAndSend() {
        compose.onNodeWithText("Scanner le code").performClick()
        wait("Nouveau client", 60)
        picture("1-paired")

        compose.onNodeWithText("Nouveau client").performClick()
        wait("Sans photo")
        Thread.sleep(3000)
        picture("2-camera")
        compose.onNodeWithContentDescription("Prendre la photo").performClick()
        wait("Garder la photo")
        picture("3-photo")
        compose.onNodeWithText("Garder la photo").performClick()
        wait("Qui est-ce ?")
        compose.onNodeWithText("Enregistrer").performClick()
        compose.onNodeWithText("Écrivez le nom du client.").assertIsDisplayed()
        compose.onNodeWithContentDescription("Nom").performTextInput("Client Wifi")
        compose.onNodeWithContentDescription("Téléphone").performTextInput("98 000 113")
        compose.onNodeWithContentDescription("Adresse").performTextInput("Route de Mahdia, Sfax")
        picture("4-form")
        compose.onNodeWithText("Enregistrer").performClick()
        wait("1 client à envoyer")
        picture("5-waiting")

        compose.onNodeWithText("Envoyer").performClick()
        wait("C’est envoyé")
        picture("6-sent")
        val app = InstrumentationRegistry.getInstrumentation().targetContext.applicationContext as App
        assertEquals(0, app.store.clients.value.size)
        compose.onNodeWithText("Terminé").performClick()
        wait("Tout est envoyé")
        picture("7-done")
    }
}
