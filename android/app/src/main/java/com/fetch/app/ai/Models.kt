package com.fetch.app.ai

import com.google.firebase.Firebase
import com.google.firebase.ai.GenerativeModel
import com.google.firebase.ai.InferenceMode
import com.google.firebase.ai.InferenceSource
import com.google.firebase.ai.OnDeviceConfig
import com.google.firebase.ai.ai
import com.google.firebase.ai.type.GenerativeBackend

// M0: a constant. Moves to Remote Config (`model_cloud_check`) in M3.
const val CLOUD_CHECK_MODEL = "gemini-3.5-flash-lite"

/** Inference modes the M0 screen lets you compare. */
enum class CheckMode(val label: String, val mode: InferenceMode) {
    PREFER_ON_DEVICE("Prefer on-device", InferenceMode.PREFER_ON_DEVICE),
    ONLY_ON_DEVICE("Only on-device", InferenceMode.ONLY_ON_DEVICE),
    ONLY_IN_CLOUD("Only cloud", InferenceMode.ONLY_IN_CLOUD),
}

object Models {
    // Limited-use App Check tokens: generative models enforce replay protection.
    private val ai by lazy {
        Firebase.ai(backend = GenerativeBackend.googleAI(), useLimitedUseAppCheckTokens = true)
    }
    private val cache = mutableMapOf<CheckMode, GenerativeModel>()

    fun frameCheck(mode: CheckMode): GenerativeModel = cache.getOrPut(mode) {
        ai.generativeModel(
            modelName = CLOUD_CHECK_MODEL,
            onDeviceConfig = OnDeviceConfig(mode = mode.mode, maxOutputTokens = 200),
        )
    }
}

fun InferenceSource.toRanOn(): RanOn = when (this) {
    InferenceSource.ON_DEVICE -> RanOn.ON_DEVICE
    InferenceSource.IN_CLOUD -> RanOn.IN_CLOUD
    else -> RanOn.UNKNOWN
}
