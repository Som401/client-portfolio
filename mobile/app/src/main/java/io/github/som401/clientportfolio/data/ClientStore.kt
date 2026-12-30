package io.github.som401.clientportfolio.data

import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.util.UUID
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.serialization.json.Json

/**
 * The clients waiting on the phone: one JSON file and one JPEG per client.
 * A client leaves this store only when the user deletes it or the PC confirms it.
 */
class ClientStore(private val dir: File) {
    private val json = Json { ignoreUnknownKeys = true }
    private val state: MutableStateFlow<List<PendingClient>>

    /** Newest first. */
    val clients: StateFlow<List<PendingClient>> get() = state

    init {
        dir.mkdirs()
        val files = dir.listFiles().orEmpty()
        files.filter { it.extension == "tmp" }.forEach { it.delete() }
        // A file that can't be read is kept on disk, never deleted.
        val loaded = files.filter { it.extension == "json" }.mapNotNull { file ->
            runCatching { json.decodeFromString<PendingClient>(file.readText()) }.getOrNull()
        }
        state = MutableStateFlow(sorted(loaded))
    }

    fun photoFile(id: String) = File(dir, "$id.jpg")

    fun photo(client: PendingClient): ByteArray? = if (client.hasPhoto) photoFile(client.id).readBytes() else null

    @Synchronized
    fun add(client: PendingClient, photo: ByteArray?): PendingClient {
        val saved = client.copy(hasPhoto = photo != null)
        // The photo goes first, so that a crash in between never leaves a client without its photo.
        if (photo != null) writeSafely(photoFile(saved.id), photo)
        writeClient(saved)
        if (photo == null) photoFile(saved.id).delete()
        publish(state.value.filter { it.id != saved.id } + saved)
        return saved
    }

    /** Saves an edit, even if the PC confirmed the old version, and so removed it, in the meantime. */
    @Synchronized
    fun edit(id: String, changed: PendingClient, photo: ByteArray?): PendingClient {
        val current = state.value.find { it.id == id }
        val keepId = current != null && !current.maybeSent
        val newId = if (keepId) id else UUID.randomUUID().toString()
        val saved = add(changed.copy(id = newId, maybeSent = false, refused = false), photo)
        if (!keepId) remove(id)
        return saved
    }

    @Synchronized
    fun remove(id: String) {
        File(dir, "$id.json").delete()
        photoFile(id).delete()
        publish(state.value.filter { it.id != id })
    }

    @Synchronized
    fun update(id: String, change: (PendingClient) -> PendingClient) {
        val current = state.value.find { it.id == id } ?: return
        val next = change(current)
        if (next == current) return
        writeClient(next)
        publish(state.value.map { if (it.id == id) next else it })
    }

    private fun writeClient(client: PendingClient) =
        writeSafely(File(dir, "${client.id}.json"), json.encodeToString(client).toByteArray())

    private fun publish(clients: List<PendingClient>) {
        state.value = sorted(clients)
    }

    private fun sorted(clients: List<PendingClient>) = clients.sortedByDescending { it.createdAt }
}

/** Replaces the file in one step, after its content has reached the disk. */
fun writeSafely(file: File, bytes: ByteArray) {
    val temp = File(file.path + ".tmp")
    FileOutputStream(temp).use {
        it.write(bytes)
        it.fd.sync()
    }
    if (!temp.renameTo(file)) throw IOException("rename failed")
}
