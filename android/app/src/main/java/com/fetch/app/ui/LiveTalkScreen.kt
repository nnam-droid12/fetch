package com.fetch.app.ui

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import com.fetch.app.Config
import com.fetch.app.ai.Live
import com.fetch.app.ai.LiveTalk
import com.fetch.app.ai.Mode
import com.fetch.app.ai.Router
import com.fetch.app.ai.Stage
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private enum class TalkPhase { READY, CONNECTING, LIVE, DONE, ERROR }

/** Speaking rehearsal with Frau Weber over the Gemini Live API (mirrors web/src/ui/LiveTalk.tsx). */
@Composable
fun LiveTalkScreen(router: Router, onExit: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var hasMic by remember { mutableStateOf(ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) }
    val askMic = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { hasMic = it }
    var phase by remember { mutableStateOf(TalkPhase.READY) }
    val answers = remember { mutableStateMapOf<String, LiveTalk.Answer>() }
    var tip by remember { mutableStateOf("") }
    var error by remember { mutableStateOf("") }
    var seconds by remember { mutableStateOf(0) }
    var session by remember { mutableStateOf<LiveTalk.Session?>(null) }
    val maxSeconds = Config.long("live_max_seconds").toInt()
    val plan = remember { Live.choose(Stage.LIVE_TALK) }

    fun finish() {
        val s = session
        session = null
        phase = TalkPhase.DONE
        scope.launch { s?.stop() }
    }

    fun start() {
        answers.clear(); tip = ""; error = ""; seconds = 0
        phase = TalkPhase.CONNECTING
        scope.launch {
            runCatching {
                LiveTalk.start(router) { e ->
                    when (e) {
                        is LiveTalk.Event.Answered -> answers[e.answer.topic] = e.answer
                        is LiveTalk.Event.Finished -> {
                            if (e.tip.isNotEmpty()) tip = e.tip
                            // Let her say goodbye before hanging up.
                            scope.launch { delay(6000); if (phase == TalkPhase.LIVE) finish() }
                        }
                        is LiveTalk.Event.Rejected -> Unit
                    }
                }
            }.onSuccess { session = it; phase = TalkPhase.LIVE }
                .onFailure { error = it.message ?: "Couldn't start the conversation"; phase = TalkPhase.ERROR }
        }
    }

    LaunchedEffect(phase) {
        while (phase == TalkPhase.LIVE) {
            delay(1000)
            seconds++
            if (seconds >= maxSeconds) finish()
        }
    }
    DisposableEffect(Unit) { onDispose { val s = session; if (s != null) scope.launch { s.stop() } } }

    Column(
        Modifier.fillMaxSize().background(Palette.Ink).safeDrawingPadding().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text(
            "←  Home",
            color = Palette.Paper,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.clip(RoundedCornerShape(99.dp)).background(Palette.Ink2).border(1.dp, Palette.Line, RoundedCornerShape(99.dp)).clickable(onClick = onExit).padding(horizontal = 16.dp, vertical = 10.dp),
        )
        Text("SPEAKING PRACTICE · GERMAN · A1", color = Palette.MintText, fontSize = 11.sp, fontWeight = FontWeight.Bold)
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            Portrait("weber", 88.dp, talking = phase == TalkPhase.LIVE)
            Text("Introduce yourself to Frau Weber.", color = Palette.Paper, fontSize = 26.sp, lineHeight = 28.sp, fontWeight = FontWeight.ExtraBold)
        }
        Text("The A1 speaking test starts like this. She asks one question at a time; you answer out loud in German. You can invent your answers.", color = Palette.Muted, fontSize = 15.sp)
        Text("LIVE · GEMINI LIVE API · CLOUD", color = Palette.OnBright, fontSize = 11.sp, fontWeight = FontWeight.Bold, modifier = Modifier.clip(RoundedCornerShape(99.dp)).background(Palette.Sky).padding(horizontal = 10.dp, vertical = 4.dp))

        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(Palette.Ink2).padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            LiveTalk.TOPICS.forEach { t ->
                val a = answers[t]
                Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(if (a != null) "✓" else "", color = Palette.OnBright, fontSize = 13.sp, fontWeight = FontWeight.Bold, modifier = Modifier.size(22.dp).clip(CircleShape).background(if (a != null) Palette.Mint else Palette.Ink3).padding(start = 6.dp))
                    Column {
                        Text("${LiveTalk.LABEL_DE[t]}  ·  ${LiveTalk.LABEL_EN[t]}", color = Palette.Paper, fontSize = 15.sp)
                        if (a != null && a.words.isNotEmpty()) Text(a.words.take(6).joinToString(" · "), color = Palette.MintText, fontSize = 13.sp)
                    }
                }
            }
        }

        when {
            !Config.bool("live_enabled") -> Text("Live speaking practice is paused right now. The listening missions work as usual.", color = Palette.Muted, fontSize = 14.sp)
            plan.mode == Mode.SKIP -> Text(plan.reason, color = Palette.Muted, fontSize = 14.sp)
            !hasMic -> Cta("Allow microphone", { askMic.launch(Manifest.permission.RECORD_AUDIO) })
            phase == TalkPhase.READY || phase == TalkPhase.ERROR -> {
                if (phase == TalkPhase.ERROR) Text(error, color = Palette.CoralText, fontSize = 14.sp)
                Cta(if (phase == TalkPhase.ERROR) "Try again" else "Start talking", { start() })
            }
            phase == TalkPhase.CONNECTING -> Text("Calling Frau Weber…", color = Palette.Paper, fontSize = 16.sp)
            phase == TalkPhase.LIVE -> {
                Text("● Live · ${seconds / 60}:${"%02d".format(seconds % 60)} / ${maxSeconds / 60}:${"%02d".format(maxSeconds % 60)}", color = Palette.CoralText, fontWeight = FontWeight.Bold)
                Cta("Finish", { finish() })
            }
            else -> {
                val n = answers.size
                Text("$n of ${LiveTalk.TOPICS.size} topics answered, ${answers.values.count { it.fullSentence }} in full sentences.", color = Palette.Paper, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                if (tip.isNotEmpty()) Text(tip, color = Palette.Muted, fontSize = 15.sp)
                Cta("Practise again", { start() })
            }
        }
        Text("Your voice streams to Gemini only while you talk. Nothing is recorded or saved. Headphones help.", color = Palette.Muted, fontSize = 13.sp)
    }
}
