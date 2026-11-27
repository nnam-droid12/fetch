package com.fetch.app.ai

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import com.fetch.app.Config
import com.google.firebase.ai.InferenceMode
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/**
 * The live situation the hybrid policy decides from on Android (mirrors web/src/ai/situation.ts):
 * connectivity, the on-device model's status, distrust after unusable answers, cloud quota, and the
 * player's private-camera choice (saved on the phone). Every decision is kept for the UI.
 */
object Live {
    private var app: Context? = null
    @Volatile var device: DeviceModel = DeviceModel.NO_API
    @Volatile var distrusted: Boolean = false

    private val _decisions = MutableStateFlow<Map<Stage, Decision>>(emptyMap())
    val decisions: StateFlow<Map<Stage, Decision>> = _decisions

    fun init(context: Context) {
        app = context.applicationContext
    }

    private fun prefs() = app?.getSharedPreferences("fetch.settings", Context.MODE_PRIVATE)

    var privateCamera: Boolean
        get() = prefs()?.getBoolean("privateCamera", false) ?: false
        set(v) {
            prefs()?.edit()?.putBoolean("privateCamera", v)?.apply()
        }

    /** Accessibility: spoken commands during play (on-device recognizer only) and captions from the start. */
    var handsFree: Boolean
        get() = prefs()?.getBoolean("handsFree", false) ?: false
        set(v) {
            prefs()?.edit()?.putBoolean("handsFree", v)?.apply()
        }
    var captionsAlways: Boolean
        get() = prefs()?.getBoolean("captionsAlways", false) ?: false
        set(v) {
            prefs()?.edit()?.putBoolean("captionsAlways", v)?.apply()
        }

    fun online(): Boolean {
        val cm = app?.getSystemService(ConnectivityManager::class.java) ?: return true
        val caps = cm.getNetworkCapabilities(cm.activeNetwork) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }

    fun situation() = Situation(
        online(),
        device,
        distrusted,
        Policy.cloudQuotaExhausted(),
        privateCamera,
        deviceSlow = (Policy.nanoMedianMs() ?: 0) > Config.long("device_slow_ms"),
    )

    private fun override(stage: Stage): String? = runCatching {
        Json.parseToJsonElement(Config.string("policy_overrides")).jsonObject[stage.id]?.jsonPrimitive?.content
    }.getOrNull()

    /** Decide the mode for a stage now and remember it. */
    fun choose(stage: Stage): Decision {
        val d = Policy.decide(stage, situation(), override(stage))
        _decisions.update { it + (stage to d) }
        return d
    }
}

/** The SDK's inference mode for a policy mode (null for "template" and "skip", which aren't model calls). */
fun Mode.sdk(): InferenceMode? = when (this) {
    Mode.PREFER_ON_DEVICE -> InferenceMode.PREFER_ON_DEVICE
    Mode.ONLY_ON_DEVICE -> InferenceMode.ONLY_ON_DEVICE
    Mode.PREFER_IN_CLOUD -> InferenceMode.PREFER_IN_CLOUD
    Mode.ONLY_IN_CLOUD -> InferenceMode.ONLY_IN_CLOUD
    Mode.TEMPLATE, Mode.SKIP -> null
}

/**
 * The SDK's InferenceMode has no readable toString (it prints an object id), so logs, receipts and
 * performance traces use this id: the same strings as the web app ("prefer_on_device", …).
 */
fun InferenceMode.id(): String = when (this) {
    InferenceMode.PREFER_ON_DEVICE -> "prefer_on_device"
    InferenceMode.ONLY_ON_DEVICE -> "only_on_device"
    InferenceMode.PREFER_IN_CLOUD -> "prefer_in_cloud"
    InferenceMode.ONLY_IN_CLOUD -> "only_in_cloud"
    else -> "unknown"
}
