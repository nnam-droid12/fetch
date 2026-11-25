package com.fetch.app.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/** Theme colours, same roles as web/src/styles.css: light pages, dark camera screens. */
data class FetchColors(
    val ink: Color, // page
    val ink2: Color, // card
    val ink3: Color, // quiet fill
    val paper: Color, // text
    val muted: Color,
    val line: Color,
    val amberText: Color,
    val mintText: Color,
    val coralText: Color,
)

val LightFetchColors = FetchColors(
    ink = Color(0xFFF8F6F1), ink2 = Color(0xFFFFFFFF), ink3 = Color(0xFFEFEBE2), paper = Color(0xFF17142B), muted = Color(0xFF5D5970),
    line = Color(0xFFE4DED1), amberText = Color(0xFFA35C00), mintText = Color(0xFF13804A), coralText = Color(0xFFC2410C),
)
val DarkFetchColors = FetchColors(
    ink = Color(0xFF141126), ink2 = Color(0xFF1F1A3A), ink3 = Color(0xFF2C2552), paper = Color(0xFFFFF6E8), muted = Color(0xFFB3AED0),
    line = Color(0xFF3A3266), amberText = Color(0xFFFFB547), mintText = Color(0xFF4ADE9A), coralText = Color(0xFFFF7A59),
)
val LocalFetchColors = staticCompositionLocalOf { LightFetchColors }

/** Camera screens stay dark: overlays read best on video. */
@Composable
fun DarkSurface(content: @Composable () -> Unit) = CompositionLocalProvider(LocalFetchColors provides DarkFetchColors, content = content)

object Palette {
    val Ink: Color @Composable @ReadOnlyComposable get() = LocalFetchColors.current.ink
    val Ink2: Color @Composable @ReadOnlyComposable get() = LocalFetchColors.current.ink2
    val Ink3: Color @Composable @ReadOnlyComposable get() = LocalFetchColors.current.ink3
    val Paper: Color @Composable @ReadOnlyComposable get() = LocalFetchColors.current.paper
    val Muted: Color @Composable @ReadOnlyComposable get() = LocalFetchColors.current.muted
    val Line: Color @Composable @ReadOnlyComposable get() = LocalFetchColors.current.line
    val AmberText: Color @Composable @ReadOnlyComposable get() = LocalFetchColors.current.amberText
    val MintText: Color @Composable @ReadOnlyComposable get() = LocalFetchColors.current.mintText
    val CoralText: Color @Composable @ReadOnlyComposable get() = LocalFetchColors.current.coralText
    /** Dark text on bright fills (badges, ticks), in both themes. */
    val OnBright = Color(0xFF17142B)
    val Amber = Color(0xFFFFB547)
    val AmberInk = Color(0xFF2A1A00)
    val Mint = Color(0xFF4ADE9A)
    val Exam = Color(0xFF9BE37A)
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
            } else if (id == "weber" || id == "jonas") {
                // The exam cast, same looks as web/src/ui/Portrait.tsx.
                val weber = id == "weber"
                drawCircle(Color(if (weber) 0xFF9BE37A else 0xFFFFD166), 50f, Offset(50f, 50f))
                path("M16 100c3-22 17-30 34-30s31 8 34 30z", Color(if (weber) 0xFF1E3A5F else 0xFFC2410C))
                drawOval(Color(if (weber) 0xFFE8B48F else 0xFF7A4A2E), Offset(31f, 29f), Size(38f, 42f))
                if (weber) {
                    drawCircle(Color(0xFF8A8F99), 9f, Offset(50f, 20f))
                    path("M29 46c0-16 9-24 21-24s21 8 21 24c-6-8-14-11-21-11s-15 3-21 11z", Color(0xFF8A8F99))
                } else {
                    path("M29 42c1-13 10-19 21-19s20 6 21 19c-6-5-14-7-21-7s-15 2-21 7z", Color(0xFF141126))
                }
                drawOval(Color.White, Offset(37.8f, 44.2f), Size(6.4f, 7.6f))
                drawOval(Color.White, Offset(55.8f, 44.2f), Size(6.4f, 7.6f))
                drawCircle(Color(0xFF141126), 1.8f, Offset(41.5f, 48.5f))
                drawCircle(Color(0xFF141126), 1.8f, Offset(59.5f, 48.5f))
                if (weber) {
                    val glass = androidx.compose.ui.graphics.drawscope.Stroke(width = 2f)
                    drawCircle(Color(0xFF141126), 6f, Offset(41f, 48f), style = glass)
                    drawCircle(Color(0xFF141126), 6f, Offset(59f, 48f), style = glass)
                    drawLine(Color(0xFF141126), Offset(47f, 48f), Offset(53f, 48f), strokeWidth = 2f)
                }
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
