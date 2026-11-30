package com.fetch.app

import android.Manifest
import android.content.pm.PackageManager
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.ContextCompat
import com.fetch.app.ai.DeviceModel
import com.fetch.app.ai.Live
import com.fetch.app.ai.OnDevice
import com.fetch.app.ai.PerfTraces
import com.fetch.app.ai.Router
import com.fetch.app.mission.Mission
import com.fetch.app.mission.Missions
import com.fetch.app.progress.ProgressStore
import com.fetch.app.ui.CompleteScreen
import com.fetch.app.ui.CoopScreen
import com.fetch.app.ui.HomeScreen
import com.fetch.app.ui.MissionResult
import com.fetch.app.ui.Palette
import com.fetch.app.ui.PlayScreen
import com.fetch.app.ui.DarkSurface
import com.fetch.app.ui.LightFetchColors
import com.fetch.app.ui.LiveTalkScreen
import com.fetch.app.ui.PointLearnScreen
import com.google.firebase.Firebase
import com.google.firebase.auth.auth
import com.google.firebase.appcheck.appCheck
import kotlinx.coroutines.tasks.await

private val router = Router(traces = PerfTraces.sink)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Draw edge to edge on every Android version; screens pad themselves for the system bars.
        // Light pages: dark status-bar icons, whatever the phone's own theme.
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.light(android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.light(android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT),
        )
        Config.init()
        Live.init(this)
        setContent {
            MaterialTheme(colorScheme = lightColorScheme(primary = Palette.Amber, background = LightFetchColors.ink, surface = LightFetchColors.ink2)) { FetchRoot() }
        }
    }
}

private sealed interface Screen {
    data object Home : Screen
    data class Play(val mission: Mission, val run: Long = System.nanoTime()) : Screen
    data class Complete(val mission: Mission, val result: MissionResult) : Screen
    data object Coop : Screen
    data object Learn : Screen
    data object Talk : Screen
}

@Composable
private fun FetchRoot() {
    val context = LocalContext.current
    val missions = remember { listOf(Missions.exam(context), Missions.demo(context)) + Missions.fallbacks(context) }
    val progress = remember { ProgressStore(context) }
    var screen by remember { mutableStateOf<Screen>(Screen.Home) }
    var deviceText by remember { mutableStateOf("Checking this phone's on-device AI…") }
    var onDeviceReady by remember { mutableStateOf(false) }
    // App Check status, shown on Home so a tester can report why cloud checks fail.
    var appCheckText by remember { mutableStateOf("App Check: checking…") }
    var privateCamera by remember { mutableStateOf(Live.privateCamera) }
    var hasCamera by remember {
        mutableStateOf(ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED)
    }
    val askCamera = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { hasCamera = it }

    LaunchedEffect(Unit) {
        appCheckText = runCatching { Firebase.appCheck.getLimitedUseAppCheckToken().await() }
            .fold({ "App Check: verified ✓ (cloud AI calls are allowed)" }, { "App Check failed: ${(it.message ?: it::class.simpleName ?: "unknown").take(160)}" })
    }
    LaunchedEffect(Unit) {
        runCatching { Firebase.auth.currentUser ?: Firebase.auth.signInAnonymously().await() }
        // The "Karrot problem": start the on-device model download as early as possible and show it.
        val status = OnDevice.status()
        Live.device = when (status) {
            OnDevice.Status.AVAILABLE -> DeviceModel.AVAILABLE
            OnDevice.Status.DOWNLOADABLE -> DeviceModel.DOWNLOADABLE
            OnDevice.Status.DOWNLOADING -> DeviceModel.DOWNLOADING
            OnDevice.Status.UNAVAILABLE -> DeviceModel.UNAVAILABLE
            OnDevice.Status.UNKNOWN -> DeviceModel.NO_API
        }
        when (status) {
            OnDevice.Status.AVAILABLE -> { deviceText = "On-device AI ready (Gemini Nano)"; onDeviceReady = true }
            OnDevice.Status.UNAVAILABLE, OnDevice.Status.UNKNOWN -> deviceText = "This phone can't run on-device AI — checks run in the cloud"
            else -> OnDevice.download()?.collect {
                deviceText = it
                if (it == "On-device AI ready") { Live.device = DeviceModel.AVAILABLE; onDeviceReady = true }
            } ?: run { deviceText = "On-device AI unavailable — cloud mode" }
        }
    }

    when (val s = screen) {
        Screen.Home -> HomeScreen(
            missions,
            "$deviceText\n$appCheckText",
            { screen = Screen.Play(it) },
            hasCamera,
            { askCamera.launch(Manifest.permission.CAMERA) },
            privateCamera = privateCamera,
            onPrivateCamera = { privateCamera = it; Live.privateCamera = it },
            onLearn = { screen = Screen.Learn },
            onTalk = { screen = Screen.Talk },
        ) { screen = Screen.Coop }
        Screen.Coop -> CoopScreen(missions, onDeviceReady, router) { screen = Screen.Home }
        Screen.Learn -> DarkSurface { PointLearnScreen(router) { screen = Screen.Home } }
        Screen.Talk -> LiveTalkScreen(router) { screen = Screen.Home }
        is Screen.Play -> DarkSurface {
            PlayScreen(
                mission = s.mission,
                router = router,
                onDone = { r ->
                    progress.record(s.mission.language, r.words.map { Triple(it.lemma, it.outcome, it.gloss) })
                    screen = Screen.Complete(s.mission, r)
                },
                onExit = { screen = Screen.Home },
            )
        }
        is Screen.Complete -> CompleteScreen(s.mission, s.result, router, { screen = Screen.Play(s.mission) }) { screen = Screen.Home }
    }
}
