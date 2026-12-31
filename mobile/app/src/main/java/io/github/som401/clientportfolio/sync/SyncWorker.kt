package io.github.som401.clientportfolio.sync

import android.content.Context
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import io.github.som401.clientportfolio.App
import java.util.concurrent.TimeUnit

/** Sends the waiting clients while the app is closed. */
class SyncWorker(context: Context, parameters: WorkerParameters) : CoroutineWorker(context, parameters) {
    override suspend fun doWork(): Result {
        val app = applicationContext as App
        if (app.store.clients.value.isNotEmpty()) app.syncer.sync()
        // Away from the office is the normal case: the next period tries again.
        return Result.success()
    }

    companion object {
        const val NAME = "sync"

        /** 15 minutes is the shortest period that Android allows. */
        fun schedule(context: Context) {
            // Any Wi-Fi, even one without internet access.
            val wifi = NetworkRequest.Builder().addTransportType(NetworkCapabilities.TRANSPORT_WIFI).build()
            val request = PeriodicWorkRequestBuilder<SyncWorker>(15, TimeUnit.MINUTES)
                .setConstraints(Constraints.Builder().setRequiredNetworkRequest(wifi, NetworkType.CONNECTED).build())
                .build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(NAME, ExistingPeriodicWorkPolicy.KEEP, request)
        }
    }
}
