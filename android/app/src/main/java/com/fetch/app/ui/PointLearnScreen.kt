package com.fetch.app.ui

import androidx.camera.view.PreviewView
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.FilterChip
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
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
import com.fetch.app.ai.CallLog
import com.fetch.app.ai.NameObject
import com.fetch.app.ai.NameResult
import com.fetch.app.ai.Named
import com.fetch.app.ai.RanOn
import com.fetch.app.ai.Router
import com.fetch.app.ai.Stage
import com.fetch.app.ai.SafetyRules
import com.fetch.app.audio.Voice
import com.fetch.app.game.FrameChecker
import com.fetch.app.game.Outcome
import com.fetch.app.progress.ProgressStore
import kotlinx.coroutines.launch

private enum class LearnPhase { LOOK, NAMING, DOING, DONE }
private val PRAISE = mapOf("es" to "¡Perfecto!", "fr" to "Parfait !", "de" to "Perfekt!")
private val ARTICLES = setOf("el", "la", "los", "las", "un", "una", "le", "les", "une", "des", "der", "die", "das", "ein", "eine")

/** "la taza" → "taza": the word stored for review (mirrors web lemmaOf). */
fun lemmaOf(word: String): String {
    val t = word.lowercase().removePrefix("l'").split(Regex("\\s+")).filter { it.isNotBlank() }
    return (if (t.size > 1 && t.first() in ARTICLES) t.drop(1) else t).joinToString(" ")
}

/** Point and learn: hold up anything everyday, hear its name, then do a one-line command with it. */
@Composable
fun PointLearnScreen(router: Router, onExit: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val voice = remember { Voice(context) }
    val rules = remember { SafetyRules.parse(context.assets.open("safety.json").bufferedReader().readText()) }
    val progress = remember { ProgressStore(context) }
    val checker = remember { FrameChecker(router) }
    val cs by checker.state.collectAsState()
    var previewView by remember { mutableStateOf<PreviewView?>(null) }
    var language by remember { mutableStateOf("es") }
    var phase by remember { mutableStateOf(LearnPhase.LOOK) }
    var named by remember { mutableStateOf<Named?>(null) }
    var message by remember { mutableStateOf<String?>(null) }
    var log by remember { mutableStateOf<CallLog?>(null) }
    val learned = remember { mutableStateListOf<String>() }

    DisposableEffect(Unit) { onDispose { voice.release() } }

    // Once named and spoken, the camera checker verifies the command (2 of the last 3 checks).
    LaunchedEffect(phase, named) {
        val n = named ?: return@LaunchedEffect
        if (phase != LearnPhase.DOING) return@LaunchedEffect
        val frame = checker.runStep(n.visualCheck, false) { previewView?.bitmap }
        progress.record(language, listOf(Triple(lemmaOf(n.word), if (frame == null) Outcome.SHAKY else Outcome.PROVEN, n.commandEn)))
        learned += n.word
        phase = LearnPhase.DONE
        voice.play("none", PRAISE[language] ?: "OK", language)
    }

    fun look() {
        val bmp = previewView?.bitmap ?: return
        phase = LearnPhase.NAMING
        message = null
        scope.launch {
            val small = FrameChecker.scale(bmp, 512)
            val (result, l) = NameObject.name(router, small, FrameChecker.jpegBytes(small), language, "A1", rules)
            log = l
            when (result) {
                is NameResult.Ok -> {
                    named = result.named
                    voice.play("none", result.named.word, language, 0.85f)
                    voice.play("none", result.named.command, language, 0.9f)
                    phase = LearnPhase.DOING
                }
                is NameResult.Refused -> { message = result.message; phase = LearnPhase.LOOK }
                is NameResult.Unsure -> { message = result.message; phase = LearnPhase.LOOK }
            }
        }
    }

    Box(Modifier.fillMaxSize().background(Color.Black)) {
        CameraPreview(onReady = { previewView = it })
        EngineBar(router, setOf(Stage.NAME_OBJECT, Stage.FRAME_CHECK), Modifier.safeDrawingPadding().padding(start = 12.dp, end = 12.dp, top = 64.dp))
        if (cs.inFlight || phase == LearnPhase.NAMING) Box(Modifier.fillMaxSize().border(4.dp, Palette.Amber.copy(alpha = 0.7f)))
        Row(Modifier.fillMaxWidth().safeDrawingPadding().padding(12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(onClick = onExit) { Text("←", color = Palette.Paper) }
            Text("POINT AND LEARN", color = Palette.AmberText, fontSize = 12.sp, fontWeight = FontWeight.Bold)
        }
        Column(
            Modifier.align(Alignment.BottomCenter).fillMaxWidth().safeDrawingPadding().padding(12.dp).clip(RoundedCornerShape(20.dp)).background(Palette.Ink.copy(alpha = 0.92f)).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            when (phase) {
                LearnPhase.LOOK, LearnPhase.NAMING -> {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("es", "fr", "de").forEach { l -> FilterChip(selected = language == l, onClick = { language = l }, label = { Text(langName(l)) }) }
                    }
                    Text("Hold up something everyday.", color = Palette.Paper, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                    Text("A cup, a book, a pen, a shoe… you'll hear its name, then do something with it.", color = Palette.Muted, fontSize = 14.sp)
                    Cta(if (phase == LearnPhase.NAMING) "Looking…" else "What's this?", ::look, enabled = phase == LearnPhase.LOOK && previewView != null)
                }
                LearnPhase.DOING -> named?.let {
                    Text(it.word, color = Palette.Paper, fontSize = 34.sp, fontWeight = FontWeight.ExtraBold)
                    Text("${it.command}  (${it.commandEn})", color = Palette.Paper, fontSize = 17.sp)
                    Text("Do it — the camera is checking.", color = Palette.Muted, fontSize = 13.sp)
                    if (cs.paused != null) {
                        Text("Paused: ${cs.paused}.", color = Palette.AmberText, fontSize = 13.sp)
                        OutlinedButton(onClick = { checker.confirmManually() }) { Text("I did it (not checked)", color = Palette.AmberText) }
                    }
                }
                LearnPhase.DONE -> {
                    Text("✓ ${PRAISE[language]}", color = Palette.MintText, fontSize = 30.sp, fontWeight = FontWeight.ExtraBold)
                    Text("${named?.word} is in your words now, with a review scheduled.", color = Palette.Muted, fontSize = 14.sp)
                    Cta("Another one", { named = null; phase = LearnPhase.LOOK })
                }
            }
            message?.let { Text(it, color = Palette.AmberText, fontSize = 14.sp) }
            if (learned.isNotEmpty()) Text("Learned here: ${learned.joinToString(" · ")}", color = Palette.Muted, fontSize = 13.sp)
            log?.takeIf { it.ranOn != RanOn.UNKNOWN }?.let {
                val onDevice = it.ranOn == RanOn.ON_DEVICE
                Text(
                    "${if (onDevice) "ON-DEVICE" else "CLOUD"} · ${it.latencyMs} ms",
                    color = Palette.OnBright,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.clip(RoundedCornerShape(99.dp)).background(if (onDevice) Palette.Mint else Palette.Sky).padding(horizontal = 8.dp, vertical = 3.dp),
                )
            }
        }
    }
}
