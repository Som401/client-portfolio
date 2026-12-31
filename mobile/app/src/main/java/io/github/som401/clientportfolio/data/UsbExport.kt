package io.github.som401.clientportfolio.data

import android.content.ContentValues
import android.content.Context
import android.os.Environment
import android.provider.MediaStore.Downloads
import androidx.core.net.toUri
import io.github.som401.clientportfolio.sync.protocolJson
import io.github.som401.clientportfolio.sync.wireClient
import java.io.IOException
import java.io.OutputStream
import java.time.LocalDate

/** The file for the USB cable, docs/sync-protocol.md section 6. */
class UsbExport(private val context: Context, private val store: ClientStore, private val settings: Settings) {
    /** Writes every waiting client to the Download folder, and returns the name of the file. */
    fun write(): String {
        val clients = store.clients.value
        // Marked first, so that an edit from now on takes a new id.
        clients.forEach { client -> store.update(client.id) { it.copy(maybeSent = true) } }
        val resolver = context.contentResolver
        val wanted = "nouveaux-clients-${LocalDate.now()}.clients.json"
        val uri = resolver.insert(
            Downloads.EXTERNAL_CONTENT_URI,
            ContentValues().apply {
                put(Downloads.DISPLAY_NAME, wanted)
                put(Downloads.MIME_TYPE, "application/json")
                put(Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                put(Downloads.IS_PENDING, 1)
            },
        ) ?: throw IOException("insert failed")
        try {
            val out = resolver.openOutputStream(uri) ?: throw IOException("open failed")
            out.buffered().use { writeExport(it, clients, store::photo) }
            resolver.update(uri, ContentValues().apply { put(Downloads.IS_PENDING, 0) }, null, null)
        } catch (error: Exception) {
            resolver.delete(uri, null, null)
            throw error
        }
        deleteFile()
        // Android adds a number when the name is taken.
        val name = resolver.query(uri, arrayOf(Downloads.DISPLAY_NAME), null, null, null)
            ?.use { if (it.moveToFirst()) it.getString(0) else null } ?: wanted
        settings.exported = ExportedFile(uri.toString(), name, clients.map { it.id })
        return name
    }

    /** The file is not encrypted, so it goes once nothing in it is waiting any more. */
    fun deleteIfConfirmed() {
        val ids = settings.exported?.ids ?: return
        if (store.clients.value.none { it.id in ids }) deleteFile()
    }

    private fun deleteFile() {
        val file = settings.exported ?: return
        // The user may have deleted it already.
        runCatching { context.contentResolver.delete(file.uri.toUri(), null, null) }
        settings.exported = null
    }
}

/** One client at a time, so that many photos never sit in memory together. */
fun writeExport(out: OutputStream, clients: List<PendingClient>, photo: (PendingClient) -> ByteArray?) {
    out.write("""{"format":"client-portfolio-export","v":1,"clients":[""".toByteArray())
    clients.forEachIndexed { index, client ->
        if (index > 0) out.write(','.code)
        out.write(protocolJson.encodeToString(wireClient(client, photo(client))).toByteArray())
    }
    out.write("]}".toByteArray())
}
