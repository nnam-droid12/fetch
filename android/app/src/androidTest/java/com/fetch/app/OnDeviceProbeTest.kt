package com.fetch.app

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.util.Log
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.fetch.app.ai.Models
import com.fetch.app.ai.OnDevice
import com.fetch.app.ai.ParseResult
import com.fetch.app.ai.Router
import com.fetch.app.game.FrameChecker
import com.google.firebase.ai.InferenceMode
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

/**
 * On-device probe for real phones (Firebase Test Lab): is Gemini Nano available through Firebase AI
 * Logic, and how fast and correct is Fetch's frame check on it? Records what happens; it does not
 * assert success, because "unavailable" is a result too. Output: files/ondevice-probe.json + logcat
 * lines tagged FETCH_PROBE, and a home-screen screenshot.
 */
@RunWith(AndroidJUnit4::class)
class OnDeviceProbeTest {
    private val tag = "FETCH_PROBE"
    private val instr = InstrumentationRegistry.getInstrumentation()
    private val ctx = instr.targetContext
    private val out = File(ctx.getExternalFilesDir(null), "probe").apply { mkdirs() }

    private fun log(msg: String) = Log.i(tag, msg)

    /** A plain synthetic scene: big red circle on white. */
    private fun redCircle(): Bitmap = Bitmap.createBitmap(512, 384, Bitmap.Config.ARGB_8888).also {
        val c = Canvas(it)
        c.drawColor(Color.WHITE)
        c.drawCircle(256f, 192f, 120f, Paint().apply { color = Color.RED; isAntiAlias = true })
    }

    @Test
    fun probe(): Unit = runBlocking {
        // 1. The real app's home screen, for a visual check.
        ActivityScenario.launch(MainActivity::class.java).use {
            Thread.sleep(6000)
            instr.uiAutomation.takeScreenshot()?.let { shot ->
                File(out, "home.png").outputStream().use { shot.compress(Bitmap.CompressFormat.PNG, 100, it) }
            }
        }

        // 2. Model status; download if needed (the user-facing app does this at launch too).
        val before = OnDevice.status()
        log("status_before=$before")
        val downloadLog = mutableListOf<String>()
        if (before == OnDevice.Status.DOWNLOADABLE || before == OnDevice.Status.DOWNLOADING) {
            withTimeoutOrNull(8 * 60_000L) { OnDevice.download()?.collect { downloadLog += it; log("download: $it") } }
        }
        val after = OnDevice.status()
        log("status_after=$after")

        // 3. Real frame checks through Firebase AI Logic, on-device only.
        val router = Router()
        val img = redCircle()
        val bytes = FrameChecker.jpegBytes(img)
        val cases = List(8) { "Is there a red circle in this image?" to true } + List(4) { "Is there a blue square in this image?" to false }
        val runs = buildJsonArray {
            if (after == OnDevice.Status.AVAILABLE) {
                for ((q, expected) in cases) {
                    val (parsed, callLog) = Models.checkFrame(router, "probe", InferenceMode.ONLY_ON_DEVICE, q, img, bytes)
                    val ok = parsed as? ParseResult.Ok
                    log("q='$q' ranOn=${callLog.ranOn} ms=${callLog.latencyMs} valid=${ok != null} done=${ok?.value?.done} err=${callLog.error ?: (parsed as? ParseResult.Err)?.error}")
                    add(
                        buildJsonObject {
                            put("question", q)
                            put("expected", expected)
                            put("ranOn", callLog.ranOn.name)
                            put("latencyMs", callLog.latencyMs)
                            put("valid", ok != null)
                            ok?.value?.let { put("done", it.done); put("confidence", it.confidence); put("seen", it.seen) }
                            callLog.error?.let { put("error", it) }
                        },
                    )
                }
            }
        }
        val report = buildJsonObject {
            put("device", "${android.os.Build.MANUFACTURER} ${android.os.Build.MODEL}")
            put("api", android.os.Build.VERSION.SDK_INT)
            put("statusBefore", before.name)
            put("statusAfter", after.name)
            put("download", buildJsonArray { downloadLog.forEach { add(kotlinx.serialization.json.JsonPrimitive(it)) } })
            put("runs", runs)
        }
        File(out, "ondevice-probe.json").writeText(report.toString())
        log("report=$report")
    }
}
