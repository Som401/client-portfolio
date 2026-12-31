package io.github.som401.clientportfolio.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.unit.dp

/** The stroke icons of the mock-up. */
object Icons {
    val camera = icon("M4 8h3.5L9 5.5h6L16.5 8H20v11H4z M12 10a3.3 3.3 0 1 0 0 6.6a3.3 3.3 0 0 0 0-6.6z")
    val wifi = icon("M3 9.5a13 13 0 0 1 18 0 M6.2 13a8.3 8.3 0 0 1 11.6 0 M9.3 16.3a3.9 3.9 0 0 1 5.4 0 M12 19.5v.01")
    val place = icon("M12 21c4-4.5 6.5-7.7 6.5-11a6.5 6.5 0 0 0-13 0c0 3.3 2.5 6.5 6.5 11z M12 7.8a2.2 2.2 0 1 0 0 4.4a2.2 2.2 0 0 0 0-4.4z")
    val close = icon("M6 6l12 12M18 6L6 18")
    val more = icon("M5 12h.01M12 12h.01M19 12h.01", 3f)
    val computer = icon("M4 5h16v11H4z M9 20h6 M12 16v4")
    val file = icon("M6 3.5h8l4 4v13H6z M14 3.5v4h4 M12 11v6 M9.5 14.5L12 17l2.5-2.5")
    val battery = icon("M4 8h14v8H4z M20.5 11v2 M7 11v2")

    private fun icon(path: String, width: Float = 2f) = ImageVector.Builder("icon", 24.dp, 24.dp, 24f, 24f)
        .addPath(
            addPathNodes(path), stroke = SolidColor(Color.Black), strokeLineWidth = width,
            strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round,
        ).build()
}
