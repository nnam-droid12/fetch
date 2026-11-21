package com.fetch.app.ai

import android.graphics.Bitmap
import com.fetch.app.Config
import com.google.firebase.Firebase
import com.google.firebase.ai.DownloadStatus
import com.google.firebase.ai.GenerativeModel
import com.google.firebase.ai.InferenceMode
import com.google.firebase.ai.InferenceSource
import com.google.firebase.ai.OnDeviceConfig
import com.google.firebase.ai.OnDeviceModelStatus
import com.google.firebase.ai.ai
import com.google.firebase.ai.type.GenerativeBackend
import com.google.firebase.ai.type.content
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

object Models {
    // Limited-use App Check tokens: generative models enforce replay protection.
    private val ai by lazy { Firebase.ai(backend = GenerativeBackend.googleAI(), useLimitedUseAppCheckTokens = true) }
    private val cache = mutableMapOf<String, GenerativeModel>()

    /** Frame-check model per inference mode; cloud model name from Remote Config. */
    fun frameCheck(mode: InferenceMode): GenerativeModel {
        val cloud = Config.string("model_cloud_check")
        return cache.getOrPut("$mode|$cloud") {
            ai.generativeModel(modelName = cloud, onDeviceConfig = OnDeviceConfig(mode = mode, maxOutputTokens = 200))
        }
    }

    /** Text model for one inference mode (separate instance per configuration, as Firebase AI Logic requires). */
    fun text(mode: InferenceMode, maxOutputTokens: Int = 200): GenerativeModel {
        val cloud = Config.string("model_cloud_check")
        return cache.getOrPut("text|$mode|$maxOutputTokens|$cloud") {
            ai.generativeModel(modelName = cloud, onDeviceConfig = OnDeviceConfig(mode = mode, maxOutputTokens = maxOutputTokens))
        }
    }

    /** One frame + one yes/no question through the router. Never throws. */
    suspend fun checkFrame(router: Router, stage: String, mode: InferenceMode, question: String, frame: Bitmap, jpegBytes: Int, reason: String? = null): Pair<ParseResult?, CallLog> {
        val model = frameCheck(mode)
        val short = wantShortAnswer(mode == InferenceMode.ONLY_IN_CLOUD, Policy.nanoMedianMs(), Config.long("device_slow_ms"))
        val (text, log) = router.call(stage, mode.toString(), jpegBytes, reason) {
            val r = model.generateContent(
                content {
                    image(frame)
                    text(if (short) checkPromptShort(question) else checkPrompt(question))
                },
            )
            r.text to r.inferenceSource.toRanOn()
        }
        return text?.let(::parseStepCheck) to log
    }
}

fun InferenceSource.toRanOn(): RanOn = when (this) {
    InferenceSource.ON_DEVICE -> RanOn.ON_DEVICE
    InferenceSource.IN_CLOUD -> RanOn.IN_CLOUD
    else -> RanOn.UNKNOWN
}

/** On-device model status and download (the "Karrot problem": start the download early, show progress). */
object OnDevice {
    enum class Status { AVAILABLE, DOWNLOADABLE, DOWNLOADING, UNAVAILABLE, UNKNOWN }

    private fun ext() = Models.frameCheck(InferenceMode.PREFER_ON_DEVICE).onDeviceExtension

    suspend fun status(): Status = runCatching {
        when (ext()?.checkStatus()) {
            OnDeviceModelStatus.AVAILABLE -> Status.AVAILABLE
            OnDeviceModelStatus.DOWNLOADABLE -> Status.DOWNLOADABLE
            OnDeviceModelStatus.DOWNLOADING -> Status.DOWNLOADING
            OnDeviceModelStatus.UNAVAILABLE -> Status.UNAVAILABLE
            else -> Status.UNKNOWN
        }
    }.getOrDefault(Status.UNKNOWN)

    /** Emits a human-readable progress line per download event. */
    fun download(): Flow<String>? = ext()?.download()?.map { s ->
        when (s) {
            is DownloadStatus.DownloadStarted -> "On-device AI: download started"
            is DownloadStatus.DownloadInProgress -> "On-device AI: downloading… ${s.totalBytesDownloaded / 1_000_000} MB"
            is DownloadStatus.DownloadCompleted -> "On-device AI ready"
            is DownloadStatus.DownloadFailed -> "On-device AI download failed — using cloud"
            else -> s.toString()
        }
    }
}
