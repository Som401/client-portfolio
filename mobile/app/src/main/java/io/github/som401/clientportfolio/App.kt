package io.github.som401.clientportfolio

import android.app.Application
import io.github.som401.clientportfolio.data.AndroidKeyBox
import io.github.som401.clientportfolio.data.ClientStore
import io.github.som401.clientportfolio.data.KeyBox
import io.github.som401.clientportfolio.data.Settings
import io.github.som401.clientportfolio.data.UsbExport
import io.github.som401.clientportfolio.sync.SyncWorker
import io.github.som401.clientportfolio.sync.Syncer
import io.github.som401.clientportfolio.sync.WifiWatcher
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.launch

open class App : Application() {
    /** Outlives the screens, so that closing the app does not cut a transfer short. */
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    lateinit var store: ClientStore
        private set
    lateinit var settings: Settings
        private set
    lateinit var export: UsbExport
        private set
    lateinit var syncer: Syncer
        private set

    protected open fun keyBox(): KeyBox = AndroidKeyBox()

    override fun onCreate() {
        super.onCreate()
        store = ClientStore(File(filesDir, "clients"))
        settings = Settings(this, keyBox())
        export = UsbExport(this, store, settings)
        val wifi = WifiWatcher(this)
        syncer = Syncer(store, settings, wifi::lan, onSent = export::deleteIfConfirmed)
        // While the app is still in memory, joining the office Wi-Fi sends at once.
        scope.launch {
            wifi.network.filterNotNull().collect { if (store.clients.value.isNotEmpty()) syncer.sync() }
        }
    }

    fun scheduleSync() = SyncWorker.schedule(this)
}
