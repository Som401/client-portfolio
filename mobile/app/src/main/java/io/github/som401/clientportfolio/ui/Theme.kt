package io.github.som401.clientportfolio.ui

import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import io.github.som401.clientportfolio.R

object Colors {
    val ground = Color(0xFFF1F2F0)
    val ink = Color(0xFF161A17)
    val soft = Color(0xFF4E5852)
    val faint = Color(0xFF56605A)
    val green = Color(0xFF1E6A42)
    val greenInk = Color(0xFF14502F)
    val greenTint = Color(0xFFDCE5DD)
    val grey = Color(0xFFE0E5E0)
    val line = Color(0xFFBFC7C1)
    val amber = Color(0xFF8A4B00)
    val red = Color(0xFF96261A)
    val redTint = Color(0xFFF6E9E6)
    val night = Color(0xFF101311)
    val nightRaised = Color(0xFF2A302C)
}

@OptIn(ExperimentalTextApi::class)
private val inter = FontFamily(
    listOf(400, 500, 600, 700).map {
        Font(R.font.inter, FontWeight(it), variationSettings = FontVariation.Settings(FontVariation.weight(it)))
    },
)

private val body = TextStyle(fontFamily = inter, fontSize = 17.sp, lineHeight = 1.4.em, color = Color.Unspecified)

object Type {
    val title = body.copy(fontSize = 34.sp, lineHeight = 1.1.em, letterSpacing = (-0.026).em, fontWeight = FontWeight.Bold)
    val heading = body.copy(fontSize = 27.sp, lineHeight = 1.15.em, letterSpacing = (-0.02).em, fontWeight = FontWeight.Bold)
    val lead = body.copy(fontSize = 18.sp)
    val strong = body.copy(fontSize = 18.sp, letterSpacing = (-0.01).em, fontWeight = FontWeight.SemiBold)
    val label = body.copy(fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
    val text = body.copy(fontSize = 16.sp)
    val small = body.copy(fontSize = 15.sp)
}

@Composable
fun AppTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = lightColorScheme(primary = Colors.green, background = Colors.ground, surface = Color.White, onSurface = Colors.ink)) {
        CompositionLocalProvider(LocalTextStyle provides body, LocalContentColor provides Colors.ink, content = content)
    }
}
