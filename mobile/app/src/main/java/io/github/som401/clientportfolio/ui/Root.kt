package io.github.som401.clientportfolio.ui

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.os.PowerManager
import android.provider.Settings
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import androidx.core.view.WindowCompat
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.LifecycleStartEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.delay

@Composable
fun Root(model: MainViewModel) {
    val clients by model.clients.collectAsStateWithLifecycle()
    val sync by model.sync.collectAsStateWithLifecycle()
    val pairing by model.pairing.collectAsStateWithLifecycle()
    val lastSync by model.lastSync.collectAsStateWithLifecycle()
    val context = LocalContext.current

    LifecycleStartEffect(Unit) {
        model.lookForPc()
        onStopOrDispose {}
    }
    var backgroundAllowed by remember { mutableStateOf(true) }
    LifecycleResumeEffect(Unit) {
        backgroundAllowed = context.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(context.packageName)
        onPauseOrDispose {}
    }
    val allowBackground = {
        model.batteryAnswered()
        requestBackground(context)
    }

    BackHandler(model.screen != Screen.HOME && !(model.screen == Screen.PAIR && pairing == null && clients.isEmpty())) { model.back() }
    StatusBarIcons(dark = model.screen != Screen.PHOTO && model.screen != Screen.SCAN)

    Box(Modifier.fillMaxSize().background(Colors.ground)) {
        AnimatedContent(
            model.screen,
            transitionSpec = { (fadeIn() + slideInVertically { it / 24 }) togetherWith fadeOut() },
            label = "screen",
        ) { screen ->
            when (screen) {
                Screen.HOME -> HomeScreen(
                    clients, sync, pairing != null, lastSync, model::photoFile,
                    askBackground = pairing != null && !backgroundAllowed && !model.batteryAsked,
                    onAllowBackground = allowBackground,
                    onLaterBackground = model::batteryAnswered,
                    onOpen = { model.selected = it },
                    onAdd = model::startClient,
                    onSend = model::sendNow,
                    onRetry = model::lookForPc,
                    onPair = model::openPairing,
                    onOptions = { model.optionsOpen = true },
                )
                Screen.PHOTO -> PhotoScreen(
                    model.shot, onClose = model::leaveDraft, onSkip = model::skipPhoto, onRetake = model::retake, onKeep = model::keepPhoto,
                ) { shoot, modifier ->
                    WithCamera(modifier, "Autorisez l’appareil photo pour prendre la photo du client.") {
                        PhotoCamera(shoot, model::photoTaken, model::photoFailed, modifier)
                    }
                }
                Screen.FORM -> FormScreen(
                    model.draft, { model.draft = it }, model.ownTags, model.nameMissing,
                    photo = if (model.draft.hasPhoto) model.draftPhoto else null,
                    photoVersion = model.photoVersion,
                    onPhoto = model::changePhoto,
                    onToggleTag = model::toggleTag,
                    onAddTag = model::addOtherTag,
                    onClose = model::leaveDraft,
                    onSave = model::save,
                )
                Screen.SYNC -> SyncScreen(sync, clients.size, model::photoFile, onRetry = model::lookForPc, onPair = model::openPairing, onDone = model::home)
                Screen.PAIR -> PairScreen(alreadyPaired = pairing != null, onScan = model::scan, onLater = model::home)
                Screen.SCAN -> ScanScreen(
                    model.connecting, model.scanError, onClose = model::back, onRetry = model::scan,
                ) { modifier ->
                    WithCamera(modifier, "Autorisez l’appareil photo pour scanner le code du PC.") { QrCamera(model::scanned, modifier) }
                }
            }
        }
        Toast(model, Modifier.align(Alignment.BottomCenter))
    }

    model.selected?.let { client ->
        ClientSheet(client, model.photoFile(client), { model.selected = null }, { model.edit(client) }, { model.delete(client) })
    }
    if (model.optionsOpen) {
        OptionsSheet(
            waiting = clients.size, paired = pairing != null, backgroundAllowed = backgroundAllowed,
            onDismiss = { model.optionsOpen = false }, onExport = model::exportFile, onPair = model::openPairing, onAllowBackground = allowBackground,
        )
    }
}

@SuppressLint("BatteryLife")
private fun requestBackground(context: Context) {
    try {
        context.startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, "package:${context.packageName}".toUri()))
    } catch (_: ActivityNotFoundException) {
        context.startActivity(Intent(Settings.ACTION_SETTINGS))
    }
}

@Composable
private fun StatusBarIcons(dark: Boolean) {
    val view = LocalView.current
    LaunchedEffect(dark) {
        val window = (view.context as? Activity)?.window ?: return@LaunchedEffect
        WindowCompat.getInsetsController(window, view).apply {
            isAppearanceLightStatusBars = dark
            isAppearanceLightNavigationBars = dark
        }
    }
}

@Composable
private fun Toast(model: MainViewModel, modifier: Modifier) {
    val message = model.message
    // Keeps the words during the way out.
    var last by remember { mutableStateOf(message) }
    if (message != null) last = message
    LaunchedEffect(message) {
        if (message != null) {
            delay(if (message.undo != null) 7_000 else 5_000)
            model.dismiss(message)
        }
    }
    AnimatedVisibility(
        message != null, modifier.navigationBarsPadding().imePadding().padding(start = 20.dp, end = 20.dp, bottom = 100.dp),
        enter = fadeIn() + slideInVertically { it / 2 }, exit = fadeOut() + slideOutVertically { it / 2 },
    ) {
        Row(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(Color(0xFF1B211D)).heightIn(min = 58.dp)
                .padding(start = 20.dp, end = 8.dp, top = 6.dp, bottom = 6.dp).semantics { liveRegion = LiveRegionMode.Polite },
            Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
        ) {
            Text(last?.text.orEmpty(), Modifier.weight(1f), Color.White, style = Type.label)
            if (last?.undo != null) {
                ActionButton("Annuler", model::undo, color = Color(0xFF37413A), height = 48.dp, radius = 13.dp, padding = 16.dp, style = Type.label)
            }
        }
    }
}
