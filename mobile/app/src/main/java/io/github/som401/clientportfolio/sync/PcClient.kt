package io.github.som401.clientportfolio.sync

import io.github.som401.clientportfolio.data.Pairing
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.SocketTimeoutException
import java.net.URL
import kotlinx.serialization.KSerializer

const val DISCOVERY_PORT = 47801
private const val MAX_REPLY = 64 * 1024

enum class Problem { UNREACHABLE, UNAUTHORIZED, PAIRING_EXPIRED, INVALID, FAILED }

class PcException(val problem: Problem, cause: Throwable? = null) : IOException(problem.name, cause)

data class Endpoint(val host: String, val port: Int)

/** Talks to the PC app. Every call blocks, and fails with a PcException. */
class PcClient(private val lan: Lan, private val discoveryPort: Int = DISCOVERY_PORT) {
    fun pair(qr: QrContent, phoneName: String): Pairing {
        val endpoint = qr.hosts.map { Endpoint(it, qr.port) }.firstOrNull { answers(it, qr.pc) }
            ?: discover(qr.pc)
            ?: throw PcException(Problem.UNREACHABLE)
        val reply = post(
            endpoint, "/v1/pair", "pairing", fromBase64Url(qr.secret),
            PairRequest(phoneName.trim().take(100).ifEmpty { "Téléphone" }), PairRequest.serializer(), PairReply.serializer(),
        )
        return Pairing(qr.pc, endpoint.host, endpoint.port, reply.device, reply.key)
    }

    /** Section 2: the last address, then a broadcast. This is not proof, only an encrypted reply is. */
    fun find(pairing: Pairing): Endpoint? {
        val last = Endpoint(pairing.host, pairing.port)
        return if (answers(last, pairing.pc)) last else discover(pairing.pc)
    }

    fun check(pairing: Pairing, endpoint: Endpoint) {
        val reply = post(
            endpoint, "/v1/ping", pairing.device, fromBase64Url(pairing.key),
            PingRequest, PingRequest.serializer(), PingReply.serializer(),
        )
        if (!reply.ok) throw PcException(Problem.FAILED)
    }

    /** Returns only if the PC has the client: the caller may then delete it. */
    fun send(pairing: Pairing, endpoint: Endpoint, client: WireClient) {
        val reply = post(
            endpoint, "/v1/clients", pairing.device, fromBase64Url(pairing.key),
            client, WireClient.serializer(), ClientReply.serializer(),
        )
        if (reply.status != "saved" && reply.status != "already") throw PcException(Problem.FAILED)
    }

    private fun answers(endpoint: Endpoint, pc: String): Boolean = try {
        val connection = lan.open(url(endpoint, "/v1/ping")).apply {
            connectTimeout = 2_000
            readTimeout = 3_000
            instanceFollowRedirects = false
        }
        try {
            connection.responseCode == 200 && hello(connection.inputStream.use { it.readUpTo(MAX_REPLY) }, pc) != null
        } finally {
            connection.disconnect()
        }
    } catch (_: IOException) {
        false
    }

    private fun hello(bytes: ByteArray, pc: String): Hello? =
        runCatching { protocolJson.decodeFromString<Hello>(String(bytes)) }.getOrNull()
            ?.takeIf { it.app == "client-portfolio" && it.v == 1 && it.pc.equals(pc, ignoreCase = true) }

    private fun discover(pc: String): Endpoint? = try {
        DatagramSocket().use { socket ->
            lan.bind(socket)
            socket.broadcast = true
            val question = "client-portfolio?1 $pc".toByteArray()
            repeat(3) {
                for (address in lan.broadcastAddresses()) {
                    runCatching { socket.send(DatagramPacket(question, question.size, address, discoveryPort)) }
                }
                listen(socket, pc)?.let { return it }
            }
            null
        }
    } catch (_: IOException) {
        null
    }

    private fun listen(socket: DatagramSocket, pc: String): Endpoint? {
        val end = System.nanoTime() + 1_000_000_000
        while (true) {
            val left = (end - System.nanoTime()) / 1_000_000
            if (left <= 0) return null
            socket.soTimeout = left.toInt()
            val packet = DatagramPacket(ByteArray(2048), 2048)
            try {
                socket.receive(packet)
            } catch (_: SocketTimeoutException) {
                return null
            }
            val hello = hello(packet.data.copyOf(packet.length), pc) ?: continue
            if (hello.port in 1..65535) return Endpoint(packet.address.hostAddress!!, hello.port)
        }
    }

    private fun <Q, A> post(
        endpoint: Endpoint, path: String, device: String, key: ByteArray,
        question: Q, questionType: KSerializer<Q>, answerType: KSerializer<A>,
    ): A {
        val body = Envelope.seal(key, protocolJson.encodeToString(questionType, question).toByteArray(), Envelope.requestAad(path, device))
        try {
            val connection = lan.open(url(endpoint, path)).apply {
                requestMethod = "POST"
                doOutput = true
                connectTimeout = 4_000
                readTimeout = 30_000
                instanceFollowRedirects = false
                setFixedLengthStreamingMode(body.size)
                setRequestProperty("Content-Type", "application/octet-stream")
                setRequestProperty("X-Device", device)
            }
            try {
                connection.outputStream.use { it.write(body) }
                val status = connection.responseCode
                if (status != 200) throw PcException(problem(status))
                val sealed = connection.inputStream.use { it.readUpTo(MAX_REPLY) }
                val plain = Envelope.open(key, sealed, Envelope.responseAad(path, device, body))
                return protocolJson.decodeFromString(answerType, String(plain))
            } finally {
                connection.disconnect()
            }
        } catch (error: PcException) {
            throw error
        } catch (error: IOException) {
            throw PcException(Problem.UNREACHABLE, error)
        } catch (error: Exception) {
            // A reply that does not decrypt or parse proves nothing.
            throw PcException(Problem.FAILED, error)
        }
    }

    private fun problem(status: Int) = when (status) {
        400, 413 -> Problem.INVALID
        401 -> Problem.UNAUTHORIZED
        403 -> Problem.PAIRING_EXPIRED
        else -> Problem.FAILED
    }

    private fun url(endpoint: Endpoint, path: String) = URL("http", endpoint.host, endpoint.port, path)
}

/** InputStream.readNBytes needs Android 13. */
private fun InputStream.readUpTo(max: Int): ByteArray {
    val out = ByteArrayOutputStream()
    val buffer = ByteArray(8192)
    while (true) {
        val count = read(buffer)
        if (count < 0) return out.toByteArray()
        out.write(buffer, 0, count)
        if (out.size() > max) throw IOException("reply too large")
    }
}
