package io.github.som401.clientportfolio.sync

import io.github.som401.clientportfolio.data.PendingClient
import java.security.SecureRandom
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/** The messages of docs/sync-protocol.md. */
val protocolJson = Json {
    ignoreUnknownKeys = true
    encodeDefaults = true
}

@Serializable
data class QrContent(val v: Int, val pc: String, val hosts: List<String>, val port: Int, val secret: String)

@Serializable
data class PairRequest(val name: String)

@Serializable
data class PairReply(val device: String, val key: String)

/** The unencrypted answer of the PC to a ping or a broadcast. */
@Serializable
data class Hello(val app: String = "", val v: Int = 0, val pc: String = "", val port: Int = 0)

@Serializable
object PingRequest

@Serializable
data class PingReply(val ok: Boolean = false)

@Serializable
data class ClientReply(val status: String = "")

@Serializable
data class WireClient(
    val id: String,
    val name: String,
    val phone: String,
    val address: String,
    val tags: List<String>,
    val createdAt: String,
    val photo: String?,
)

fun wireClient(client: PendingClient, photo: ByteArray?) = WireClient(
    client.id, client.name, client.phone, client.address, client.tags, client.createdAt,
    photo?.let { Base64.getEncoder().encodeToString(it) },
)

fun fromBase64Url(text: String): ByteArray = Base64.getUrlDecoder().decode(text)

private const val QR_PREFIX = "clientportfolio://pair?d="

/** null when the text is not a pairing code of the PC app. */
fun parseQr(text: String): QrContent? {
    if (!text.startsWith(QR_PREFIX)) return null
    return runCatching {
        protocolJson.decodeFromString<QrContent>(String(fromBase64Url(text.removePrefix(QR_PREFIX))))
            .takeIf { it.v == 1 && it.hosts.isNotEmpty() && it.port in 1..65535 && fromBase64Url(it.secret).size == 32 }
    }.getOrNull()
}

/** Section 3: nonce | ciphertext | tag. */
object Envelope {
    private const val NONCE = 12
    private const val TAG = 16
    private val random = SecureRandom()

    fun requestAad(path: String, device: String) = "v1|request|$path|$device"

    fun responseAad(path: String, device: String, request: ByteArray): String {
        val nonce = Base64.getUrlEncoder().withoutPadding().encodeToString(request.copyOf(NONCE))
        return "v1|response|$path|$device|$nonce"
    }

    fun seal(key: ByteArray, plain: ByteArray, aad: String): ByteArray {
        val nonce = ByteArray(NONCE).also(random::nextBytes)
        val cipher = cipher(Cipher.ENCRYPT_MODE, key, nonce)
        cipher.updateAAD(aad.toByteArray())
        return nonce + cipher.doFinal(plain)
    }

    /** Throws if the content, the key or the AAD is wrong. */
    fun open(key: ByteArray, body: ByteArray, aad: String): ByteArray {
        require(body.size >= NONCE + TAG)
        val cipher = cipher(Cipher.DECRYPT_MODE, key, body.copyOf(NONCE))
        cipher.updateAAD(aad.toByteArray())
        return cipher.doFinal(body, NONCE, body.size - NONCE)
    }

    private fun cipher(mode: Int, key: ByteArray, nonce: ByteArray) =
        Cipher.getInstance("AES/GCM/NoPadding").apply { init(mode, SecretKeySpec(key, "AES"), GCMParameterSpec(TAG * 8, nonce)) }
}
