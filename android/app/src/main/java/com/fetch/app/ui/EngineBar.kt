package com.fetch.app.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.fetch.app.ai.Decision
import com.fetch.app.ai.Handoff
import com.fetch.app.ai.Live
import com.fetch.app.ai.Router
import com.fetch.app.ai.Stage
import kotlinx.coroutines.delay

private val DeviceGreen = Color(0xFF4ADE9A)
private val CloudBlue = Color(0xFF7AA7FF)

/**
 * Always-visible engine bar on camera screens (mirrors web/src/ui/EngineBar.tsx): the hybrid policy's plan
 * and its reason, where the last call really ran (the SDK's inferenceSource), and a banner on every
 * device ⇄ cloud handoff.
 */
@Composable
fun EngineBar(router: Router, stages: Set<Stage>, modifier: Modifier = Modifier) {
    val decisions by Live.decisions.collectAsState()
    val logs by router.logs.collectAsState()
    val plan: Decision? = decisions.entries.firstOrNull { it.key in stages }?.value
    val last = logs.firstOrNull { l -> stages.any { it.id == l.stage } }
    var prev by remember { mutableStateOf(plan) }
    var banner by remember { mutableStateOf<Pair<String, Handoff.Engine>?>(null) }

    LaunchedEffect(plan) {
        Handoff.message(prev, plan)?.let { banner = it to Handoff.engineOf(plan?.mode) }
        prev = plan
    }
    LaunchedEffect(banner) {
        if (banner != null) {
            delay(6000)
            banner = null
        }
    }

    val engine = Handoff.engineOf(plan?.mode)
    Column(
        modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Color(0xD9141126)).border(1.dp, Color(0x22FFFFFF), RoundedCornerShape(16.dp)).padding(10.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Light("ON DEVICE · Gemini Nano", engine == Handoff.Engine.DEVICE, DeviceGreen)
            Light("CLOUD · Gemini", engine == Handoff.Engine.CLOUD, CloudBlue)
        }
        Text("via Firebase AI Logic", color = Palette.Amber, fontSize = 11.sp, fontWeight = FontWeight.Bold)
        Text(
            if (plan != null) "${Handoff.modeName(plan.mode.id)} · ${plan.reason}" else "Deciding at the first check…",
            color = Color(0xFFFFF6E8),
            fontSize = 12.sp,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        Handoff.lastCallLine(last)?.let { Text("Last check: $it", color = if (last?.ok == false) Color(0xFFFF9A80) else Color(0xFFB3AED0), fontSize = 11.sp, maxLines = 3, overflow = TextOverflow.Ellipsis) }
        AnimatedVisibility(visible = banner != null, enter = slideInVertically() + fadeIn(), exit = fadeOut()) {
            val b = banner
            if (b != null) {
                Text(
                    "⇄ ${b.first}",
                    color = Palette.OnBright,
                    fontWeight = FontWeight.Bold,
                    fontSize = 12.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp))
                        .background(when (b.second) { Handoff.Engine.DEVICE -> DeviceGreen; Handoff.Engine.CLOUD -> CloudBlue; Handoff.Engine.NONE -> Palette.Coral })
                        .padding(horizontal = 10.dp, vertical = 7.dp),
                )
            }
        }
    }
}

@Composable
private fun Light(label: String, on: Boolean, color: Color) {
    Row(
        Modifier.clip(RoundedCornerShape(99.dp)).background(if (on) color else Color.Transparent).border(1.5.dp, if (on) color else Color(0x33FFFFFF), RoundedCornerShape(99.dp)).padding(horizontal = 9.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Box(Modifier.size(8.dp).clip(CircleShape).background(if (on) Palette.OnBright else Color(0x44FFFFFF)))
        Text(label, color = if (on) Palette.OnBright else Color(0xFFB3AED0), fontSize = 11.sp, fontWeight = FontWeight.Bold)
    }
}

