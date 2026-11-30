package com.fetch.app.ui

import android.graphics.Bitmap
import android.media.AudioManager
import android.media.ToneGenerator
import androidx.camera.core.CameraSelector
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import com.fetch.app.Config
import com.fetch.app.ai.ASK
import com.fetch.app.ai.Coach
import com.fetch.app.ai.Live
import com.fetch.app.game.COMMAND_HINT
import com.fetch.app.game.VoiceCommand
import com.fetch.app.game.parseVoiceCommand
import com.fetch.app.ai.SpeakBackJudge
import com.fetch.app.ai.SpeakBackVerdict
import com.fetch.app.ai.asksAfter
import com.fetch.app.coop.Speech
import kotlinx.coroutines.CompletableDeferred
import com.fetch.app.ai.RanOn
import com.fetch.app.ai.Router
import com.fetch.app.ai.Stage
import com.fetch.app.audio.Voice
import com.fetch.app.game.FrameChecker
import com.fetch.app.game.Ladder
import com.fetch.app.game.Outcome
import com.fetch.app.game.rungAt
import com.fetch.app.game.stepOutcome
import com.fetch.app.mission.Mission
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

data class WordResult(val lemma: String, val outcome: Outcome, val gloss: String)
data class MissionResult(val words: List<WordResult>, val points: Int, val maxPoints: Int, val seconds: Int, val proof: List<Bitmap>, val startedAt: Long = 0)

private enum class Phase { CAMERA, SPEAKING, ACTING, SUCCESS, SPEAKBACK, FINALE }

@Composable
fun PlayScreen(mission: Mission, router: Router, onDone: (MissionResult) -> Unit, onExit: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val voice = remember { Voice(context) }
    val checker = remember { FrameChecker(router) }
    val cs by checker.state.collectAsState()
    var previewView by remember { mutableStateOf<PreviewView?>(null) }
    var phase by remember { mutableStateOf(Phase.CAMERA) }
    var stepIndex by remember { mutableIntStateOf(0) }
    var plays by remember { mutableIntStateOf(1) }
    var talking by remember { mutableStateOf(false) }
    var transcript by remember { mutableStateOf(false) }
    var translation by remember { mutableStateOf(false) }
    var slowPlayed by remember { mutableStateOf(false) }
    var actingSince by remember { mutableLongStateOf(0L) }
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    val words = remember { mutableListOf<WordResult>() }
    val proof = remember { mutableListOf<Bitmap>() }
    var points by remember { mutableIntStateOf(0) }
    val started = remember { System.currentTimeMillis() }
    var speakBackDone by remember { mutableStateOf<CompletableDeferred<Boolean>?>(null) }
    var hint by remember { mutableStateOf<Pair<Int, String>?>(null) }
    val captionsAlways = remember { Live.captionsAlways }
    val handsFree = remember { Live.handsFree }
    var heardCommand by remember { mutableStateOf<String?>(null) }
    var listeningHandsFree by remember { mutableStateOf(false) }
    var lastCoach by remember { mutableLongStateOf(0L) }
    val step = mission.steps.getOrNull(stepIndex)
    val ladder = Ladder(Config.long("help_slow_ms"), Config.long("help_transcript_ms"), Config.long("help_translation_ms"))
    val rung = if (phase == Phase.ACTING) rungAt(now - actingSince, ladder) else 0

    DisposableEffect(Unit) { onDispose { voice.release() } }

    suspend fun say(clipId: String, text: String, rate: Float = 1f) {
        talking = true
        voice.play(mission.clipAsset(clipId), text, mission.language, rate)
        talking = false
    }

    // Speak each step, then let the player act while the checker watches.
    LaunchedEffect(stepIndex, phase == Phase.CAMERA) {
        if (phase == Phase.CAMERA || step == null) return@LaunchedEffect
        phase = Phase.SPEAKING
        delay(350)
        say(step.id, step.line)
        transcript = false; translation = false; slowPlayed = false
        actingSince = System.currentTimeMillis()
        phase = Phase.ACTING
        val frame = checker.runStep(step.visual_check, stepIndex == mission.steps.lastIndex) { previewView?.bitmap }
        // Verified (or confirmed by the player when nothing could check: never counted as proven).
        val outcome = stepOutcome(transcript, translation).let { if (frame == null && it == Outcome.PROVEN) Outcome.SHAKY else it }
        points += outcome.points
        words += step.new_words.map { WordResult(it, outcome, step.line_en) }
        if (frame != null) proof += frame
        phase = Phase.SUCCESS
        ToneGenerator(AudioManager.STREAM_MUSIC, 80).startTone(ToneGenerator.TONE_PROP_ACK, 250)
        mission.praise.getOrNull(stepIndex % mission.praise.size)?.let { say(it.id, it.line) }
        delay(400)
        // "Say what you did": every Nth step and the last one (Remote Config speak_back_every).
        if (asksAfter(stepIndex, mission.steps.size, Config.long("speak_back_every").toInt())) {
            val done = CompletableDeferred<Boolean>()
            speakBackDone = done
            phase = Phase.SPEAKBACK
            if (done.await()) points += 1
            speakBackDone = null
        }
        if (stepIndex == mission.steps.lastIndex) {
            phase = Phase.FINALE
            say(mission.finale.id, mission.finale.line)
            onDone(MissionResult(words.toList(), points, mission.steps.size * Outcome.PROVEN.points, ((System.currentTimeMillis() - started) / 1000).toInt(), proof.toList(), started))
        } else {
            plays = 1
            stepIndex++
        }
    }

    // On-device coach: when the camera says "not yet", Gemini Nano writes a short target-language hint.
    val problem = cs.lastCheck?.takeIf { phase == Phase.ACTING && !it.done && it.problem.isNotBlank() }?.problem
    LaunchedEffect(problem, stepIndex) {
        val s = step ?: return@LaunchedEffect
        if (problem == null || System.currentTimeMillis() - lastCoach < 8000) return@LaunchedEffect
        lastCoach = System.currentTimeMillis()
        Coach.hint(router, s.line, problem, cs.lastCheck?.seen.orEmpty(), mission.language, mission.level)?.let { hint = stepIndex to it }
    }

    // Hands-free: spoken commands do what the buttons do, only when the button would be offered.
    // On-device recognizer only; paused whenever a character is talking.
    DisposableEffect(handsFree, phase == Phase.ACTING, stepIndex) {
        val st = step
        val stop = if (handsFree && phase == Phase.ACTING && st != null) {
            Speech.commandLoop(context, mission.language) { phrase ->
                when (parseVoiceCommand(phrase)) {
                    VoiceCommand.AGAIN -> { heardCommand = "Heard: again"; scope.launch { plays++; say(st.id, st.line) } }
                    VoiceCommand.SLOWER -> { heardCommand = "Heard: slower"; slowPlayed = true; scope.launch { say("${st.id}-simple", st.line_simple, 0.9f) } }
                    VoiceCommand.WORDS -> if (plays >= 3 || rung >= 2 || captionsAlways) { transcript = true; heardCommand = "Heard: words" } else heardCommand = "Words unlock after three listens"
                    VoiceCommand.ENGLISH -> if (rung >= 3) { transcript = true; translation = true; heardCommand = "Heard: English" } else heardCommand = "English unlocks a little later"
                    VoiceCommand.SKIP -> if (rung >= 1 && st.objects.isNotEmpty()) { checker.confirmManually(); heardCommand = "Heard: skip" } else heardCommand = "Skip unlocks after a few seconds"
                    null -> Unit
                }
            }
        } else {
            null
        }
        listeningHandsFree = stop != null
        onDispose { stop?.invoke() }
    }

    // Help-ladder clock and rung 1 (slow line).
    LaunchedEffect(phase) {
        while (phase == Phase.ACTING) {
            now = System.currentTimeMillis()
            delay(500)
        }
    }
    LaunchedEffect(rung >= 1) {
        if (rung >= 1 && !slowPlayed && step != null) {
            slowPlayed = true
            say("${step.id}-simple", step.line_simple, 0.9f)
        }
    }

    Box(Modifier.fillMaxSize().background(Color.Black)) {
        CameraPreview(onReady = { previewView = it; if (phase == Phase.CAMERA) phase = Phase.SPEAKING })
        if (cs.inFlight) Box(Modifier.fillMaxSize().border(4.dp, Palette.Amber.copy(alpha = 0.7f)))

        // Top bar: back, step progress.
        Row(Modifier.fillMaxWidth().safeDrawingPadding().padding(12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(onClick = onExit) { Text("←", color = Palette.Paper) }
            Row(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                mission.steps.forEachIndexed { i, _ ->
                    val c = when {
                        i < stepIndex || (i == stepIndex && phase == Phase.SUCCESS) -> Palette.Mint
                        i == stepIndex -> Palette.Amber.copy(alpha = 0.6f)
                        else -> Color.White.copy(alpha = 0.25f)
                    }
                    Box(Modifier.weight(1f).height(8.dp).clip(RoundedCornerShape(99.dp)).background(c))
                }
            }
        }

        // Where the AI runs, always visible: plan, last result, and each device ⇄ cloud handoff.
        EngineBar(router, setOf(Stage.FRAME_CHECK, Stage.TIE_BREAK), Modifier.safeDrawingPadding().padding(start = 12.dp, end = 12.dp, top = 64.dp))

        if (phase == Phase.SUCCESS) {
            Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
                Box(Modifier.size(120.dp).clip(CircleShape).background(Palette.Mint), contentAlignment = Alignment.Center) {
                    Text("✓", color = Palette.OnBright, fontSize = 64.sp, fontWeight = FontWeight.Bold)
                }
                Text(mission.praise.getOrNull(stepIndex % mission.praise.size)?.line ?: "", color = Palette.Paper, fontSize = 36.sp, fontWeight = FontWeight.ExtraBold)
            }
        }

        speakBackDone?.let { done ->
            if (phase == Phase.SPEAKBACK && step != null) {
                SpeakBackCard(router, mission, step.line, step.line_en, mission.speaker(step.speaker).name, voice) { understood -> done.complete(understood) }
            }
        }

        // Character card + status at the bottom.
        Column(Modifier.align(Alignment.BottomCenter).fillMaxWidth().safeDrawingPadding().padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (step != null) {
                val sp = mission.speaker(step.speaker)
                Row(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(Palette.Ink.copy(alpha = 0.9f)).padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Portrait(sp.id, 60.dp, talking)
                    Column(Modifier.weight(1f)) {
                        Text("${sp.name} · ${sp.role}", color = Palette.Paper, fontWeight = FontWeight.Bold)
                        Wave(talking)
                        when {
                            transcript || captionsAlways -> Text("“${step.line}”", color = Palette.Paper, fontStyle = FontStyle.Italic)
                            slowPlayed -> Text("That was the slow version. Listen again with ↻.", color = Palette.Muted, fontSize = 13.sp)
                            else -> Text("Listening game — no subtitles yet.", color = Palette.Muted, fontSize = 13.sp)
                        }
                        if (translation) Text(step.line_en, color = Palette.Muted, fontSize = 13.sp)
                        // Stacked full width: side by side they squeezed and wrapped letter by letter on small phones.
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            if (phase == Phase.ACTING && !transcript && (plays >= 3 || rung >= 2)) {
                                OutlinedButton(onClick = { transcript = true }, modifier = Modifier.fillMaxWidth()) { Text("Show words (−2)", color = Palette.AmberText, fontSize = 12.sp, maxLines = 1) }
                            }
                            if (phase == Phase.ACTING && !translation && rung >= 3) {
                                OutlinedButton(onClick = { transcript = true; translation = true }, modifier = Modifier.fillMaxWidth()) { Text("Show English", color = Palette.AmberText, fontSize = 12.sp, maxLines = 1) }
                            }
                        }
                    }
                    Button(
                        onClick = { scope.launch { plays++; say(step.id, step.line) } },
                        enabled = phase == Phase.ACTING,
                        shape = CircleShape,
                        colors = ButtonDefaults.buttonColors(containerColor = Palette.Amber, contentColor = Palette.AmberInk),
                    ) { Text("↻", fontSize = 20.sp) }
                }
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
                val last = cs.lastLog
                val status = when {
                    cs.confirming -> "Double-checking in the cloud…"
                    cs.inFlight -> if (last?.ranOn == RanOn.IN_CLOUD) "Checking in the cloud… (about 10 s)" else "Watching…"
                    phase == Phase.ACTING -> "Your move"
                    else -> ""
                }
                Text(status, color = Palette.Paper, fontSize = 13.sp)
                if (last != null) {
                    val (label, color) = when (last.ranOn) {
                        RanOn.ON_DEVICE -> "ON-DEVICE" to Palette.Mint
                        RanOn.IN_CLOUD -> "CLOUD" to Palette.Sky
                        RanOn.UNKNOWN -> "CHECK FAILED" to Palette.Coral
                    }
                    Text(
                        "$label · ${last.latencyMs} ms",
                        color = Palette.OnBright,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(start = 8.dp).clip(RoundedCornerShape(99.dp)).background(color).padding(horizontal = 8.dp, vertical = 3.dp),
                    )
                }
            }
            // A failed check says why (App Check, network, quota…), so a tester can report it.
            cs.lastLog?.takeIf { !it.ok && phase == Phase.ACTING }?.error?.let {
                Text("Why it failed: ${it.take(140)}", color = Palette.CoralText, fontSize = 11.sp, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.align(Alignment.CenterHorizontally))
            }
            cs.lastCheck?.takeIf { phase == Phase.ACTING && !it.done && it.problem.isNotBlank() }?.let {
                Text("Not yet — ${it.problem}", color = Palette.AmberText, fontSize = 13.sp, modifier = Modifier.align(Alignment.CenterHorizontally))
            }
            if (handsFree && phase == Phase.ACTING) {
                Text(
                    if (listeningHandsFree) "🎙 Hands-free · $COMMAND_HINT" else "Hands-free needs an on-device speech recognizer (Android 12+), which this phone doesn't have.",
                    color = if (listeningHandsFree) Palette.Mint else Palette.Amber,
                    fontSize = 12.sp,
                    modifier = Modifier.align(Alignment.CenterHorizontally),
                )
            }
            heardCommand?.takeIf { phase == Phase.ACTING }?.let { Text(it, color = Palette.Paper, fontSize = 12.sp, modifier = Modifier.align(Alignment.CenterHorizontally)) }
            hint?.takeIf { it.first == stepIndex && phase == Phase.ACTING }?.let {
                Text("ON-DEVICE COACH · ${it.second}", color = Palette.MintText, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.align(Alignment.CenterHorizontally))
            }
            if (cs.deviceDistrusted) Text("On-device AI gave unusable answers — checking in the cloud instead.", color = Palette.AmberText, fontSize = 12.sp)
            if (cs.paused != null && phase == Phase.ACTING) {
                Text("Paused: ${cs.paused}.", color = Palette.AmberText, fontSize = 13.sp)
                OutlinedButton(onClick = { checker.confirmManually() }) { Text("I did it (not checked)", color = Palette.AmberText) }
            }
        }
    }
}

@Composable
private fun Wave(talking: Boolean) {
    val t by rememberInfiniteTransition(label = "wave").animateFloat(0f, 6.28f, infiniteRepeatable(tween(600), RepeatMode.Restart), label = "t")
    Row(Modifier.height(24.dp).padding(vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(3.dp), verticalAlignment = Alignment.CenterVertically) {
        repeat(16) { i ->
            val h = if (talking) 0.3f + 0.7f * kotlin.math.abs(kotlin.math.sin(t + i * 0.7f)) else 0.15f
            Box(Modifier.width(4.dp).height(16.dp).scale(1f, h).clip(RoundedCornerShape(4.dp)).background(Palette.Amber))
        }
    }
}

@Composable
internal fun CameraPreview(onReady: (PreviewView) -> Unit) {
    val lifecycleOwner = LocalLifecycleOwner.current
    AndroidView(
        modifier = Modifier.fillMaxSize(),
        factory = { ctx ->
            PreviewView(ctx).also { view ->
                // COMPATIBLE uses a TextureView, so PreviewView.bitmap returns the current frame.
                view.implementationMode = PreviewView.ImplementationMode.COMPATIBLE
                view.scaleType = PreviewView.ScaleType.FILL_CENTER
                val future = ProcessCameraProvider.getInstance(ctx)
                future.addListener({
                    val provider = future.get()
                    val preview = Preview.Builder().build().also { it.surfaceProvider = view.surfaceProvider }
                    provider.unbindAll()
                    provider.bindToLifecycle(lifecycleOwner, CameraSelector.DEFAULT_BACK_CAMERA, preview)
                    onReady(view)
                }, ContextCompat.getMainExecutor(ctx))
            }
        },
    )
}

/** "Say what you did": the character asks, the player answers out loud, a text model judges the meaning. */
@Composable
private fun SpeakBackCard(router: Router, mission: Mission, line: String, lineEn: String, speaker: String, voice: Voice, onDone: (Boolean) -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var hasMic by remember { mutableStateOf(ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) }
    val askMic = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { hasMic = it }
    var stage by remember { mutableStateOf("ask") }
    var heard by remember { mutableStateOf("") }
    var verdict by remember { mutableStateOf<SpeakBackVerdict?>(null) }
    var tries by remember { mutableIntStateOf(0) }
    val ask = ASK[mission.language] ?: "?"
    val where = remember { Speech.where(context) }
    LaunchedEffect(Unit) { voice.play("none", ask, mission.language) }

    fun answer() {
        scope.launch {
            stage = "listening"
            heard = ""
            val text = Speech.listenOnce(context, router, mission.language) { heard = it }
            heard = text
            stage = "judging"
            verdict = SpeakBackJudge.judge(router, line, lineEn, text, mission.language, mission.level)
            tries++
            stage = "verdict"
            verdict?.better?.let { voice.play("none", it, mission.language, 0.9f) }
        }
    }

    Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.55f)), contentAlignment = Alignment.BottomCenter) {
        Column(
            Modifier.fillMaxWidth().safeDrawingPadding().padding(12.dp).clip(RoundedCornerShape(20.dp)).background(Palette.Ink2).border(2.dp, Palette.Amber, RoundedCornerShape(20.dp)).padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text("${speaker.uppercase()} ASKS", color = Palette.AmberText, fontSize = 12.sp, fontWeight = FontWeight.Bold)
            Text(ask, color = Palette.Paper, fontSize = 30.sp, fontWeight = FontWeight.ExtraBold)
            Text("Say what you just did, out loud, in the language you're learning.", color = Palette.Muted, fontSize = 14.sp)
            Text(
                if (where == Speech.Where.ON_DEVICE) "SPEECH: ON THIS PHONE" else "SPEECH: GEMINI, CLOUD",
                color = Palette.OnBright,
                fontSize = 11.sp,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.clip(RoundedCornerShape(99.dp)).background(if (where == Speech.Where.ON_DEVICE) Palette.Mint else Palette.Sky).padding(horizontal = 8.dp, vertical = 3.dp),
            )
            when (stage) {
                "ask" -> Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (hasMic) Cta("🎤 Answer", ::answer) else Cta("Allow microphone", { askMic.launch(Manifest.permission.RECORD_AUDIO) })
                    OutlinedButton(onClick = { onDone(false) }, modifier = Modifier.height(52.dp)) { Text("Skip", color = Palette.AmberText) }
                }
                "listening" -> Text(heard.ifBlank { "Listening…" }, color = Palette.Paper, fontSize = 18.sp)
                "judging" -> Text("Checking what you said…", color = Palette.Paper, fontSize = 18.sp)
                "verdict" -> verdict?.let { v ->
                    Text("“${heard.ifBlank { "…" }}”", color = Palette.Paper, fontSize = 18.sp)
                    Text(if (v.understood) "✓ That's what you did!" else if (heard.isBlank()) "I didn't hear anything." else "Not quite what you did.", color = if (v.understood) Palette.Mint else Palette.Amber, fontWeight = FontWeight.Bold)
                    v.better?.let { Text("Say it like this: $it", color = Palette.Paper) }
                    v.tip?.let { Text(it, color = Palette.Muted, fontSize = 13.sp) }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (!v.understood && tries < 2) OutlinedButton(onClick = ::answer, modifier = Modifier.height(52.dp)) { Text("Try again", color = Palette.AmberText) }
                        Cta("Continue", { onDone(v.understood) })
                    }
                }
            }
        }
    }
}

