package io.github.som401.clientportfolio.sync

import android.content.Context
import android.net.ConnectivityManager
import android.net.LinkProperties
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import java.net.DatagramSocket
import java.net.HttpURLConnection
import java.net.Inet4Address
import java.net.InetAddress
import java.net.Proxy
import java.net.URL
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeoutOrNull

/** The network that the PC is on. */
interface Lan {
    fun open(url: URL): HttpURLConnection
    fun bind(socket: DatagramSocket)
    fun broadcastAddresses(): List<InetAddress>
}

/**
 * Goes through the Wi-Fi even when Android prefers mobile data, which it does
 * when the Wi-Fi has no internet access.
 */
class WifiLan(private val network: Network, private val links: LinkProperties?) : Lan {
    override fun open(url: URL) = network.openConnection(url, Proxy.NO_PROXY) as HttpURLConnection
    override fun bind(socket: DatagramSocket) = network.bindSocket(socket)
    override fun broadcastAddresses(): List<InetAddress> =
        links?.linkAddresses.orEmpty().mapNotNull { link -> (link.address as? Inet4Address)?.let { broadcast(it, link.prefixLength) } } +
            InetAddress.getByName("255.255.255.255")
}

fun broadcast(address: InetAddress, prefix: Int): InetAddress {
    val ip = address.address.fold(0) { value, byte -> (value shl 8) or (byte.toInt() and 0xff) }
    val hostBits = if (prefix >= 32) 0 else -1 ushr prefix
    val last = ip or hostBits
    return InetAddress.getByAddress(ByteArray(4) { (last ushr (24 - 8 * it)).toByte() })
}

/** Follows the Wi-Fi connection while the app is running. */
class WifiWatcher(context: Context) {
    private val manager = context.getSystemService(ConnectivityManager::class.java)
    private val state = MutableStateFlow<Network?>(null)
    val network: StateFlow<Network?> get() = state

    init {
        val wifi = NetworkRequest.Builder().addTransportType(NetworkCapabilities.TRANSPORT_WIFI).build()
        manager.registerNetworkCallback(wifi, object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                state.value = network
            }

            override fun onLost(network: Network) {
                state.compareAndSet(network, null)
            }
        })
    }

    /** null without Wi-Fi. Waits a little, because Android reports the network shortly after the app starts. */
    suspend fun lan(): Lan? {
        val network = withTimeoutOrNull(1500) { state.filterNotNull().first() } ?: return null
        return WifiLan(network, manager.getLinkProperties(network))
    }
}
