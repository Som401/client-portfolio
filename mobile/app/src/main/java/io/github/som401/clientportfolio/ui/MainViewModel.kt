package io.github.som401.clientportfolio.ui

import android.app.Application
import android.os.Build
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.viewModelScope
import io.github.som401.clientportfolio.App
import io.github.som401.clientportfolio.data.PendingClient
import io.github.som401.clientportfolio.data.cleanTags
import io.github.som401.clientportfolio.data.writeSafely
import io.github.som401.clientportfolio.sync.PcException
import io.github.som401.clientportfolio.sync.Problem
import io.github.som401.clientportfolio.sync.parseQr
import java.io.File
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.UUID
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

enum class Screen { HOME, PHOTO, FORM, SYNC, PAIR, SCAN }

/** The form being filled in. It survives a phone call, or Android closing the app meanwhile. */
@Serializable
data class Draft(
    val name: String = "",
    val phone: String = "",
    val address: String = "",
    val tags: List<String> = emptyList(),
    val otherTag: String = "",
    val hasPhoto: Boolean = false,
    /** Set when an existing client is being changed. */
    val editing: PendingClient? = null,
) {
    val blank get() = copy(editing = null) == Draft()
}

data class Message(val text: String, val undo: (() -> Unit)? = null)

class MainViewModel(application: Application, private val saved: SavedStateHandle) : AndroidViewModel(application) {
    private val app = application as App
    val clients = app.store.clients
    val sync = app.syncer.state
    val pairing = app.settings.pairing
    val lastSync = app.settings.lastSync
    val draftPhoto = File(app.filesDir, "draft.jpg")

    private var screenState by mutableStateOf(
        saved.get<String>("screen")?.let(Screen::valueOf) ?: if (pairing.value == null) Screen.PAIR else Screen.HOME,
    )
    var screen: Screen
        get() = screenState
        private set(value) {
            screenState = value
            saved["screen"] = value.name
        }

    private var draftState by mutableStateOf(saved.get<String>("draft")?.let { Json.decodeFromString<Draft>(it) } ?: Draft())
    var draft: Draft
        get() = draftState
        set(value) {
            draftState = value
            saved["draft"] = Json.encodeToString(value)
            nameMissing = nameMissing && value.name.isBlank()
        }

    /** The photo just taken, before the user keeps it. */
    var shot by mutableStateOf<ByteArray?>(null)
        private set
    var nameMissing by mutableStateOf(false)
        private set
    var message by mutableStateOf<Message?>(null)
        private set
    var selected by mutableStateOf<PendingClient?>(null)
    var optionsOpen by mutableStateOf(false)
    var connecting by mutableStateOf(false)
        private set
    var scanError by mutableStateOf<String?>(null)
        private set
    var ownTags by mutableStateOf(app.settings.ownTags)
        private set
    var batteryAsked by mutableStateOf(app.settings.batteryAsked)
        private set
    /** Changes with each new draft photo, because its file keeps the same name. */
    var photoVersion by mutableIntStateOf(0)
        private set

    init {
        // Tells about what was sent while another screen than the sending one is open.
        var told = sync.value.round
        viewModelScope.launch {
            sync.collect { state ->
                val round = state.round ?: return@collect
                if (!round.finished || round === told) return@collect
                told = round
                if (screen != Screen.SYNC && round.sent > 0) say(sentText(round.sent))
            }
        }
    }

    private fun say(text: String, undo: (() -> Unit)? = null) {
        message = Message(text, undo)
    }

    fun dismiss(shown: Message) {
        if (message === shown) message = null
    }

    fun undo() {
        val undo = message?.undo
        message = null
        undo?.invoke()
    }

    /** Called each time the app comes to the front, and by "Réessayer". */
    fun lookForPc() {
        app.scope.launch { app.syncer.sync() }
    }

    // New client

    fun startClient() {
        message = null
        draftPhoto.delete()
        draft = Draft()
        shot = null
        screen = Screen.PHOTO
    }

    fun photoTaken(photo: ByteArray) {
        if (screen == Screen.PHOTO) shot = photo
    }

    fun photoFailed() = say("La photo n’a pas pu être prise. Réessayez.")

    fun retake() {
        shot = null
    }

    fun keepPhoto() {
        val photo = shot ?: return
        work {
            writeSafely(draftPhoto, photo)
            done {
                photoVersion++
                draft = draft.copy(hasPhoto = true)
                shot = null
                screen = Screen.FORM
            }
        }
    }

    fun skipPhoto() {
        draftPhoto.delete()
        photoVersion++
        draft = draft.copy(hasPhoto = false)
        screen = Screen.FORM
    }

    fun changePhoto() {
        shot = null
        screen = Screen.PHOTO
    }

    fun toggleTag(tag: String) {
        draft = draft.copy(tags = if (tag in draft.tags) draft.tags - tag else cleanTags(draft.tags + tag))
    }

    /** Several keywords can be typed at once, with commas. */
    fun addOtherTag() {
        val typed = cleanTags(draft.otherTag.split(','))
        if (typed.isEmpty()) return
        draft = draft.copy(tags = cleanTags(draft.tags + typed), otherTag = "")
        val own = cleanTags(typed.filter { tag -> SUGGESTED_TAGS.none { it.equals(tag, ignoreCase = true) } } + ownTags)
        app.settings.ownTags = own
        ownTags = app.settings.ownTags
    }

    /** Leaves the photo or the form. What was typed can be brought back. */
    fun leaveDraft() {
        if (screen == Screen.PHOTO && shot == null && !draft.blank) {
            screen = Screen.FORM
            return
        }
        val left = draft
        shot = null
        screen = Screen.HOME
        val unchanged = left.editing?.let { toDraft(it) == left } ?: left.blank
        if (!unchanged) {
            say("Fiche non enregistrée") {
                draft = left
                screen = Screen.FORM
            }
        }
    }

    fun save() {
        addOtherTag()
        val form = draft
        if (form.name.isBlank()) {
            nameMissing = true
            return
        }
        work {
            val photo = if (form.hasPhoto) draftPhoto.readBytes() else null
            val client = PendingClient(
                id = form.editing?.id ?: UUID.randomUUID().toString(),
                name = form.name.trim(),
                phone = form.phone.trim(),
                address = form.address.trim(),
                tags = form.tags,
                createdAt = form.editing?.createdAt ?: Instant.now().truncatedTo(ChronoUnit.SECONDS).toString(),
            )
            if (form.editing != null) app.store.edit(form.editing.id, client, photo) else app.store.add(client, photo)
            done {
                draftPhoto.delete()
                draft = Draft()
                screen = Screen.HOME
                say("Enregistré sur le téléphone")
            }
        }
    }

    // Waiting clients

    fun edit(client: PendingClient) {
        selected = null
        message = null
        work {
            draftPhoto.delete()
            app.store.photo(client)?.let { writeSafely(draftPhoto, it) }
            done {
                photoVersion++
                draft = toDraft(client)
                screen = Screen.FORM
            }
        }
    }

    private fun toDraft(client: PendingClient) =
        Draft(client.name, client.phone, client.address, client.tags, hasPhoto = client.hasPhoto, editing = client)

    fun delete(client: PendingClient) {
        selected = null
        work {
            val photo = app.store.photo(client)
            app.store.remove(client.id)
            done { say("Fiche supprimée") { work { app.store.add(client, photo) } } }
        }
    }

    fun photoFile(client: PendingClient): File? = if (client.hasPhoto) app.store.photoFile(client.id) else null

    // PC

    fun sendNow() {
        message = null
        screen = Screen.SYNC
        lookForPc()
    }

    fun openPairing() {
        optionsOpen = false
        screen = Screen.PAIR
    }

    fun scan() {
        scanError = null
        screen = Screen.SCAN
    }

    fun home() {
        screen = Screen.HOME
    }

    fun back() {
        when (screen) {
            Screen.PHOTO, Screen.FORM -> leaveDraft()
            Screen.SCAN -> if (!connecting) screen = Screen.PAIR
            else -> screen = Screen.HOME
        }
    }

    fun scanned(text: String) {
        if (connecting || screen != Screen.SCAN) return
        val qr = parseQr(text)
        if (qr == null) {
            scanError = "Ce n’est pas le code du PC. Scannez celui de la page « Téléphone et sauvegarde »."
            return
        }
        // The same code stays in view after a failure: wait for the user to try again.
        if (scanError != null) return
        connecting = true
        viewModelScope.launch {
            try {
                app.syncer.pair(qr, phoneName())
                app.scheduleSync()
                screen = Screen.HOME
                say("PC du bureau connecté")
                lookForPc()
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                scanError = when ((error as? PcException)?.problem) {
                    Problem.UNREACHABLE -> "Le PC ne répond pas. Connectez le téléphone au Wi-Fi du bureau, puis réessayez."
                    Problem.PAIRING_EXPIRED, Problem.UNAUTHORIZED -> "Ce code n’est plus valable. Affichez un nouveau code sur le PC, puis réessayez."
                    else -> "La connexion n’a pas marché. Affichez un nouveau code sur le PC, puis réessayez."
                }
            } finally {
                connecting = false
            }
        }
    }

    private fun phoneName(): String {
        val maker = Build.MANUFACTURER.replaceFirstChar { it.uppercase() }
        return if (Build.MODEL.startsWith(maker, ignoreCase = true)) Build.MODEL else "$maker ${Build.MODEL}"
    }

    fun batteryAnswered() {
        app.settings.batteryAsked = true
        batteryAsked = true
    }

    fun exportFile() {
        optionsOpen = false
        work {
            val name = app.export.write()
            done { say("Fichier « $name » enregistré dans Téléchargements") }
        }
    }

    private fun work(block: suspend () -> Unit) {
        viewModelScope.launch {
            try {
                withContext(Dispatchers.IO) { block() }
            } catch (error: CancellationException) {
                throw error
            } catch (_: Exception) {
                say("Le téléphone n’a pas pu enregistrer. Vérifiez l’espace libre, puis réessayez.")
            }
        }
    }

    private suspend fun done(block: () -> Unit) = withContext(Dispatchers.Main) { block() }
}

val SUGGESTED_TAGS = listOf("Massey Ferguson", "Fiat", "Landini", "John Deere", "Filtres", "Hydraulique", "Embrayage", "Pneus")

fun sentText(count: Int) = if (count > 1) "$count clients envoyés au PC" else "1 client envoyé au PC"
