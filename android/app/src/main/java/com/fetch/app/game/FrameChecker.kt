package com.fetch.app.game

import android.graphics.Bitmap
import android.graphics.Color
import com.fetch.app.Config
import com.fetch.app.ai.CallLog
import com.fetch.app.ai.Live
import com.fetch.app.ai.Mode
import com.fetch.app.ai.Stage
import com.fetch.app.ai.sdk
import com.fetch.app.ai.Models
import com.fetch.app.ai.ParseResult
import com.fetch.app.ai.RanOn
import com.fetch.app.ai.Router
import com.fetch.app.ai.StepCheck
import com.google.firebase.ai.InferenceMode
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import java.io.ByteArrayOutputStream

/** Mirrors web/src/game/useFrameChecker.ts. */
data class CheckerState(
    val inFlight: Boolean = false,
    val lastLog: CallLog? = null,
    val lastCheck: StepCheck? = null,
    val vote: StepVote.State = StepVote.State(false, 0, emptyList(), 0),
    val confirming: Boolean = false,
    val deviceDistrusted: Boolean = false,
    /** Why no check runs right now (the hybrid policy found no usable engine), if so. */
    val paused: String? = null,
)

class FrameChecker(private val router: Router) {
    private val _state = MutableStateFlow(CheckerState())
    val state: StateFlow<CheckerState> = _state

    private var badOnDevice = 0
    private val deviceDistrusted get() = Live.distrusted
    @Volatile private var confirmed = false

    /** The player says they did it (shown only when nothing can check the camera). */
    fun confirmManually() {
        confirmed = true
    }

    /**
     * Runs checks until the step passes, then returns the proof frame. `grab` returns the current
     * camera frame (on the main thread) or null if the camera isn't ready.
     */
    /** Returns the proof frame, or null if the player confirmed the step themselves (nothing could check it). */
    suspend fun runStep(question: String, isFinalStep: Boolean, grab: suspend () -> Bitmap?): Bitmap? {
        val vote = StepVote(Config.double("check_confidence_threshold"))
        val cadence = Cadence(Config.long("check_interval_ms_device"), Config.long("check_interval_ms_cloud"))
        var lastStart = 0L
        var lastThumb = IntArray(0)
        var lastDiff = 255.0
        var cloud = false
        _state.value = CheckerState(deviceDistrusted = deviceDistrusted)
        confirmed = false

        while (true) {
            delay(250)
            if (confirmed) {
                _state.value = _state.value.copy(paused = null)
                return null
            }
            // Hybrid policy: which engine (if any) checks this frame.
            val decision = Live.choose(Stage.FRAME_CHECK)
            val mode = decision.mode.sdk()
            if (mode == null) {
                if (_state.value.paused != decision.reason) _state.value = _state.value.copy(paused = decision.reason)
                continue
            }
            if (_state.value.paused != null) _state.value = _state.value.copy(paused = null)
            val frame = grab() ?: continue
            val thumb = grayThumb(frame)
            lastDiff = maxOf(lastDiff, frameDiff(thumb, lastThumb))
            if (!shouldCheck(System.currentTimeMillis(), false, lastStart, lastDiff, cloud, cadence)) continue
            lastStart = System.currentTimeMillis()
            lastThumb = thumb
            lastDiff = 0.0

            val small = scale(frame, 512)
            _state.value = _state.value.copy(inFlight = true)
            val (parsed, log) = Models.checkFrame(router, "frame_check", mode, question, small, jpegBytes(small), decision.reason)
            cloud = log.ranOn == RanOn.IN_CLOUD
            val check = (parsed as? ParseResult.Ok)?.value
            if (log.ranOn == RanOn.ON_DEVICE) {
                badOnDevice = if (check != null) 0 else badOnDevice + 1
                if (badOnDevice >= 3) Live.distrusted = true
            }
            var v = vote.push(check?.done, check?.confidence ?: 0.0)
            _state.value = _state.value.copy(inFlight = false, lastLog = log, lastCheck = check ?: _state.value.lastCheck, vote = v, deviceDistrusted = deviceDistrusted)

            if (v.passed) {
                val tieBreak = Live.choose(Stage.TIE_BREAK)
                if (Config.bool("cloud_tiebreak_enabled") && vote.needsTieBreak(isFinalStep) && !cloud && tieBreak.mode == Mode.ONLY_IN_CLOUD) {
                    _state.value = _state.value.copy(confirming = true)
                    val reason = if (isFinalStep) "final step: one frame double-checked in the cloud" else "on-device votes flip-flopped: one frame double-checked in the cloud"
                    val (tb, tbLog) = Models.checkFrame(router, "tie_break", InferenceMode.ONLY_IN_CLOUD, question, small, jpegBytes(small), reason)
                    val ok = (tb as? ParseResult.Ok)?.value?.let { it.done && it.confidence >= Config.double("check_confidence_threshold") } == true
                    // Cloud unreachable (offline/quota) → trust the on-device majority.
                    if (!ok && tbLog.ok) {
                        vote.reset()
                        v = vote.state()
                        _state.value = _state.value.copy(confirming = false, vote = v, lastLog = tbLog)
                        continue
                    }
                }
                _state.value = _state.value.copy(confirming = false)
                return small
            }
        }
    }

    companion object {
        fun scale(b: Bitmap, maxSide: Int): Bitmap {
            val s = minOf(1f, maxSide.toFloat() / maxOf(b.width, b.height))
            return if (s >= 1f) b else Bitmap.createScaledBitmap(b, (b.width * s).toInt(), (b.height * s).toInt(), true)
        }

        fun jpegBytes(b: Bitmap): Int = ByteArrayOutputStream().also { b.compress(Bitmap.CompressFormat.JPEG, 80, it) }.size()

        /** 32×24 grayscale thumbnail for the cheap "did anything move?" check. */
        fun grayThumb(b: Bitmap): IntArray {
            val t = Bitmap.createScaledBitmap(b, 32, 24, true)
            val px = IntArray(32 * 24)
            t.getPixels(px, 0, 32, 0, 0, 32, 24)
            return IntArray(px.size) { i -> (Color.red(px[i]) * 77 + Color.green(px[i]) * 150 + Color.blue(px[i]) * 29) shr 8 }
        }
    }
}
