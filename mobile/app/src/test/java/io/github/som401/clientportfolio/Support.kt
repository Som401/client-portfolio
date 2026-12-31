package io.github.som401.clientportfolio

import com.sun.net.httpserver.HttpServer
import io.github.som401.clientportfolio.data.KeyBox
import io.github.som401.clientportfolio.data.PendingClient
import io.github.som401.clientportfolio.sync.Envelope
import io.github.som401.clientportfolio.sync.Lan
import io.github.som401.clientportfolio.sync.WireClient
import io.github.som401.clientportfolio.sync.protocolJson
import java.net.DatagramSocket
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Proxy
import java.net.URL
import java.util.Base64
import java.util.UUID

/** Robolectric has no Android Keystore. */
class TestApp : App() {
    override fun keyBox() = PlainKeyBox
}

object PlainKeyBox : KeyBox {
    override fun seal(plain: ByteArray) = plain
    override fun open(sealed: ByteArray) = sealed
}

/** The network of this computer. */
object LocalLan : Lan {
    override fun open(url: URL) = url.openConnection(Proxy.NO_PROXY) as HttpURLConnection
    override fun bind(socket: DatagramSocket) {}
    override fun broadcastAddresses(): List<InetAddress> = listOf(InetAddress.getByName("127.0.0.1"))
}

fun newClient(name: String = "Client Essai", createdAt: String = "2026-12-30T15:20:00Z") = PendingClient(
    UUID.randomUUID().toString(), name, "98 000 113", "Route de Mahdia km 11, Sfax", listOf("Fiat", "Filtres"), createdAt,
)

/** A PC that can misbehave. The real one is in e2e/run.mjs. */
class FakePc : AutoCloseable {
    val id: String = UUID.randomUUID().toString()
    val device: String = UUID.randomUUID().toString()
    val key = ByteArray(32) { it.toByte() }
    val received = mutableListOf<WireClient>()

    /** Returns the HTTP status and, for 200, the JSON to encrypt. */
    var onClient: (WireClient) -> Pair<Int, String> = { 200 to """{"status":"saved"}""" }
    var replyKey = key
    var dropReply = false

    private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0).apply {
        createContext("/") { exchange ->
            val path = exchange.requestURI.path
            val body = exchange.requestBody.readBytes()
            val (status, answer) = if (exchange.requestMethod == "GET") {
                200 to """{"app":"client-portfolio","v":1,"pc":"$id"}""".toByteArray()
            } else {
                val plain = Envelope.open(key, body, Envelope.requestAad(path, device))
                val (code, json) = if (path == "/v1/ping") 200 to """{"ok":true}""" else {
                    val client = protocolJson.decodeFromString<WireClient>(String(plain))
                    received += client
                    onClient(client)
                }
                code to if (code == 200) Envelope.seal(replyKey, json.toByteArray(), Envelope.responseAad(path, device, body)) else json.toByteArray()
            }
            if (!(dropReply && path == "/v1/clients")) {
                exchange.sendResponseHeaders(status, answer.size.toLong())
                exchange.responseBody.write(answer)
            }
            exchange.close()
        }
        start()
    }
    val port get() = server.address.port
    val keyText: String get() = Base64.getUrlEncoder().withoutPadding().encodeToString(key)

    override fun close() = server.stop(0)
}
