package io.github.som401.clientportfolio.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.som401.clientportfolio.data.LastSync
import io.github.som401.clientportfolio.data.PendingClient
import io.github.som401.clientportfolio.sync.Link
import io.github.som401.clientportfolio.sync.SyncState
import java.io.File

@Composable
fun HomeScreen(
    clients: List<PendingClient>,
    sync: SyncState,
    paired: Boolean,
    lastSync: LastSync?,
    photoFile: (PendingClient) -> File?,
    askBackground: Boolean,
    onAllowBackground: () -> Unit,
    onLaterBackground: () -> Unit,
    onOpen: (PendingClient) -> Unit,
    onAdd: () -> Unit,
    onSend: () -> Unit,
    onRetry: () -> Unit,
    onPair: () -> Unit,
    onOptions: () -> Unit,
) {
    Box(Modifier.fillMaxSize()) {
        LazyColumn(
            Modifier.fillMaxSize().statusBarsPadding(),
            contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 20.dp, bottom = 150.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            item("title") {
                Row(Modifier.padding(bottom = 6.dp), Arrangement.spacedBy(12.dp)) {
                    val title = when (clients.size) {
                        0 -> if (lastSync == null) "Aucun client" else "Tout est envoyé"
                        1 -> "1 client à envoyer"
                        else -> "${clients.size} clients à envoyer"
                    }
                    Text(title, Modifier.weight(1f).semantics { heading() }, style = Type.title)
                    RoundButton(Icons.more, "Options", onOptions)
                }
            }
            item("status") { StatusCard(clients.size, sync, paired, lastSync, onSend, onRetry, onPair) }
            if (askBackground) item("background") { BackgroundCard(onAllowBackground, onLaterBackground) }
            if (clients.isEmpty()) {
                item("empty") {
                    Text(
                        "Ajoutez un client quand vous le rencontrez. Il restera ici jusqu’à votre retour au bureau.",
                        Modifier.padding(top = 14.dp), Colors.soft, style = Type.lead,
                    )
                }
            }
            items(clients, { it.id }) { client -> ClientRow(client, photoFile(client), Modifier.animateItem()) { onOpen(client) } }
        }
        Box(
            Modifier.align(Alignment.BottomCenter).fillMaxWidth()
                .background(Brush.verticalGradient(0f to Colors.ground.copy(alpha = 0f), 0.3f to Colors.ground.copy(alpha = 0.94f)))
                .navigationBarsPadding().padding(start = 20.dp, end = 20.dp, top = 26.dp, bottom = 16.dp),
        ) {
            ActionButton("Nouveau client", onAdd, Modifier.fillMaxWidth(), height = 64.dp, icon = Icons.camera)
        }
    }
}

private class Status(val title: String, val detail: String, val good: Boolean, val button: String? = null, val action: () -> Unit = {})

@Composable
private fun StatusCard(
    waiting: Int, sync: SyncState, paired: Boolean, lastSync: LastSync?,
    onSend: () -> Unit, onRetry: () -> Unit, onPair: () -> Unit,
) {
    val last = lastSync?.let { "Dernier envoi : ${whenText(it.at).replaceFirstChar(Char::lowercase)}" }
    val status = when {
        !paired -> Status("PC non connecté", "Scannez le code affiché sur le PC", false, "Connecter", onPair)
        sync.sending -> sync.round!!.let { Status("Envoi vers le PC", "${it.sent} sur ${it.items.size}", true) }
        else -> when (sync.link) {
            Link.UNKNOWN, Link.SEARCHING -> Status("Recherche du PC…", last ?: "Quelques secondes", true)
            Link.NO_WIFI -> Status("Hors du bureau", "Envoi automatique au retour", false)
            Link.NOT_FOUND -> Status("PC non trouvé", "Envoi automatique au bureau", false, "Réessayer", onRetry)
            Link.PAIR_AGAIN -> Status("PC à reconnecter", "Affichez un nouveau code sur le PC", false, "Connecter", onPair)
            Link.READY -> if (waiting > 0) Status("Wi-Fi du bureau", "Le PC est prêt", true, "Envoyer", onSend) else Status("Wi-Fi du bureau", last ?: "Rien à envoyer", true)
        }
    }
    // With large text the button goes below, so that the words keep the full width.
    val below = LocalDensity.current.fontScale > 1.3f
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(Color.White).padding(start = 16.dp, top = 8.dp, end = 8.dp, bottom = 8.dp)) {
        Row(Modifier.heightIn(min = 48.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
            Icon(if (status.good) Icons.wifi else Icons.place, null, tint = if (status.good) Colors.green else Colors.amber)
            Column(Modifier.weight(1f)) {
                Text(status.title, style = Type.label)
                Text(status.detail, color = Colors.faint, style = Type.small)
            }
            if (status.button != null && !below) SmallButton(status.button, status.action)
        }
        if (status.button != null && below) SmallButton(status.button, status.action)
    }
}

@Composable
private fun SmallButton(text: String, onClick: () -> Unit) =
    ActionButton(text, onClick, color = Colors.greenTint, ink = Colors.greenInk, height = 48.dp, radius = 13.dp, padding = 16.dp, style = Type.label)

@Composable
private fun BackgroundCard(onAllow: () -> Unit, onLater: () -> Unit) {
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(Color.White).padding(16.dp),
        Arrangement.spacedBy(12.dp),
    ) {
        Text("Autorisez l’application à fonctionner en arrière-plan. Les clients partiront vers le PC même si elle est fermée.", style = Type.text)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            SmallButton("Autoriser", onAllow)
            ActionButton("Plus tard", onLater, color = Color.Transparent, ink = Colors.ink, height = 48.dp, radius = 13.dp, padding = 16.dp, style = Type.label)
        }
    }
}

@Composable
private fun ClientRow(client: PendingClient, photo: File?, modifier: Modifier, onClick: () -> Unit) {
    Row(
        modifier.fillMaxWidth().pressable(RoundedCornerShape(20.dp), Color.White, onClick = onClick).padding(12.dp),
        Arrangement.spacedBy(16.dp), Alignment.CenterVertically,
    ) {
        Face(photoOf(photo, 230), client.name, Modifier.size(76.dp).clip(RoundedCornerShape(16.dp)))
        Column(Modifier.weight(1f)) {
            Text(client.name, style = Type.strong, maxLines = 2, overflow = TextOverflow.Ellipsis)
            val second = client.city.ifEmpty { client.phone }
            if (second.isNotEmpty()) Text(second, style = Type.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (client.refused) Text("Refusé par le PC, à corriger", color = Colors.red, style = Type.small)
            else Text(whenText(client.createdAt), color = Colors.faint, style = Type.small)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Sheet(onDismiss: () -> Unit, content: @Composable () -> Unit) {
    ModalBottomSheet(
        onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        shape = RoundedCornerShape(topStart = 30.dp, topEnd = 30.dp), containerColor = Color.White, contentColor = Colors.ink,
    ) { Column(Modifier.padding(start = 20.dp, end = 20.dp, bottom = 24.dp)) { content() } }
}

@Composable
fun ClientSheet(client: PendingClient, photo: File?, onDismiss: () -> Unit, onEdit: () -> Unit, onDelete: () -> Unit) =
    Sheet(onDismiss) { ClientDetails(client, photo, onEdit, onDelete) }

@Composable
fun ClientDetails(client: PendingClient, photo: File?, onEdit: () -> Unit, onDelete: () -> Unit) {
    Face(photoOf(photo, 900), client.name, Modifier.fillMaxWidth().heightIn(min = 300.dp, max = 300.dp).clip(RoundedCornerShape(22.dp)))
    Text(client.name, Modifier.padding(top = 20.dp, bottom = 4.dp), style = Type.heading)
    if (client.phone.isNotEmpty()) Text(client.phone, style = Type.lead)
    if (client.address.isNotEmpty()) Text(client.address, color = Colors.soft)
    if (client.tags.isNotEmpty()) Text(client.tags.joinToString(", "), color = Colors.soft)
    Row(Modifier.padding(top = 22.dp), Arrangement.spacedBy(12.dp)) {
        ActionButton("Modifier", onEdit, Modifier.weight(1f), height = 58.dp, radius = 18.dp)
        ActionButton("Supprimer", onDelete, color = Colors.redTint, ink = Colors.red, height = 58.dp, radius = 18.dp)
    }
}

@Composable
fun OptionsSheet(
    waiting: Int, paired: Boolean, backgroundAllowed: Boolean,
    onDismiss: () -> Unit, onExport: () -> Unit, onPair: () -> Unit, onAllowBackground: () -> Unit,
) = Sheet(onDismiss) { Options(waiting, paired, backgroundAllowed, onExport, onPair, onAllowBackground) }

@Composable
fun Options(waiting: Int, paired: Boolean, backgroundAllowed: Boolean, onExport: () -> Unit, onPair: () -> Unit, onAllowBackground: () -> Unit) {
    Text("Options", Modifier.padding(bottom = 12.dp), style = Type.heading)
    if (waiting > 0) {
        Option(
            Icons.file, "Enregistrer pour le câble USB",
            "Si le Wi-Fi est en panne. Le fichier va dans Téléchargements, puis s’importe sur le PC. Il n’est pas protégé.", onExport,
        )
    } else {
        Option(Icons.file, "Enregistrer pour le câble USB", "Rien à envoyer pour le moment.", null)
    }
    Option(
        Icons.computer, if (paired) "Connecter à nouveau le PC" else "Connecter le PC du bureau",
        "Scannez le code affiché sur le PC. Les clients en attente restent ici.", onPair,
    )
    if (!backgroundAllowed) Option(Icons.battery, "Autoriser l’envoi en arrière-plan", "Pour envoyer même quand l’application est fermée.", onAllowBackground)
}

@Composable
private fun Option(icon: ImageVector, title: String, detail: String, onClick: (() -> Unit)?) {
    val base = Modifier.fillMaxWidth()
    Row(
        (if (onClick != null) base.pressable(RoundedCornerShape(16.dp), Color.White, onClick = onClick) else base).padding(vertical = 14.dp),
        Arrangement.spacedBy(16.dp),
    ) {
        Icon(icon, null, Modifier.padding(top = 2.dp), if (onClick != null) Colors.green else Colors.faint)
        Column {
            Text(title, color = if (onClick != null) Colors.ink else Colors.faint, style = Type.strong)
            Text(detail, color = Colors.faint, style = Type.small)
        }
    }
}
