package io.github.som401.clientportfolio

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import io.github.som401.clientportfolio.data.ClientStore
import io.github.som401.clientportfolio.data.Pairing
import io.github.som401.clientportfolio.data.Settings
import io.github.som401.clientportfolio.sync.ItemState
import io.github.som401.clientportfolio.sync.Link
import io.github.som401.clientportfolio.sync.Syncer
import java.io.File
import java.util.Base64
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** "Delete a client only after a response that decrypts and says saved or already." */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], application = Application::class)
class SyncerTest {
    @get:Rule
    val folder = TemporaryFolder()
    private val pc = FakePc()
    private val dir by lazy { File(folder.root, "clients") }
    private val store by lazy { ClientStore(dir) }
    private val settings = Settings(ApplicationProvider.getApplicationContext(), PlainKeyBox)
    private val syncer by lazy { Syncer(store, settings, { LocalLan }, discoveryPort = 9) }
    private val photo = byteArrayOf(0xff.toByte(), 0xd8.toByte(), 0xff.toByte(), 1)

    private fun pair() = settings.setPairing(Pairing(pc.id, "127.0.0.1", pc.port, pc.device, pc.keyText))
    private fun sync() = runBlocking { syncer.sync() }

    @After
    fun stop() = pc.close()

    @Test
    fun `sends everything, clears the phone and remembers when`() {
        pair()
        store.add(newClient("A"), photo)
        store.add(newClient("B"), null)
        pc.onClient = { 200 to if (it.name == "A") """{"status":"saved"}""" else """{"status":"already"}""" }
        sync()
        assertEquals(emptyList<Any>(), store.clients.value)
        assertEquals(emptyList<String>(), dir.list()!!.toList())
        assertArrayEquals(photo, Base64.getDecoder().decode(pc.received.single { it.name == "A" }.photo))
        assertNull(pc.received.single { it.name == "B" }.photo)
        assertEquals(2, settings.lastSync.value!!.count)
        assertEquals(Link.READY, syncer.state.value.link)
    }

    @Test
    fun `keeps the client when the reply is lost, and an edit then takes a new id`() {
        pair()
        val client = store.add(newClient("A"), photo)
        pc.dropReply = true
        sync()
        val kept = store.clients.value.single()
        assertEquals(client.id, kept.id)
        assertEquals(Link.NOT_FOUND, syncer.state.value.link)

        // The PC has the first version and would answer "already" to a change under the same id.
        val edited = store.edit(kept.id, kept.copy(phone = "98 000 999"), photo)
        assertNotEquals(client.id, edited.id)
        assertEquals(listOf(edited), store.clients.value)
        pc.dropReply = false
        sync()
        assertEquals("98 000 999", pc.received.last().phone)
        assertEquals(0, store.clients.value.size)
    }

    @Test
    fun `an edit before any sending keeps the id`() {
        val client = store.add(newClient("A"), photo)
        assertEquals(client.id, store.edit(client.id, client.copy(name = "B"), null).id)
        assertEquals("B", ClientStore(dir).clients.value.single().name)
        assertEquals(1, dir.list()!!.size)
    }

    @Test
    fun `an edit made while the client is being sent is not lost`() {
        pair()
        val client = store.add(newClient("A"), photo)
        pc.onClient = {
            if (it.name == "A") store.edit(client.id, client.copy(name = "B"), photo)
            200 to """{"status":"saved"}"""
        }
        sync()
        assertEquals("B", store.clients.value.single().name)
        sync()
        assertEquals(listOf("A", "B"), pc.received.map { it.name })
        assertEquals(0, store.clients.value.size)
    }

    @Test
    fun `keeps the client when the reply does not decrypt, or says something else`() {
        pair()
        store.add(newClient(), photo)
        pc.onClient = { 200 to """{"status":"maybe"}""" }
        sync()
        assertEquals(1, store.clients.value.size)
        pc.onClient = { 200 to """{"status":"saved"}""" }
        pc.replyKey = ByteArray(32)
        sync()
        assertEquals(1, store.clients.value.size)
    }

    @Test
    fun `a refused client stays and the others go on`() {
        pair()
        store.add(newClient("Bad", "2026-12-30T16:00:00Z"), null)
        store.add(newClient("Good", "2026-12-30T15:00:00Z"), null)
        pc.onClient = { if (it.name == "Bad") 400 to """{"error":"invalid"}""" else 200 to """{"status":"saved"}""" }
        sync()
        val left = store.clients.value.single()
        assertEquals("Bad", left.name)
        assertEquals(true, left.refused)
        assertEquals(listOf(ItemState.REFUSED, ItemState.SENT), syncer.state.value.round!!.items.map { it.state })
    }

    @Test
    fun `an unknown device keeps everything and asks to pair again`() {
        pair()
        store.add(newClient("A"), null)
        store.add(newClient("B"), null)
        pc.onClient = { 401 to """{"error":"unauthorized"}""" }
        sync()
        assertEquals(2, store.clients.value.size)
        assertEquals(1, pc.received.size)
        assertEquals(Link.PAIR_AGAIN, syncer.state.value.link)
    }

    @Test
    fun `without Wi-Fi nothing is lost`() {
        pair()
        store.add(newClient(), null)
        val offline = Syncer(store, settings, { null })
        runBlocking { offline.sync() }
        assertEquals(Link.NO_WIFI, offline.state.value.link)
        assertEquals(1, ClientStore(dir).clients.value.size)
    }

    @Test
    fun `the pairing survives a restart`() {
        pair()
        assertEquals(settings.pairing.value, Settings(ApplicationProvider.getApplicationContext(), PlainKeyBox).pairing.value)
    }
}
