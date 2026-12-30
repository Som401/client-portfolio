package io.github.som401.clientportfolio.ui

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.Text
import androidx.compose.material3.ripple
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.som401.clientportfolio.data.initials
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** Clickable, and shrinks a little under the finger. */
@Composable
fun Modifier.pressable(shape: Shape, color: Color, role: Role = Role.Button, onClick: () -> Unit): Modifier {
    val source = remember { MutableInteractionSource() }
    val pressed by source.collectIsPressedAsState()
    val scale by animateFloatAsState(if (pressed) 0.97f else 1f, spring(stiffness = Spring.StiffnessMediumLow), label = "press")
    return scale(scale).clip(shape).background(color).clickable(source, ripple(), role = role, onClick = onClick)
}

@Composable
fun ActionButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    color: Color = Colors.green,
    ink: Color = Color.White,
    height: Dp = 62.dp,
    radius: Dp = 20.dp,
    padding: Dp = 18.dp,
    style: TextStyle = Type.strong,
    icon: ImageVector? = null,
) {
    Row(
        modifier.pressable(RoundedCornerShape(radius), color, onClick = onClick).heightIn(min = height).padding(horizontal = padding, vertical = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) Icon(icon, null, Modifier.size(26.dp), ink)
        Text(text, color = ink, style = style, textAlign = TextAlign.Center)
    }
}

@Composable
fun RoundButton(icon: ImageVector, label: String, onClick: () -> Unit, modifier: Modifier = Modifier, color: Color = Colors.grey, ink: Color = Colors.ink) {
    Box(modifier.pressable(CircleShape, color, onClick = onClick).size(48.dp), contentAlignment = Alignment.Center) {
        Icon(icon, label, Modifier.size(22.dp), ink)
    }
}

/** The face of a client, or their initials. */
@Composable
fun Face(photo: Bitmap?, name: String, modifier: Modifier = Modifier) {
    if (photo != null) {
        Image(remember(photo) { photo.asImageBitmap() }, null, modifier, contentScale = ContentScale.Crop)
    } else {
        Box(modifier.background(Color(0xFFDDE3DE)), contentAlignment = Alignment.Center) {
            CompositionLocalProvider(LocalContentColor provides Color(0xFF3F4A43)) { Text(initials(name), style = Type.strong.copy(fontSize = 24.sp)) }
        }
    }
}

/** Decodes off the main thread, at about the size needed. */
@Composable
fun photoOf(file: File?, side: Int): Bitmap? {
    val stamp = file?.lastModified()
    val bitmap by produceState<Bitmap?>(null, file, stamp) {
        // The file goes when the PC confirms the client: the picture already shown stays.
        value = file?.let { withContext(Dispatchers.IO) { decode(it.path, side) } } ?: value
    }
    return bitmap.takeIf { file != null }
}

private fun decode(path: String, side: Int): Bitmap? {
    val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(path, size)
    val smallest = minOf(size.outWidth, size.outHeight)
    return BitmapFactory.decodeFile(path, BitmapFactory.Options().apply { inSampleSize = maxOf(1, smallest / side) })
}
