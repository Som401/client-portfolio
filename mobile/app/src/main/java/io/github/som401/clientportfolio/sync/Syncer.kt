package io.github.som401.clientportfolio.sync

import io.github.som401.clientportfolio.data.ClientStore
import io.github.som401.clientportfolio.data.LastSync
import io.github.som401.clientportfolio.data.Pairing
import io.github.som401.clientportfolio.data.PendingClient
import io.github.som401.clientportfolio.data.Settings
import java.io.IOException
import java.time.Instant
import java.time.temporal.ChronoUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

enum class Link { UNKNOWN, NO_WIFI, SEARCHING, NOT_FOUND, READY, PAIR_AGAIN }

enum class ItemState { WAITING, SENDING, SENT, REFUSED, FAILED }

data class SyncItem(val client: PendingClient, val state: ItemState)

/** One round of sending. The clients stay listed here after they have left the phone. */
data class Round(val items: List<SyncItem>, val finished: Boolean = false) {
    val sent get() = items.count { it.state == ItemState.SENT }

    fun with(id: String, to: ItemState) = copy(items = items.map { if (it.client.id == id) it.copy(state = to) else it })
    fun without(id: String) = copy(items = items.filter { it.client.id != id })
}

data class SyncState(val link: Link = Link.UNKNOWN, val round: Round? = null) {
    val sending get() = round != null && !round.finished
}

/** Sends the waiting clients to the PC and removes each one once the PC has confirmed it. */
class Syncer(
    private val store: ClientStore,
    private val settings: Settings,
    private val lan: suspend () -> Lan?,
    private val discoveryPort: Int = DISCOVERY_PORT,
    /** Called after a round in which the PC confirmed at least one client. */
    private val onSent: () -> Unit = {},
) {
    private val lock = Mutex()
    private val current = MutableStateFlow(SyncState())
    val state: StateFlow<SyncState> get() = current

    /** Throws a PcException. */
    suspend fun pair(qr: QrContent, phoneName: String): Unit = lock.withLock {
        withContext(Dispatchers.IO) {
            val network = lan() ?: throw PcException(Problem.UNREACHABLE)
            settings.setPairing(PcClient(network, discoveryPort).pair(qr, phoneName))
            current.value = SyncState(Link.READY)
        }
    }

    /** Looks for the PC, then sends what is waiting. Does nothing without a pairing. */
    suspend fun sync(): Unit = lock.withLock {
        withContext(Dispatchers.IO) {
            val pairing = settings.pairing.value ?: return@withContext
            current.value = SyncState(Link.SEARCHING)
            var link = Link.NOT_FOUND
            try {
                link = attempt(pairing)
            } finally {
                current.update { it.copy(link = link, round = it.round?.copy(finished = true)) }
            }
        }
    }

    private suspend fun attempt(pairing: Pairing): Link {
        val pc = PcClient(lan() ?: return Link.NO_WIFI, discoveryPort)
        val endpoint = pc.find(pairing) ?: return Link.NOT_FOUND
        try {
            pc.check(pairing, endpoint)
            // The encrypted answer has proved that this address is the paired PC.
            val found = pairing.copy(host = endpoint.host, port = endpoint.port)
            if (found != pairing) settings.setPairing(found)
            current.update { it.copy(link = Link.READY) }
            sendAll(pc, found, endpoint)
            return Link.READY
        } catch (error: PcException) {
            return if (error.problem == Problem.UNAUTHORIZED) Link.PAIR_AGAIN else Link.NOT_FOUND
        }
    }

    private suspend fun sendAll(pc: PcClient, pairing: Pairing, endpoint: Endpoint) {
        val clients = store.clients.value
        if (clients.isEmpty()) return
        current.update { it.copy(round = Round(clients.map { client -> SyncItem(client, ItemState.WAITING) })) }
        try {
            for (id in clients.map { it.id }) {
                currentCoroutineContext().ensureActive()
                sendOne(pc, pairing, endpoint, id)
            }
        } finally {
            val sent = current.value.round?.sent ?: 0
            if (sent > 0) {
                settings.setLastSync(LastSync(Instant.now().truncatedTo(ChronoUnit.SECONDS).toString(), sent))
                onSent()
            }
        }
    }

    /** Throws only when the rest of the round has no chance either. */
    private fun sendOne(pc: PcClient, pairing: Pairing, endpoint: Endpoint, id: String) {
        // Marked before anything is read, so that an edit from now on takes a new id.
        store.update(id) { it.copy(maybeSent = true) }
        // Read again: the user may have changed or deleted it since the round began.
        val client = store.clients.value.find { it.id == id } ?: return round { it.without(id) }
        round { it.with(id, ItemState.SENDING) }
        val photo = try {
            store.photo(client)
        } catch (_: IOException) {
            // Unreadable or just edited: it stays on the phone, the others go on.
            return round { it.with(id, ItemState.FAILED) }
        }
        try {
            pc.send(pairing, endpoint, wireClient(client, photo))
        } catch (error: PcException) {
            if (error.problem == Problem.INVALID) {
                store.update(id) { it.copy(refused = true) }
                return round { it.with(id, ItemState.REFUSED) }
            }
            round { it.with(id, ItemState.FAILED) }
            throw error
        }
        store.remove(id)
        round { it.with(id, ItemState.SENT) }
    }

    private fun round(change: (Round) -> Round) = current.update { it.copy(round = it.round?.let(change)) }
}
