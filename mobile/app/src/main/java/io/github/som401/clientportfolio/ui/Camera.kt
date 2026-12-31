package io.github.som401.clientportfolio.ui

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Rect
import android.provider.Settings
import android.util.Size
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.ImageProxy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.view.CameraController
import androidx.camera.view.LifecycleCameraController
import androidx.camera.view.PreviewView
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.core.net.toUri
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.google.zxing.BarcodeFormat
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.PlanarYUVLuminanceSource
import com.google.zxing.ReaderException
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeReader
import io.github.som401.clientportfolio.data.toJpeg
import java.util.concurrent.Executors

/** Shows the content once the camera is allowed, and asks for it until then. */
@Composable
fun WithCamera(modifier: Modifier, reason: String, content: @Composable () -> Unit) {
    val context = LocalContext.current
    fun allowed() = ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
    var granted by remember { mutableStateOf(allowed()) }
    var refused by remember { mutableStateOf(false) }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
        granted = it
        refused = !it
    }
    LaunchedEffect(Unit) { if (!granted) ask.launch(Manifest.permission.CAMERA) }
    // The user may come back from the settings of the phone.
    LifecycleResumeEffect(Unit) {
        granted = allowed()
        onPauseOrDispose {}
    }
    if (granted) return content()
    Column(modifier.padding(24.dp), Arrangement.spacedBy(20.dp, Alignment.CenterVertically), Alignment.CenterHorizontally) {
        Text(reason, color = Color.White, style = Type.lead, textAlign = TextAlign.Center)
        if (refused) {
            ActionButton("Ouvrir les réglages", {
                context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, "package:${context.packageName}".toUri()))
            }, color = Color.White, ink = Colors.ink)
        }
    }
}

@Composable
private fun Preview(controller: LifecycleCameraController, modifier: Modifier) {
    val owner = LocalLifecycleOwner.current
    DisposableEffect(owner) {
        controller.cameraSelector = CameraSelector.DEFAULT_BACK_CAMERA
        controller.bindToLifecycle(owner)
        onDispose { controller.unbind() }
    }
    AndroidView({
        PreviewView(it).apply {
            // A TextureView, so that the rounded corners apply.
            implementationMode = PreviewView.ImplementationMode.COMPATIBLE
            scaleType = PreviewView.ScaleType.FILL_CENTER
            this.controller = controller
        }
    }, modifier)
}

private fun around(width: Int, height: Int) = ResolutionSelector.Builder()
    .setResolutionStrategy(ResolutionStrategy(Size(width, height), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER))
    .build()

/** Takes one photo when [shoot] changes to a value above 0. */
@Composable
fun PhotoCamera(shoot: Int, onPhoto: (ByteArray) -> Unit, onError: () -> Unit, modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val controller = remember {
        LifecycleCameraController(context).apply {
            setEnabledUseCases(CameraController.IMAGE_CAPTURE)
            imageCaptureResolutionSelector = around(1600, 1200)
        }
    }
    Preview(controller, modifier)
    LaunchedEffect(shoot) {
        if (shoot == 0) return@LaunchedEffect
        val main = ContextCompat.getMainExecutor(context)
        val worker = Executors.newSingleThreadExecutor()
        controller.takePicture(worker, object : ImageCapture.OnImageCapturedCallback() {
            override fun onCaptureSuccess(image: ImageProxy) {
                val photo = runCatching { image.use { toJpeg(it.toBitmap(), Rect(it.cropRect), it.imageInfo.rotationDegrees) } }
                main.execute { photo.fold(onPhoto) { onError() } }
                worker.shutdown()
            }

            override fun onError(exception: ImageCaptureException) {
                main.execute(onError)
                worker.shutdown()
            }
        })
    }
}

/** Calls [onText] on the main thread for each QR code read. */
@Composable
fun QrCamera(onText: (String) -> Unit, modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val controller = remember {
        LifecycleCameraController(context).apply {
            setEnabledUseCases(CameraController.IMAGE_ANALYSIS)
            imageAnalysisResolutionSelector = around(1280, 960)
            imageAnalysisBackpressureStrategy = ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST
            // The code is dense and small on the PC: this fills the image without going too close to focus.
            setZoomRatio(1.5f)
        }
    }
    DisposableEffect(controller) {
        val main = ContextCompat.getMainExecutor(context)
        val worker = Executors.newSingleThreadExecutor()
        controller.setImageAnalysisAnalyzer(worker) { image ->
            val text = image.use {
                val plane = it.planes[0]
                val luma = ByteArray(plane.buffer.remaining()).also(plane.buffer::get)
                readQrCode(luma, plane.rowStride, it.width, it.height)
            }
            if (text != null) main.execute { onText(text) }
        }
        onDispose {
            controller.clearImageAnalysisAnalyzer()
            worker.shutdown()
        }
    }
    Preview(controller, modifier)
}

/** Reads a QR code in the brightness plane of a camera image, at any angle. */
fun readQrCode(luma: ByteArray, rowStride: Int, width: Int, height: Int): String? {
    // The last row may be shorter than the stride.
    val rows = if (luma.size >= rowStride * height) luma else luma.copyOf(rowStride * height)
    return decode(rows, rowStride, width, height)
        // Half the size averages the noise out, which finds large codes that the first try misses.
        ?: decode(halved(rows, rowStride, width / 2, height / 2), width / 2, width / 2, height / 2)
}

private fun halved(luma: ByteArray, rowStride: Int, width: Int, height: Int) = ByteArray(width * height) {
    val at = it / width * 2 * rowStride + it % width * 2
    fun value(index: Int) = luma[index].toInt() and 0xff
    ((value(at) + value(at + 1) + value(at + rowStride) + value(at + rowStride + 1)) / 4).toByte()
}

private fun decode(luma: ByteArray, rowStride: Int, width: Int, height: Int): String? {
    val source = PlanarYUVLuminanceSource(luma, rowStride, height, 0, 0, width, height, false)
    val hints = mapOf(DecodeHintType.TRY_HARDER to true, DecodeHintType.POSSIBLE_FORMATS to listOf(BarcodeFormat.QR_CODE))
    return try {
        QRCodeReader().decode(BinaryBitmap(HybridBinarizer(source)), hints).text
    } catch (_: ReaderException) {
        null
    }
}
