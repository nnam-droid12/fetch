package com.fetch.app

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import com.fetch.app.ai.CLOUD_CHECK_MODEL
import com.fetch.app.ai.CUP_PROMPT
import com.fetch.app.ai.CallLog
import com.fetch.app.ai.CheckMode
import com.fetch.app.ai.Models
import com.fetch.app.ai.ParseResult
import com.fetch.app.ai.RanOn
import com.fetch.app.ai.Router
import com.fetch.app.ai.parseCupCheck
import com.fetch.app.ai.toRanOn
import com.google.firebase.Firebase
import com.google.firebase.ai.DownloadStatus
import com.google.firebase.ai.OnDeviceModelStatus
import com.google.firebase.ai.type.content
import com.google.firebase.auth.auth
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import java.io.ByteArrayOutputStream

private val Bg = Color(0xFF17142A)
private val Panel = Color(0xFF221E3A)
private val Accent = Color(0xFFFFB547)
private val Muted = Color(0xFFA49FBF)
private val Device = Color(0xFF4ADE9A)
private val Cloud = Color(0xFF7AA7FF)
private val Fail = Color(0xFFFF6B6B)

private val router = Router()

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme(colorScheme = darkColorScheme(primary = Accent, background = Bg)) {
                CheckScreen()
            }
        }
    }
}

/** Scale so the longest side is ~512px, like the web capture. */
private fun Bitmap.scaledTo(maxSide: Int = 512): Bitmap {
    val scale = minOf(1f, maxSide.toFloat() / maxOf(width, height))
    return Bitmap.createScaledBitmap(this, (width * scale).toInt(), (height * scale).toInt(), true)
}

private fun Bitmap.jpegBytes(): Int =
    ByteArrayOutputStream().also { compress(Bitmap.CompressFormat.JPEG, 80, it) }.size()

@Composable
private fun CheckScreen() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var hasCamera by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
                PackageManager.PERMISSION_GRANTED,
        )
    }
    val askCamera = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
        hasCamera = it
    }
    var authText by remember { mutableStateOf("Signing in…") }
    var deviceText by remember { mutableStateOf("Checking…") }
    var canDownload by remember { mutableStateOf(false) }
    var mode by remember { mutableStateOf(CheckMode.PREFER_ON_DEVICE) }
    var busy by remember { mutableStateOf(false) }
    var last by remember { mutableStateOf<Pair<CallLog, ParseResult?>?>(null) }
    var previewView by remember { mutableStateOf<PreviewView?>(null) }
    val logs by router.logs.collectAsState()

    suspend fun refreshStatus() {
        val ext = Models.frameCheck(CheckMode.PREFER_ON_DEVICE).onDeviceExtension
        val status = try {
            ext?.checkStatus()
        } catch (e: Exception) {
            deviceText = "Status check failed: ${e.message}"
            return
        }
        canDownload = status == OnDeviceModelStatus.DOWNLOADABLE
        deviceText = when (status) {
            OnDeviceModelStatus.AVAILABLE -> "Ready on this device"
            OnDeviceModelStatus.DOWNLOADABLE -> "Downloadable — press Download"
            OnDeviceModelStatus.DOWNLOADING -> "Downloading…"
            OnDeviceModelStatus.UNAVAILABLE -> "Not supported on this device (cloud only)"
            null -> "On-device SDK missing"
            else -> status.toString()
        }
    }

    LaunchedEffect(Unit) {
        authText = try {
            val user = Firebase.auth.currentUser ?: Firebase.auth.signInAnonymously().await().user
            "Anonymous user ${user?.uid?.take(6)}…"
        } catch (e: Exception) {
            "Not signed in (${e.message})"
        }
        refreshStatus()
    }

    Column(
        Modifier
            .fillMaxSize()
            .background(Bg)
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text("Fetch", color = Color.White, fontSize = 30.sp, fontWeight = FontWeight.Bold)
        Text("M0 · one frame, one question. Where did it run, and how fast?", color = Muted)

        Column(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Panel).padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text("Auth: $authText", color = Color.White, fontSize = 14.sp)
            Text("On-device model: $deviceText", color = Color.White, fontSize = 14.sp)
            Text("Cloud model: $CLOUD_CHECK_MODEL", color = Color.White, fontSize = 14.sp)
            if (canDownload) {
                OutlinedButton(onClick = {
                    scope.launch {
                        Models.frameCheck(CheckMode.PREFER_ON_DEVICE).onDeviceExtension?.download()?.collect { s ->
                            deviceText = when (s) {
                                is DownloadStatus.DownloadStarted -> "Download started"
                                is DownloadStatus.DownloadInProgress -> "Downloading… ${s.totalBytesDownloaded / 1_000_000} MB"
                                is DownloadStatus.DownloadCompleted -> "Download complete"
                                is DownloadStatus.DownloadFailed -> "Download failed"
                                else -> s.toString()
                            }
                        }
                        refreshStatus()
                    }
                }) { Text("Download on-device model") }
            }
        }

        Box(
            Modifier.fillMaxWidth().aspectRatio(3f / 4f).clip(RoundedCornerShape(18.dp)).background(Color.Black),
            contentAlignment = Alignment.Center,
        ) {
            if (hasCamera) {
                CameraPreview { previewView = it }
            } else {
                Button(onClick = { askCamera.launch(Manifest.permission.CAMERA) }) { Text("Allow camera") }
            }
        }

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            CheckMode.entries.forEach { m ->
                FilterChip(selected = mode == m, onClick = { mode = m }, label = { Text(m.label, fontSize = 12.sp) })
            }
        }

        Button(
            modifier = Modifier.fillMaxWidth(),
            enabled = hasCamera && !busy,
            colors = ButtonDefaults.buttonColors(containerColor = Accent, contentColor = Color(0xFF1B1300)),
            onClick = {
                val frame = previewView?.bitmap?.scaledTo() ?: return@Button
                busy = true
                scope.launch {
                    val model = Models.frameCheck(mode)
                    val (text, log) = router.call("frame_check", mode.name, frame.jpegBytes()) {
                        val r = model.generateContent(
                            content {
                                image(frame)
                                text(CUP_PROMPT)
                            },
                        )
                        r.text to r.inferenceSource.toRanOn()
                    }
                    last = log to text?.let(::parseCupCheck)
                    busy = false
                }
            },
        ) { Text(if (busy) "Checking…" else "Is there a cup?", fontWeight = FontWeight.Bold) }

        last?.let { (log, parsed) -> ResultCard(log, parsed) }

        val s = Router.summarize(logs)
        Text(
            "${s.onDevice} on-device · ${s.cloud} cloud · avg on-device ${s.avgOnDeviceMs ?: "–"} ms · " +
                "avg cloud ${s.avgCloudMs ?: "–"} ms · ${s.imageBytesToCloud / 1024} KB images to cloud",
            color = Muted,
            fontSize = 13.sp,
        )
        logs.take(10).forEach {
            Text("#${it.id} ${it.mode} → ${it.ranOn} ${it.latencyMs} ms ${if (it.ok) "✓" else "✗"}", color = Muted, fontSize = 12.sp)
        }
    }
}

@Composable
private fun ResultCard(log: CallLog, parsed: ParseResult?) {
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Panel).padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            val (label, color) = when (log.ranOn) {
                RanOn.ON_DEVICE -> "ON-DEVICE" to Device
                RanOn.IN_CLOUD -> "CLOUD" to Cloud
                RanOn.UNKNOWN -> "FAILED" to Fail
            }
            Text(
                label,
                color = Color(0xFF0C0A17),
                fontWeight = FontWeight.Bold,
                fontSize = 12.sp,
                modifier = Modifier.clip(RoundedCornerShape(99.dp)).background(color).padding(horizontal = 10.dp, vertical = 4.dp),
            )
            Text("${log.latencyMs} ms", color = Color.White, fontSize = 24.sp, fontWeight = FontWeight.Bold)
        }
        when (parsed) {
            is ParseResult.Ok -> {
                Text(if (parsed.value.cup) "Yes, a cup." else "No cup.", color = Color.White, fontSize = 20.sp)
                Text("confidence ${"%.2f".format(parsed.value.confidence)} · “${parsed.value.seen}”", color = Muted)
            }
            is ParseResult.Err -> Text("Rejected model output: ${parsed.error}", color = Fail)
            null -> {}
        }
        log.error?.let { Text(it, color = Fail, fontSize = 13.sp) }
    }
}

@Composable
private fun CameraPreview(onReady: (PreviewView) -> Unit) {
    val lifecycleOwner = LocalLifecycleOwner.current
    AndroidView(
        modifier = Modifier.fillMaxSize(),
        factory = { ctx ->
            PreviewView(ctx).also { view ->
                // COMPATIBLE mode uses a TextureView, so PreviewView.bitmap returns the current frame.
                view.implementationMode = PreviewView.ImplementationMode.COMPATIBLE
                val providerFuture = ProcessCameraProvider.getInstance(ctx)
                providerFuture.addListener({
                    val provider = providerFuture.get()
                    val preview = Preview.Builder().build().also { it.surfaceProvider = view.surfaceProvider }
                    provider.unbindAll()
                    provider.bindToLifecycle(lifecycleOwner, CameraSelector.DEFAULT_BACK_CAMERA, preview)
                }, ContextCompat.getMainExecutor(ctx))
                onReady(view)
            }
        },
    )
}
