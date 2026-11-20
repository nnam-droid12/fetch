package com.fetch.app.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/** Same palette as web/src/styles.css. */
object Palette {
    val Ink = Color(0xFF141126)
    val Ink2 = Color(0xFF1F1A3A)
    val Ink3 = Color(0xFF2C2552)
    val Paper = Color(0xFFFFF6E8)
    val Muted = Color(0xFFA7A1C4)
    val Amber = Color(0xFFFFB547)
    val AmberInk = Color(0xFF2A1A00)
    val Mint = Color(0xFF4ADE9A)
    val Sky = Color(0xFF7AA7FF)
    val Coral = Color(0xFFFF7A59)
}

private fun DrawScope.path(d: String, color: Color) = drawPath(PathParser().parsePathString(d).toPath(), color)

/** Original portraits, drawn from the same SVG paths as web/src/ui/Portrait.tsx (100×100 viewBox). */
@Composable
fun Portrait(id: String, size: Dp = 64.dp, talking: Boolean = false) {
    Canvas(Modifier.size(size)) {
        scale(this.size.width / 100f, pivot = Offset.Zero) {
            if (id == "bruno") {
                drawCircle(Color(0xFFFF7A59), 50f, Offset(50f, 50f))
                path("M16 100c3-22 17-30 34-30s31 8 34 30z", Color(0xFF2B2350))
                drawOval(Color(0xFFC98A5E), Offset(31f, 29f), Size(38f, 42f))
                path("M27 42c-2-16 10-24 23-24s26 7 23 24c-3-6-8-9-12-9-3 4-9 5-14 2-6 3-14 2-20 7z", Color(0xFF1D1A2F))
                drawOval(Color.White, Offset(37.8f, 44.2f), Size(6.4f, 7.6f))
                drawOval(Color.White, Offset(55.8f, 44.2f), Size(6.4f, 7.6f))
                drawCircle(Color(0xFF141126), 1.8f, Offset(41.5f, 48.5f))
                drawCircle(Color(0xFF141126), 1.8f, Offset(59.5f, 48.5f))
                path("M74 34c3 4 4 7 1 9s-6-2-1-9z", Color(0xFF7AD3FF))
            } else {
                drawCircle(Color(0xFF2FB3A0), 50f, Offset(50f, 50f))
                path("M16 100c3-22 17-30 34-30s31 8 34 30z", Color(0xFF1D1A2F))
                path("M26 54c-4-24 8-36 24-36s28 12 24 36l-4 14H30z", Color(0xFF1D1A2F))
                drawOval(Color(0xFF8D5A3B), Offset(31f, 29f), Size(38f, 42f))
                path("M31 44c4-12 12-17 19-17s15 5 19 17c-8-5-24-6-38 0z", Color(0xFF1D1A2F))
                path("M37 44h10a4 4 0 0 1 4 4v1a4 4 0 0 1-4 4h-6a4 4 0 0 1-4-4z", Color(0xFF141126))
                path("M53 44h10a4 4 0 0 1 4 4v1a4 4 0 0 1-4 4h-6a4 4 0 0 1-4-4z", Color(0xFF141126))
            }
            val mouthH = if (talking) 8f else 4.4f
            drawOval(Color(0xFF4A1F1A), Offset(45f, 61f - mouthH / 2), Size(10f, mouthH))
        }
    }
}
