package io.github.som401.clientportfolio.ui

import android.graphics.BitmapFactory
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp

/** The dark screen around a camera view. */
@Composable
fun CameraFrame(title: String, onClose: () -> Unit, bottom: @Composable () -> Unit, view: @Composable (Modifier) -> Unit) {
    Column(Modifier.fillMaxSize().background(Colors.night).statusBarsPadding().navigationBarsPadding()) {
        Row(Modifier.fillMaxWidth().padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
            RoundButton(Icons.close, "Fermer", onClose, color = Colors.nightRaised, ink = Color.White)
            Text(title, Modifier.weight(1f).semantics { heading() }, Color.White, style = Type.strong, textAlign = TextAlign.Center)
            Spacer(Modifier.size(48.dp))
        }
        Box(Modifier.weight(1f).fillMaxWidth().padding(horizontal = 12.dp).clip(RoundedCornerShape(28.dp))) { view(Modifier.fillMaxSize()) }
        Box(Modifier.fillMaxWidth().heightIn(min = 150.dp).padding(20.dp), Alignment.Center) { bottom() }
    }
}

@Composable
fun PhotoScreen(
    shot: ByteArray?, onClose: () -> Unit, onSkip: () -> Unit, onRetake: () -> Unit, onKeep: () -> Unit,
    camera: @Composable (shoot: Int, modifier: Modifier) -> Unit,
) {
    if (shot != null) {
        val picture = remember(shot) { BitmapFactory.decodeByteArray(shot, 0, shot.size)?.asImageBitmap() }
        CameraFrame("La photo est bonne ?", onClose, {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                ActionButton("Reprendre", onRetake, Modifier.weight(1f), color = Colors.nightRaised, height = 60.dp, radius = 18.dp, padding = 8.dp)
                ActionButton("Garder la photo", onKeep, Modifier.weight(1.4f), color = Color.White, ink = Colors.ink, height = 60.dp, radius = 18.dp, padding = 8.dp)
            }
        }) { modifier -> if (picture != null) Image(picture, "Photo du client", modifier, contentScale = ContentScale.Crop) }
    } else {
        var shoot by remember { mutableIntStateOf(0) }
        CameraFrame("Photo du client", onClose, {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.weight(1f)) {
                    ActionButton("Sans photo", onSkip, color = Color.Transparent, height = 48.dp, radius = 14.dp, padding = 10.dp, style = Type.label)
                }
                Box(
                    Modifier.border(4.dp, Color.White, CircleShape).padding(9.dp).pressable(CircleShape, Color.White) { shoot++ }
                        .size(74.dp).semantics { contentDescription = "Prendre la photo" },
                )
                Spacer(Modifier.weight(1f))
            }
        }) { modifier -> camera(shoot, modifier) }
    }
}
