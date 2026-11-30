package com.fetch.app.ui

import android.Manifest
import android.content.pm.PackageManager
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.view.PreviewView
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import com.fetch.app.ai.CallLog
import com.fetch.app.ai.RanOn
import com.fetch.app.ai.Router
import com.fetch.app.ai.Stage
import com.fetch.app.audio.Voice
import com.fetch.app.coop.Device
import com.fetch.app.coop.Room
import com.fetch.app.coop.Rooms
import com.fetch.app.coop.SpeakCheck
import com.fetch.app.coop.SpeakVerdict
import com.fetch.app.coop.Speech
import com.fetch.app.game.FrameChecker
import com.fetch.app.mission.Mission
import kotlinx.coroutines.launch

/** "Relay" co-op on Android — same rooms, rules and flow as web/src/ui/Coop.tsx, so phones and laptops can play together. */
@Composable
fun CoopScreen(missions: List<Mission>, onDevice: Boolean, router: Router, onExit: () -> Unit) {
    val scope = rememberCoroutineScope()
    var code by remember { mutableStateOf<String?>(null) }
    var joinCode by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var me by remember { mutableStateOf<String?>(null) }
    val device = Device("android", onDevice, "${Build.MANUFACTURER} ${Build.MODEL}")
    val language = "es"

    LaunchedEffect(Unit) { me = runCatching { Rooms.me() }.getOrNull() }
    val room by remember(code) { code?.let { Rooms.watch(it) } ?: kotlinx.coroutines.flow.flowOf(null) }.collectAsState(initial = null)

    fun run(block: suspend () -> Unit) = scope.launch {
        busy = true; error = null
        runCatching { block() }.onFailure { error = it.message }
        busy = false
    }

    val r = room
    Box(Modifier.fillMaxSize().background(Palette.Ink)) {
        when {
            code == null || r == null -> Column(Modifier.safeDrawingPadding().verticalScroll(rememberScrollState()).padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                OutlinedButton(onClick = onExit) { Text("←", color = Palette.Paper) }
                Text("Relay: one says it, the other does it.", color = Palette.Paper, fontSize = 30.sp, fontWeight = FontWeight.ExtraBold, lineHeight = 34.sp)
                Text("Two phones or laptops, anywhere. Each round one of you gets a secret order and must say it in Spanish; the other does it on camera. Then you swap.", color = Palette.Muted)
                Cta("Create room", { run { code = Rooms.create(language, "fallback-gestures-$language", device) } }, enabled = !busy)
                OutlinedTextField(
                    value = joinCode,
                    onValueChange = { joinCode = it.uppercase().filter(Char::isLetterOrDigit).take(5) },
                    label = { Text("Room code") },
                    singleLine = true,
                )
                Cta("Join", { run { Rooms.join(joinCode, device); code = joinCode } }, enabled = !busy && joinCode.length == 5)
                error?.let { Text(it, color = Palette.CoralText) }
            }
            r.status == "lobby" -> Lobby(r, me) { scope.launch { runCatching { Rooms.start(r.code, r.missionId, r.language) } } }
            r.status == "done" -> Column(Modifier.fillMaxSize().safeDrawingPadding().padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Text("MISSION COMPLETE — TOGETHER", color = Palette.AmberText, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                Text(com.fetch.app.mission.missionDone(r.language), color = Palette.AmberInk, fontSize = 38.sp, fontWeight = FontWeight.ExtraBold, modifier = Modifier.background(Palette.Amber))
                Cta("Home", onExit)
            }
            else -> {
                val mission = missions.firstOrNull { it.id == r.missionId } ?: missions.last()
                if (me == r.handler) HandlerView(r, mission, router) else AgentView(r, mission, router)
            }
        }
    }
}

@Composable
private fun Lobby(r: Room, me: String?, onStart: () -> Unit) {
    val players = listOfNotNull(r.host, r.guest)
    Column(Modifier.fillMaxSize().safeDrawingPadding().padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Text("Share this code with your partner:", color = Palette.Muted)
        Text(r.code, color = Palette.AmberText, fontSize = 52.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = 10.sp)
        players.forEachIndexed { i, p ->
            val d = r.devices[p]
            Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Palette.Ink2).padding(12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Portrait(if (i == 0) "lola" else "bruno", 44.dp)
                Column {
                    Text((if (p == me) "You" else "Partner") + if (p == r.host) " · host" else "", color = Palette.Paper, fontWeight = FontWeight.Bold)
                    Text("${d?.label ?: "?"} · ${if (d?.onDevice == true) "on-device AI ready" else "cloud checks"}", color = Palette.Muted, fontSize = 13.sp)
                }
            }
        }
        if (players.size < 2) Text("Waiting for your partner to join…", color = Palette.Muted)
        if (me == r.host) Cta(if (players.size < 2) "Waiting for partner" else "Start", onStart, enabled = players.size == 2) else Text("The host starts the game.", color = Palette.Muted)
    }
}

@Composable
private fun HandlerView(r: Room, mission: Mission, router: Router) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val step = mission.steps.getOrNull(r.step) ?: return
    val voice = remember { Voice(context) }
    var listening by remember { mutableStateOf(false) }
    var partial by remember { mutableStateOf("") }
    var result by remember { mutableStateOf<Triple<String, SpeakVerdict, CallLog?>?>(null) }
    var misses by remember(r.step) { mutableStateOf(0) }
    var hasMic by remember { mutableStateOf(ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) }
    val askMic = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { hasMic = it }

    Column(Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(rememberScrollState()).padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Text("ROUND ${r.step + 1} OF ${mission.steps.size} · YOUR TURN TO GIVE THE ORDER", color = Palette.AmberText, fontWeight = FontWeight.Bold, fontSize = 12.sp)
        Text("“${step.line}”", color = Palette.Paper, fontSize = 32.sp, fontWeight = FontWeight.ExtraBold, lineHeight = 36.sp)
        Text(step.line_en, color = Palette.Muted)
        OutlinedButton(onClick = { scope.launch { voice.play(mission.clipAsset(step.id), step.line, r.language) } }) { Text("▶ Hear it", color = Palette.AmberText) }
        when {
            r.phase == "said" -> Text("✓ Said! Now your partner has to do it.", color = Palette.MintText, fontWeight = FontWeight.Bold)
            !hasMic -> Cta("Allow microphone", { askMic.launch(Manifest.permission.RECORD_AUDIO) })
            else -> Cta(if (listening) (if (Speech.where(context) == Speech.Where.ON_DEVICE) "Listening…" else "Recording…") else "🎙 Say it to your partner", {
                scope.launch {
                    listening = true; partial = ""
                    val heard = Speech.listenOnce(context, router, r.language) { partial = it }
                    listening = false
                    if (heard.isBlank()) return@launch
                    val (v, log) = SpeakCheck.check(router, step.line, heard)
                    result = Triple(heard, v, log)
                    if (v.pass) runCatching { Rooms.markSaid(r.code, heard) } else misses++
                }
            }, enabled = !listening)
        }
        // Accents and phone microphones defeat recognition sometimes: never a dead end.
        if (r.phase != "said" && !listening && misses >= 2) {
            OutlinedButton(onClick = { scope.launch { runCatching { Rooms.markSaid(r.code, "(not recognised after two tries: self-reported)") } } }) {
                Text("I said it — continue (not checked)", color = Palette.AmberText)
            }
        }
        if (listening && partial.isNotBlank()) Text("“$partial”", color = Palette.Paper)
        result?.let { (heard, v, log) ->
            if (r.phase != "said") Text((if (v.pass) "✓ " else "Not quite — ") + "I heard “$heard”." + if (v.pass) "" else " ${v.reason}. Try again.", color = Palette.Paper)
            Text(
                "Speaking check: " + (log?.let { "${if (it.ranOn == RanOn.ON_DEVICE) "ON-DEVICE" else "CLOUD"} · ${it.latencyMs} ms" } ?: "word match in code") + " · ${(v.overlap * 100).toInt()}% of key words",
                color = Palette.Muted,
                fontSize = 12.sp,
            )
        }
    }
}

@Composable
private fun AgentView(r: Room, mission: Mission, router: Router) {
    val checker = remember(r.step) { FrameChecker(router) }
    val cs by checker.state.collectAsState()
    var previewView by remember { mutableStateOf<PreviewView?>(null) }
    var success by remember(r.step) { mutableStateOf(false) }
    val step = mission.steps.getOrNull(r.step) ?: return
    val said = r.phase == "said"

    LaunchedEffect(r.step, said, previewView != null) {
        if (!said || previewView == null || success) return@LaunchedEffect
        checker.runStep(step.visual_check, r.step == mission.steps.lastIndex) { previewView?.bitmap }
        success = true
        ToneGenerator(AudioManager.STREAM_MUSIC, 80).startTone(ToneGenerator.TONE_PROP_ACK, 250)
        runCatching { Rooms.markDone(r.code, r.step, mission.steps.lastIndex) }
    }

    DarkSurface {
        Box(Modifier.fillMaxSize().background(Color.Black)) {
            CameraPreview(onReady = { previewView = it })
        EngineBar(router, setOf(Stage.FRAME_CHECK, Stage.TIE_BREAK), Modifier.safeDrawingPadding().padding(start = 12.dp, end = 12.dp, top = 64.dp))
            if (success) {
                Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
                    Box(Modifier.size(120.dp).clip(CircleShape).background(Palette.Mint), contentAlignment = Alignment.Center) { Text("✓", color = Palette.OnBright, fontSize = 64.sp) }
                    Text("¡Perfecto!", color = Palette.Paper, fontSize = 36.sp, fontWeight = FontWeight.ExtraBold)
                }
            }
            Column(Modifier.align(Alignment.BottomCenter).fillMaxWidth().safeDrawingPadding().padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(Palette.Ink.copy(alpha = 0.9f)).padding(14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Portrait("bruno", 56.dp)
                    Column {
                        Text("Round ${r.step + 1} · your turn to act", color = Palette.Paper, fontWeight = FontWeight.Bold)
                        Text(if (said) "Your partner gave the order. Do it!" else "Listen — your partner is about to tell you what to do.", color = Palette.Muted, fontSize = 13.sp)
                    }
                }
                cs.lastLog?.let {
                    val (label, color) = when (it.ranOn) {
                        RanOn.ON_DEVICE -> "ON-DEVICE" to Palette.Mint
                        RanOn.IN_CLOUD -> "CLOUD" to Palette.Sky
                        RanOn.UNKNOWN -> "CHECK FAILED" to Palette.Coral
                    }
                    Text("$label · ${it.latencyMs} ms", color = Palette.OnBright, fontSize = 11.sp, fontWeight = FontWeight.Bold, modifier = Modifier.align(Alignment.CenterHorizontally).clip(RoundedCornerShape(99.dp)).background(color).padding(horizontal = 8.dp, vertical = 3.dp))
                }
            }
        }
    }
}
