package io.github.som401.clientportfolio.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import io.github.som401.clientportfolio.R
import io.github.som401.clientportfolio.data.PendingClient
import io.github.som401.clientportfolio.sync.ItemState
import io.github.som401.clientportfolio.sync.Link
import io.github.som401.clientportfolio.sync.SyncState
import java.io.File

@Composable
fun SyncScreen(sync: SyncState, waiting: Int, photoFile: (PendingClient) -> File?, onRetry: () -> Unit, onPair: () -> Unit, onDone: () -> Unit) {
    val busy = sync.sending || sync.link == Link.SEARCHING || sync.link == Link.UNKNOWN
    val refused = sync.round?.items.orEmpty().any { it.state == ItemState.REFUSED }
    val stay = if (waiting > 1) "$waiting clients restent sur le téléphone." else "1 client reste sur le téléphone."
    val (title, detail) = when {
        busy -> "Envoi vers le PC" to "Gardez le téléphone près de vous, cela prend quelques secondes."
        waiting == 0 -> "C’est envoyé" to "Les fiches sont sur le PC. Elles sont effacées de ce téléphone."
        sync.link == Link.PAIR_AGAIN -> "PC à reconnecter" to "$stay Affichez un nouveau code sur le PC, puis scannez-le."
        sync.link == Link.NO_WIFI -> "Pas de Wi-Fi" to "$stay Connectez-vous au Wi-Fi du bureau, puis réessayez."
        sync.link == Link.NOT_FOUND -> "PC non trouvé" to "$stay Vérifiez que le PC est allumé et sur le même Wi-Fi, puis réessayez."
        refused -> "À corriger" to "$stay Le PC a refusé une fiche : ouvrez-la et vérifiez-la."
        else -> "Envoi interrompu" to "$stay Réessayez dans un instant."
    }
    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().padding(start = 20.dp, end = 20.dp, top = 32.dp, bottom = 16.dp)) {
        Text(title, Modifier.semantics { heading() }, style = Type.title)
        Text(detail, Modifier.padding(top = 8.dp, bottom = 28.dp).semantics { liveRegion = LiveRegionMode.Polite }, Colors.soft, style = Type.lead)
        LazyColumn(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            items(sync.round?.items.orEmpty(), { it.client.id }) { item ->
                Row(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(Color.White).padding(start = 12.dp, top = 12.dp, end = 18.dp, bottom = 12.dp),
                    Arrangement.spacedBy(14.dp), Alignment.CenterVertically,
                ) {
                    Face(photoOf(photoFile(item.client), 170), item.client.name, Modifier.size(56.dp).clip(RoundedCornerShape(14.dp)))
                    Text(item.client.name, Modifier.weight(1f), style = Type.strong)
                    val (text, color) = when (item.state) {
                        ItemState.WAITING -> "En attente" to Colors.faint
                        ItemState.SENDING -> "Envoi…" to Colors.faint
                        ItemState.SENT -> "Sur le PC" to Colors.green
                        ItemState.REFUSED -> "Refusé" to Colors.red
                        ItemState.FAILED -> "Non envoyé" to Colors.red
                    }
                    Text(text, color = color, style = Type.label)
                }
            }
        }
        if (!busy) {
            Column(Modifier.padding(top = 12.dp), Arrangement.spacedBy(10.dp)) {
                if (waiting == 0) {
                    ActionButton("Terminé", onDone, Modifier.fillMaxWidth())
                } else {
                    if (sync.link == Link.PAIR_AGAIN) ActionButton("Connecter le PC", onPair, Modifier.fillMaxWidth())
                    else ActionButton("Réessayer", onRetry, Modifier.fillMaxWidth())
                    ActionButton("Fermer", onDone, Modifier.fillMaxWidth(), color = Colors.grey, ink = Colors.ink)
                }
            }
        }
    }
}

@Composable
fun PairScreen(alreadyPaired: Boolean, onScan: () -> Unit, onLater: () -> Unit) {
    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().padding(start = 20.dp, end = 20.dp, top = 32.dp, bottom = 16.dp)) {
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) {
            Box(Modifier.size(56.dp).clip(RoundedCornerShape(15.dp)).background(Colors.green), Alignment.Center) {
                Image(painterResource(R.drawable.ic_wheel), null, Modifier.requiredSize(84.dp))
            }
            Text("Connectez le PC du bureau", Modifier.padding(top = 22.dp, bottom = 24.dp).semantics { heading() }, style = Type.title)
            Step("1", "Connectez le téléphone au Wi-Fi du bureau.")
            Step("2", "Sur le PC, ouvrez « Téléphone et sauvegarde » et affichez le code.")
            Step("3", "Scannez ce code avec le téléphone.")
            Text("C’est à faire une seule fois.", Modifier.padding(top = 8.dp), Colors.soft, style = Type.lead)
        }
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            ActionButton("Scanner le code", onScan, Modifier.fillMaxWidth())
            ActionButton(if (alreadyPaired) "Annuler" else "Plus tard", onLater, Modifier.fillMaxWidth(), color = Color.Transparent, ink = Colors.ink, height = 52.dp)
        }
    }
}

@Composable
private fun Step(number: String, text: String) {
    Row(Modifier.padding(bottom = 18.dp), Arrangement.spacedBy(14.dp)) {
        Box(Modifier.size(32.dp).clip(RoundedCornerShape(16.dp)).background(Colors.greenTint), Alignment.Center) {
            Text(number, color = Colors.greenInk, style = Type.label)
        }
        Text(text, Modifier.weight(1f).padding(top = 3.dp), style = Type.lead)
    }
}

@Composable
fun ScanScreen(connecting: Boolean, error: String?, onClose: () -> Unit, onRetry: () -> Unit, camera: @Composable (Modifier) -> Unit) {
    CameraFrame("Code du PC", onClose, {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Text(
                error ?: if (connecting) "Connexion au PC…" else "Placez le code du PC dans l’image.",
                Modifier.semantics { liveRegion = LiveRegionMode.Polite }, Color.White, style = Type.lead, textAlign = TextAlign.Center,
            )
            if (error != null) ActionButton("Réessayer", onRetry, color = Color.White, ink = Colors.ink, height = 56.dp, radius = 18.dp)
        }
    }, camera)
}
