package io.github.som401.clientportfolio.ui

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/** "Aujourd’hui, 15:20", "Hier, 09:05", "3 janv., 11:00". */
fun whenText(iso: String, today: LocalDate = LocalDate.now(), zone: ZoneId = ZoneId.systemDefault()): String {
    val time = runCatching { Instant.parse(iso).atZone(zone) }.getOrNull() ?: return ""
    val day = when (time.toLocalDate()) {
        today -> "Aujourd’hui"
        today.minusDays(1) -> "Hier"
        else -> time.format(DateTimeFormatter.ofPattern("d MMM", Locale.FRENCH))
    }
    return "$day, ${time.format(DateTimeFormatter.ofPattern("HH:mm"))}"
}
