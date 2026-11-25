package com.fetch.app.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import com.fetch.app.Config
import com.fetch.app.ai.CallLog
import com.fetch.app.ai.Debrief
import com.fetch.app.ai.Live
import com.fetch.app.ai.DebriefWord
import com.fetch.app.ai.DebriefWriter
import com.fetch.app.ai.Pricing
import com.fetch.app.ai.RanOn
import com.fetch.app.ai.Receipt
import com.fetch.app.ai.Router
import com.fetch.app.ai.STAGE_LABEL
import com.fetch.app.ai.buildReceipt
import com.fetch.app.game.Outcome
import com.fetch.app.mission.Mission
import com.fetch.app.mission.Missions

@Composable
fun Cta(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true) {
    Button(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier.height(52.dp),
        shape = RoundedCornerShape(99.dp),
        colors = ButtonDefaults.buttonColors(containerColor = Palette.Amber, contentColor = Palette.AmberInk),
    ) { Text(text, fontWeight = FontWeight.Bold, fontSize = 16.sp) }
}

@Composable
fun HomeScreen(
    missions: List<Mission>,
    deviceText: String,
    onPlay: (Mission) -> Unit,
    hasCamera: Boolean,
    onAskCamera: () -> Unit,
    privateCamera: Boolean,
    onPrivateCamera: (Boolean) -> Unit,
    onLearn: () -> Unit,
    onTalk: () -> Unit,
    onCoop: () -> Unit,
) {
    val exam = missions.firstOrNull { it.id == Missions.EXAM_ID }
    val demo = missions.firstOrNull { it.id != Missions.EXAM_ID }
    val warmups = missions.filter { it !== exam && it !== demo }
    val hour = remember { java.util.Calendar.getInstance().get(java.util.Calendar.HOUR_OF_DAY) }
    val greeting = if (hour < 12) "Good morning" else if (hour < 18) "Good afternoon" else "Good evening"
    Column(
        Modifier.fillMaxSize().background(Palette.Ink).safeDrawingPadding().verticalScroll(rememberScrollState()).padding(horizontal = 18.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        // App bar
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("F", color = Palette.AmberInk, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp, modifier = Modifier.clip(RoundedCornerShape(12.dp)).background(Palette.Amber).padding(horizontal = 12.dp, vertical = 6.dp))
            Text("Fetch", color = Palette.Paper, fontSize = 22.sp, fontWeight = FontWeight.ExtraBold, modifier = Modifier.weight(1f))
            Text("German · A1", color = Color(0xFF2F7D32), fontWeight = FontWeight.Bold, fontSize = 13.sp, modifier = Modifier.clip(RoundedCornerShape(99.dp)).background(Color(0xFFE3F5D9)).padding(horizontal = 12.dp, vertical = 6.dp))
        }
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text("${greeting.uppercase()} · LISTENING PRACTICE FOR LANGUAGE EXAMS", color = Palette.AmberText, fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
            Text(
                buildAnnotatedString {
                    append("Understand what you hear by ")
                    withStyle(SpanStyle(background = Palette.Amber, color = Palette.AmberInk)) { append("doing") }
                    append(" it.")
                },
                color = Palette.Paper,
                fontSize = 30.sp,
                lineHeight = 33.sp,
                fontWeight = FontWeight.ExtraBold,
            )
            Text("A character speaks, you do it with things on your table, and your camera proves you understood.", color = Palette.Muted, fontSize = 15.sp)
        }

        // Course card with its lessons
        Card {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Row { (exam?.cast ?: emptyList()).forEach { Portrait(it.id, 46.dp) } }
                Column {
                    Text("YOUR COURSE", color = Color(0xFF2F7D32), fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
                    Text("German A1 · exam practice", color = Palette.Paper, fontSize = 19.sp, fontWeight = FontWeight.Bold)
                    Text("For the A1 certificate, e.g. Germany's family-reunion visa", color = Palette.Muted, fontSize = 12.sp)
                }
            }
            if (exam != null) {
                Lesson(1, "LISTENING", exam.title, "${exam.steps.size} spoken instructions · about 3 min · a few coins, a pen, a book, a cup and keys", next = true) {
                    if (hasCamera) Cta("Start German A1 practice", { onPlay(exam) }, Modifier.fillMaxWidth()) else Cta("Allow camera", onAskCamera, Modifier.fillMaxWidth())
                }
            }
            if (Config.bool("live_enabled")) {
                Lesson(2, "SPEAKING", "Talk to Frau Weber, live", "7 questions from the A1 speaking test · a live voice conversation") {
                    Secondary("Start speaking practice", onTalk)
                }
            }
        }

        Text("More practice", color = Palette.Paper, fontSize = 17.sp, fontWeight = FontWeight.Bold)
        if (demo != null) {
            Tile("▶", Color(0xFFFFD0C2), demo.title, "Spanish demo · ${demo.steps.size} steps · a cup, a book, a table, keys and a shoe") {
                if (hasCamera) Secondary("Play the demo mission", { onPlay(demo) }) else Secondary("Allow camera", onAskCamera)
            }
        }
        Tile("☝", Color(0xFFCFE0FF), "Point and learn", "Hold up any object, hear its name, then use it.") {
            if (hasCamera) Secondary("Point and learn", onLearn) else Secondary("Allow camera", onAskCamera)
        }
        Tile("⇄", Color(0xFFE3D9FF), "Relay, for two", "One says the instruction, the other does it. Phones and laptops.") {
            if (hasCamera) Secondary("Play together", onCoop) else Secondary("Allow camera", onAskCamera)
        }
        warmups.forEach { m ->
            Tile("✋", Color(0xFFFFE4A8), m.title, "${langName(m.language)} warm-up · ${m.steps.size} gestures · no objects needed") {
                if (hasCamera) Secondary("Play", { onPlay(m) }) else Secondary("Allow camera", onAskCamera)
            }
        }

        Text("On-device AI", color = Palette.Paper, fontSize = 17.sp, fontWeight = FontWeight.Bold)
        Card { Text(deviceText, color = Palette.Paper, fontSize = 14.sp) }
        Text("Settings", color = Palette.Paper, fontSize = 17.sp, fontWeight = FontWeight.Bold)
        Row(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(Palette.Ink2).border(1.dp, Palette.Line, RoundedCornerShape(18.dp)).padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Column(Modifier.weight(1f)) {
                Text("Private camera mode", color = Palette.Paper, fontWeight = FontWeight.Bold)
                Text("Camera frames are checked only on this phone, never in the cloud. Without on-device AI you confirm each step yourself.", color = Palette.Muted, fontSize = 13.sp)
            }
            Switch(checked = privateCamera, onCheckedChange = onPrivateCamera)
        }
        AccessibilitySwitch("Hands-free play", "Say \"again\", \"slower\", \"words\", \"English\" or \"skip\" while your hands are busy. Uses the phone's on-device speech recognizer only.", Live.handsFree) { Live.handsFree = it }
        AccessibilitySwitch("Captions from the start", "Show each line as it's spoken, with no points penalty (for hard-of-hearing learners). Text size and contrast follow your phone's settings.", Live.captionsAlways) { Live.captionsAlways = it }
        Text(
            "🔒 On supported phones Gemini Nano checks the camera on your device, and frames don't leave it. Otherwise single frames go to Gemini in the cloud, and the badge says CLOUD.",
            color = Palette.Muted,
            fontSize = 13.sp,
        )
    }
}

/** A white card with a hairline and rounded corners, like the web app's cards. */
@Composable
private fun Card(content: @Composable () -> Unit) {
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).background(Palette.Ink2).border(1.dp, Palette.Line, RoundedCornerShape(24.dp)).padding(18.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) { content() }
}

@Composable
private fun Lesson(n: Int, skill: String, title: String, meta: String, next: Boolean = false, action: @Composable () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Spacer(Modifier.fillMaxWidth().height(1.dp).background(Palette.Line))
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(
                if (skill == "LISTENING") "🎧" else "🎤",
                fontSize = 20.sp,
                modifier = Modifier.clip(RoundedCornerShape(14.dp)).background(if (next) Palette.Amber else Palette.Ink3).padding(horizontal = 11.dp, vertical = 8.dp),
            )
            Column(Modifier.weight(1f)) {
                Text("LESSON $n · $skill", color = Palette.Muted, fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
                Text(title, color = Palette.Paper, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                Text(meta, color = Palette.Muted, fontSize = 13.sp)
            }
        }
        action()
    }
}

@Composable
private fun Tile(glyph: String, tint: Color, title: String, body: String, action: @Composable () -> Unit) {
    Card {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(glyph, fontSize = 18.sp, color = Palette.OnBright, modifier = Modifier.clip(RoundedCornerShape(12.dp)).background(tint).padding(horizontal = 12.dp, vertical = 7.dp))
            Column(Modifier.weight(1f)) {
                Text(title, color = Palette.Paper, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                Text(body, color = Palette.Muted, fontSize = 13.sp)
            }
        }
        action()
    }
}

/** Secondary button: white with a hairline, dark text (the web app's .btn). */
@Composable
fun Secondary(text: String, onClick: () -> Unit, modifier: Modifier = Modifier) {
    OutlinedButton(
        onClick = onClick,
        modifier = modifier.fillMaxWidth().height(48.dp),
        shape = RoundedCornerShape(99.dp),
        border = androidx.compose.foundation.BorderStroke(1.5.dp, Palette.Line),
        colors = ButtonDefaults.outlinedButtonColors(containerColor = Palette.Ink2, contentColor = Palette.Paper),
    ) { Text(text, fontWeight = FontWeight.SemiBold, fontSize = 15.sp) }
}

fun langName(code: String) = when (code) {
    "es" -> "Spanish"
    "fr" -> "French"
    "de" -> "German"
    else -> code
}

@Composable
fun CompleteScreen(mission: Mission, result: MissionResult, router: Router, onAgain: () -> Unit, onHome: () -> Unit) {
    val context = LocalContext.current
    val logs by router.logs.collectAsState()
    val pricing = remember { Pricing.parse(context.assets.open("pricing.json").bufferedReader().readText()) }
    val receipt = buildReceipt(logs, result.startedAt, result.seconds, Config.long("check_interval_ms_device"), pricing)
    var debrief by remember { mutableStateOf<Pair<Debrief?, CallLog?>?>(null) }
    LaunchedEffect(Unit) {
        debrief = DebriefWriter.write(router, mission.title, mission.language, mission.level, result.words.map { DebriefWord(it.lemma, it.outcome.name.lowercase()) })
    }
    Column(
        Modifier.fillMaxSize().background(Palette.Ink).safeDrawingPadding().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text("MISSION COMPLETE", color = Palette.AmberText, fontSize = 12.sp, fontWeight = FontWeight.Bold)
        Text(
            buildAnnotatedString { withStyle(SpanStyle(background = Palette.Amber, color = Palette.AmberInk)) { append(com.fetch.app.mission.missionDone(mission.language)) } },
            fontSize = 40.sp,
            fontWeight = FontWeight.ExtraBold,
        )
        Text("${mission.title} · ${result.seconds} s · ${result.points}/${result.maxPoints} points", color = Palette.Muted)
        val d = debrief
        if (d == null || d.first != null) {
            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Palette.Ink2).padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Coach's debrief", color = Palette.Paper, fontWeight = FontWeight.Bold, fontSize = 18.sp)
                    d?.second?.let { Badge(it.ranOn) }
                }
                if (d == null) Text("Writing your debrief…", color = Palette.Muted, fontSize = 13.sp)
                d?.first?.let {
                    Text(it.summary, color = Palette.Paper)
                    if (it.practice != null) Text("${it.practice} — ${it.practiceEn}", color = Palette.AmberText, fontWeight = FontWeight.SemiBold)
                }
            }
        }
        WordGroup("Proved by doing", result.words.filter { it.outcome == Outcome.PROVEN }, Palette.Mint)
        WordGroup("Needed the words", result.words.filter { it.outcome == Outcome.SHAKY }, Palette.Amber)
        WordGroup("Missed — coming back next time", result.words.filter { it.outcome == Outcome.MISSED }, Palette.Coral)
        if (result.proof.isNotEmpty()) {
            Text("Proof frames (kept on this device)", color = Palette.Paper, fontWeight = FontWeight.Bold)
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                result.proof.forEach { Image(it.asImageBitmap(), null, Modifier.size(96.dp, 72.dp).clip(RoundedCornerShape(10.dp))) }
            }
        }
        ReceiptCard(receipt, pricing)
        Spacer(Modifier.height(4.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Cta("Play again", onAgain)
            OutlinedButton(onClick = onHome, modifier = Modifier.height(52.dp)) { Text("Home", color = Palette.AmberText) }
        }
    }
}

@Composable
private fun WordGroup(title: String, words: List<WordResult>, color: Color) {
    val unique = words.distinctBy { it.lemma }
    if (unique.isEmpty()) return
    Text(title, color = Palette.Paper, fontWeight = FontWeight.Bold)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        unique.forEach {
            Text(it.lemma, color = color, fontWeight = FontWeight.SemiBold, modifier = Modifier.clip(RoundedCornerShape(99.dp)).background(Palette.Ink3).padding(horizontal = 12.dp, vertical = 6.dp))
        }
    }
}

@Composable
private fun AccessibilitySwitch(title: String, body: String, initial: Boolean, onChange: (Boolean) -> Unit) {
    var on by remember { mutableStateOf(initial) }
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Palette.Ink2).padding(12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(Modifier.weight(1f)) {
            Text(title, color = Palette.Paper, fontWeight = FontWeight.Bold)
            Text(body, color = Palette.Muted, fontSize = 13.sp)
        }
        Switch(checked = on, onCheckedChange = { on = it; onChange(it) })
    }
}

@Composable
private fun Badge(ranOn: RanOn) {
    val (label, color) = when (ranOn) {
        RanOn.ON_DEVICE -> "ON-DEVICE" to Palette.Mint
        RanOn.IN_CLOUD -> "CLOUD" to Palette.Sky
        RanOn.UNKNOWN -> "FAILED" to Palette.Coral
    }
    Text(label, color = Palette.OnBright, fontSize = 11.sp, fontWeight = FontWeight.Bold, modifier = Modifier.clip(RoundedCornerShape(99.dp)).background(color).padding(horizontal = 8.dp, vertical = 3.dp))
}

/** "What left your device": camera bytes, every stage on-device vs cloud and why, and the cloud-only estimate. */
@Composable
private fun ReceiptCard(r: Receipt, pricing: Pricing) {
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Palette.Ink2).padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("What left your device", color = Palette.Paper, fontWeight = FontWeight.Bold, fontSize = 18.sp)
        Text(
            buildAnnotatedString {
                withStyle(SpanStyle(color = if (r.cameraBytesToCloud == 0L) Palette.Mint else Palette.Amber, fontWeight = FontWeight.ExtraBold, fontSize = 24.sp)) {
                    append("%.1f KB".format(r.cameraBytesToCloud / 1024.0))
                }
                append(" of camera images sent to the cloud · ${r.cameraChecksOnDevice} camera checks ran on this phone")
            },
            color = Palette.Paper,
        )
        r.lines.forEach { l ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Column(Modifier.weight(1f)) {
                    Text(STAGE_LABEL[l.stage] ?: l.stage.replace('_', ' '), color = Palette.Paper, fontSize = 14.sp)
                    l.reasons.forEach { Text(it, color = Palette.Muted, fontSize = 12.sp) }
                    if (l.failed > 0) Text("${l.failed} failed (counted as \"not yet\")", color = Palette.Muted, fontSize = 12.sp)
                }
                Text("${l.onDevice} on device · ${l.cloud} cloud", color = Palette.Paper, fontSize = 13.sp)
            }
        }
        Text(
            "A cloud-only design would have sent about ${r.cloudOnlyFrames} camera frames (${r.cloudOnlyBytes / 1024} KB) of your room to a server for this mission, " +
                "about $%.4f at paid-tier prices; this session's camera checks cost about $%.4f. Estimates from published prices (${pricing.retrieved}).".format(r.cloudOnlyUsd, r.usdThisSession),
            color = Palette.Muted,
            fontSize = 12.sp,
        )
    }
}

@Composable
private fun Stat(label: String, value: String, modifier: Modifier) {
    Column(modifier.clip(RoundedCornerShape(12.dp)).background(Palette.Ink3).padding(10.dp)) {
        Text(label, color = Palette.Muted, fontSize = 12.sp)
        Text(value, color = Palette.Paper, fontSize = 24.sp, fontWeight = FontWeight.ExtraBold)
    }
}
