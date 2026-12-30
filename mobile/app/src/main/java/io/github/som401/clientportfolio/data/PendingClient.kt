package io.github.som401.clientportfolio.data

import kotlinx.serialization.Serializable

/** The limits of docs/sync-protocol.md, section 4. */
object Limits {
    const val NAME = 200
    const val PHONE = 50
    const val ADDRESS = 500
    const val TAGS = 50
    const val TAG = 100
    const val PHOTO_BYTES = 3 * 1024 * 1024
}

/** A client that the PC has not confirmed yet. */
@Serializable
data class PendingClient(
    val id: String,
    val name: String,
    val phone: String = "",
    val address: String = "",
    val tags: List<String> = emptyList(),
    /** ISO 8601, UTC. */
    val createdAt: String,
    val hasPhoto: Boolean = false,
    /**
     * The PC may already hold this version: it was sent or exported, and no confirmation came back.
     * The PC would ignore a changed version under the same id, so an edit then takes a new id.
     */
    val maybeSent: Boolean = false,
    /** The PC answered that the content is not valid. */
    val refused: Boolean = false,
) {
    val city get() = address.substringAfterLast(',').trim()
}

fun cleanTags(tags: List<String>): List<String> =
    tags.map { it.trim().take(Limits.TAG) }.filter { it.isNotEmpty() }.distinctBy { it.lowercase() }.take(Limits.TAGS)

fun initials(name: String): String =
    name.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }.take(2)
        .joinToString("") { String(Character.toChars(it.codePointAt(0))).uppercase() }.ifEmpty { "?" }
