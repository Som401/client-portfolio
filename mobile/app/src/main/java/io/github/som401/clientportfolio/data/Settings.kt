package io.github.som401.clientportfolio.data

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import androidx.core.content.edit
import java.security.KeyStore
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/** What the phone remembers about the office PC. */
@Serializable
data class Pairing(val pc: String, val host: String, val port: Int, val device: String, val key: String)

@Serializable
data class LastSync(val at: String, val count: Int)

@Serializable
data class ExportedFile(val uri: String, val name: String, val ids: List<String>)

/** Encrypts the pairing at rest. */
interface KeyBox {
    fun seal(plain: ByteArray): ByteArray
    fun open(sealed: ByteArray): ByteArray
}

class AndroidKeyBox : KeyBox {
    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
            init(
                KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setKeySize(256)
                    .build(),
            )
            generateKey()
        }
    }

    override fun seal(plain: ByteArray): ByteArray {
        val cipher = Cipher.getInstance(MODE).apply { init(Cipher.ENCRYPT_MODE, key()) }
        return cipher.iv + cipher.doFinal(plain)
    }

    override fun open(sealed: ByteArray): ByteArray {
        val cipher = Cipher.getInstance(MODE)
        cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, sealed, 0, 12))
        return cipher.doFinal(sealed, 12, sealed.size - 12)
    }

    private companion object {
        const val ALIAS = "pairing"
        const val MODE = "AES/GCM/NoPadding"
    }
}

class Settings(context: Context, private val keyBox: KeyBox) {
    private val prefs = context.getSharedPreferences("settings", Context.MODE_PRIVATE)
    private val pairingState = MutableStateFlow(readPairing())
    private val lastSyncState = MutableStateFlow(read<LastSync>("lastSync"))

    val pairing: StateFlow<Pairing?> get() = pairingState
    val lastSync: StateFlow<LastSync?> get() = lastSyncState

    fun setPairing(value: Pairing) {
        val sealed = keyBox.seal(Json.encodeToString(value).toByteArray())
        prefs.edit(commit = true) { putString("pairing", Base64.getEncoder().encodeToString(sealed)) }
        pairingState.value = value
    }

    fun setLastSync(value: LastSync) {
        prefs.edit { putString("lastSync", Json.encodeToString(value)) }
        lastSyncState.value = value
    }

    /** Keywords typed by hand before, most recent first. */
    var ownTags: List<String>
        get() = read<List<String>>("ownTags").orEmpty()
        set(value) = prefs.edit { putString("ownTags", Json.encodeToString(value.take(12))) }

    var batteryAsked: Boolean
        get() = prefs.getBoolean("batteryAsked", false)
        set(value) = prefs.edit { putBoolean("batteryAsked", value) }

    var exported: ExportedFile?
        get() = read<ExportedFile>("exported")
        set(value) = prefs.edit { putString("exported", value?.let { Json.encodeToString(it) }) }

    /** null also when the key is gone, for example after a phone reset: the user pairs again. */
    private fun readPairing(): Pairing? = runCatching {
        prefs.getString("pairing", null)?.let {
            Json.decodeFromString<Pairing>(String(keyBox.open(Base64.getDecoder().decode(it))))
        }
    }.getOrNull()

    private inline fun <reified T> read(name: String): T? =
        prefs.getString(name, null)?.let { runCatching { Json.decodeFromString<T>(it) }.getOrNull() }
}
