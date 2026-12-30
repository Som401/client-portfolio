package io.github.som401.clientportfolio

import io.github.som401.clientportfolio.data.cleanTags
import io.github.som401.clientportfolio.data.initials
import io.github.som401.clientportfolio.sync.Envelope
import io.github.som401.clientportfolio.sync.broadcast
import io.github.som401.clientportfolio.sync.parseQr
import io.github.som401.clientportfolio.ui.whenText
import java.net.InetAddress
import java.time.LocalDate
import java.time.ZoneId
import java.util.Base64
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Test

class PartsTest {
    private fun qr(json: String) = "clientportfolio://pair?d=" + Base64.getUrlEncoder().withoutPadding().encodeToString(json.toByteArray())
    private val secret = Base64.getUrlEncoder().withoutPadding().encodeToString(ByteArray(32))

    @Test
    fun `reads only pairing codes of version 1`() {
        fun code(v: Int = 1, hosts: String = "\"192.168.1.20\"", key: String = secret) =
            qr("""{"v":$v,"pc":"p","hosts":[$hosts],"port":47800,"secret":"$key"}""")
        assertNotNull(parseQr(code()))
        for (wrong in listOf(code(v = 2), code(hosts = ""), code(key = "AAAA"), qr("[]"), "https://example.com", "clientportfolio://pair?d=%%")) {
            assertNull(wrong, parseQr(wrong))
        }
    }

    @Test
    fun `encryption round trips and rejects another key or context`() {
        val key = ByteArray(32) { 7 }
        val sealed = Envelope.seal(key, "é".toByteArray(), "a")
        assertArrayEquals("é".toByteArray(), Envelope.open(key, sealed, "a"))
        assertThrows(Exception::class.java) { Envelope.open(key, sealed, "b") }
        assertThrows(Exception::class.java) { Envelope.open(ByteArray(32), sealed, "a") }
        assertThrows(Exception::class.java) { Envelope.open(key, ByteArray(5), "a") }
    }

    @Test
    fun `broadcast address`() {
        fun of(ip: String, prefix: Int) = broadcast(InetAddress.getByName(ip), prefix).hostAddress
        assertEquals("192.168.1.255", of("192.168.1.20", 24))
        assertEquals("172.16.255.255", of("172.16.3.4", 16))
        assertEquals("10.0.0.63", of("10.0.0.33", 26))
        assertEquals("10.0.0.33", of("10.0.0.33", 32))
    }

    @Test
    fun `small texts`() {
        assertEquals(listOf("Fiat", "Filtres"), cleanTags(listOf(" Fiat ", "", "fiat", "Filtres")))
        assertEquals("HT", initials("  hédi  trabelsi ben"))
        assertEquals("?", initials(" "))
        val zone = ZoneId.of("Africa/Tunis")
        val day = LocalDate.of(2026, 12, 31)
        assertEquals("Aujourd’hui, 00:20", whenText("2026-12-30T23:20:00Z", day, zone))
        assertEquals("Hier, 16:20", whenText("2026-12-30T15:20:00Z", day, zone))
        assertEquals("3 mars, 10:00", whenText("2026-03-03T09:00:00Z", day, zone))
    }
}
