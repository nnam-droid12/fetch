package com.fetch.app.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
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
import com.fetch.app.ai.Summary
import com.fetch.app.game.Outcome
import com.fetch.app.mission.Mission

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
    onCoop: () -> Unit,
) {
    Column(
        Modifier.fillMaxSize().background(Palette.Ink).safeDrawingPadding().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Text("Fetch", color = Palette.Paper, fontSize = 22.sp, fontWeight = FontWeight.ExtraBold)
        Text(
            buildAnnotatedString {
                append("Learn a language by ")
                withStyle(SpanStyle(background = Palette.Amber, color = Palette.AmberInk)) { append("doing") }
                append(" what the voices tell you.")
            },
            color = Palette.Paper,
            fontSize = 36.sp,
            lineHeight = 38.sp,
            fontWeight = FontWeight.ExtraBold,
        )
        Text(
            "A character speaks Spanish. You do what they said. Your camera, watched by an AI model on your own device, confirms you understood.",
            color = Palette.Muted,
            fontSize = 16.sp,
        )
        missions.forEachIndexed { i, m ->
            Column(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).background(Palette.Ink2).padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Row { m.cast.forEach { Portrait(it.id, 48.dp) } }
                    Column {
                        Text("MISSION · ${langName(m.language).uppercase()} · ${m.level}", color = Palette.Amber, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                        Text(m.title, color = Palette.Paper, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                    }
                }
                Text(
                    if (i == 0) "${m.steps.size} steps · about 3 minutes · a cup, a book, a table, keys and a shoe" else "${m.steps.size} gestures · no objects needed · device voice",
                    color = Palette.Muted,
                    fontSize = 14.sp,
                )
                if (hasCamera) Cta(if (i == 0) "Play the demo mission" else "Play", { onPlay(m) }) else Cta("Allow camera", onAskCamera)
            }
        }
        Column(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).background(Palette.Ink2).padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text("TWO PLAYERS · TWO DEVICES", color = Palette.Amber, fontSize = 11.sp, fontWeight = FontWeight.Bold)
            Text("Relay: one says it, the other does it", color = Palette.Paper, fontSize = 20.sp, fontWeight = FontWeight.Bold)
            Text("Take turns giving orders out loud and acting them out. Plays with phones and laptops.", color = Palette.Muted, fontSize = 14.sp)
            if (hasCamera) Cta("Play together", onCoop) else Cta("Allow camera", onAskCamera)
        }
        Text(deviceText, color = Palette.Paper, fontSize = 14.sp, modifier = Modifier.clip(RoundedCornerShape(14.dp)).background(Palette.Ink2).padding(12.dp))
        Row(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Palette.Ink2).padding(12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Column(Modifier.weight(1f)) {
                Text("Private camera mode", color = Palette.Paper, fontWeight = FontWeight.Bold)
                Text("Camera frames are checked only on this phone, never in the cloud. Without on-device AI you confirm each step yourself.", color = Palette.Muted, fontSize = 13.sp)
            }
            Switch(checked = privateCamera, onCheckedChange = onPrivateCamera)
        }
        Text(
            "On supported phones the camera is checked by Gemini Nano on your device; frames don't leave it. Otherwise single frames go to Gemini in the cloud, and the badge says CLOUD.",
            color = Palette.Muted,
            fontSize = 13.sp,
        )
    }
}

fun langName(code: String) = when (code) {
    "es" -> "Spanish"
    "fr" -> "French"
    "de" -> "German"
    else -> code
}

@Composable
fun CompleteScreen(mission: Mission, result: MissionResult, stats: Summary, onAgain: () -> Unit, onHome: () -> Unit) {
    Column(
        Modifier.fillMaxSize().background(Palette.Ink).safeDrawingPadding().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text("MISSION COMPLETE", color = Palette.Amber, fontSize = 12.sp, fontWeight = FontWeight.Bold)
        Text(
            buildAnnotatedString { withStyle(SpanStyle(background = Palette.Amber, color = Palette.AmberInk)) { append("Misión cumplida.") } },
            fontSize = 40.sp,
            fontWeight = FontWeight.ExtraBold,
        )
        Text("${mission.title} · ${result.seconds} s · ${result.points}/${result.maxPoints} points", color = Palette.Muted)
        WordGroup("Proved by doing", result.words.filter { it.outcome == Outcome.PROVEN }, Palette.Mint)
        WordGroup("Needed the words", result.words.filter { it.outcome == Outcome.SHAKY }, Palette.Amber)
        WordGroup("Missed — coming back next time", result.words.filter { it.outcome == Outcome.MISSED }, Palette.Coral)
        if (result.proof.isNotEmpty()) {
            Text("Proof frames (kept on this device)", color = Palette.Paper, fontWeight = FontWeight.Bold)
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                result.proof.forEach { Image(it.asImageBitmap(), null, Modifier.size(96.dp, 72.dp).clip(RoundedCornerShape(10.dp))) }
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Stat("On-device checks", stats.onDevice.toString(), Modifier.weight(1f))
            Stat("Cloud calls", stats.cloud.toString(), Modifier.weight(1f))
        }
        Stat("Camera images sent to the cloud", "${stats.imageBytesToCloud / 1024} KB", Modifier.fillMaxWidth())
        Spacer(Modifier.height(4.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Cta("Play again", onAgain)
            OutlinedButton(onClick = onHome, modifier = Modifier.height(52.dp)) { Text("Home", color = Palette.Amber) }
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
private fun Stat(label: String, value: String, modifier: Modifier) {
    Column(modifier.clip(RoundedCornerShape(12.dp)).background(Palette.Ink3).padding(10.dp)) {
        Text(label, color = Palette.Muted, fontSize = 12.sp)
        Text(value, color = Palette.Paper, fontSize = 24.sp, fontWeight = FontWeight.ExtraBold)
    }
}
