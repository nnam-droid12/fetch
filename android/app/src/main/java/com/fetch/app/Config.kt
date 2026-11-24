package com.fetch.app

import com.google.firebase.Firebase
import com.google.firebase.remoteconfig.remoteConfig
import com.google.firebase.remoteconfig.remoteConfigSettings

/**
 * Remote Config, same parameters and defaults as web (web/src/configDefaults.ts and
 * remoteconfig.template.json — a unit test keeps all three in sync).
 */
object Config {
    val DEFAULTS: Map<String, Any> = mapOf(
        "model_cloud_check" to "gemini-3.5-flash-lite",
        "model_inventory" to "gemini-3.5-flash-lite",
        "mission_template_id" to "fetch-mission-v1-2-0",
        "tiebreak_template_id" to "fetch-tiebreak-v1-0-0",
        "transcribe_template_id" to "fetch-transcribe-v1-0-0",
        "tts_models" to "gemini-3.8-flash-tts,gemini-3.8-flash-lite-tts",
        "check_confidence_threshold" to 0.6,
        "check_interval_ms_device" to 1500L,
        "check_interval_ms_cloud" to 3000L,
        "help_slow_ms" to 12000L,
        "help_transcript_ms" to 25000L,
        "help_translation_ms" to 40000L,
        "cloud_tiebreak_enabled" to true,
        "cloud_generation_enabled" to true,
        "daily_mission_cap" to 5L,
        "policy_overrides" to "{}",
        "speak_back_every" to 3L,
        "device_slow_ms" to 8000L,
        "voice_direction" to "{}",
        "model_live" to "gemini-3.1-flash-live-preview",
        "live_voice" to "Erinome",
        "live_enabled" to true,
        "live_max_seconds" to 240L,
    )

    private val rc by lazy {
        Firebase.remoteConfig.apply {
            setConfigSettingsAsync(remoteConfigSettings { minimumFetchIntervalInSeconds = 3600 })
            setDefaultsAsync(DEFAULTS)
        }
    }

    fun init() {
        runCatching { rc.fetchAndActivate() }
    }

    fun string(key: String): String = runCatching { rc.getString(key) }.getOrNull()?.ifBlank { null } ?: DEFAULTS[key].toString()
    fun long(key: String): Long = runCatching { rc.getLong(key) }.getOrNull()?.takeIf { it > 0 } ?: (DEFAULTS[key] as Long)
    fun double(key: String): Double = runCatching { rc.getDouble(key) }.getOrNull()?.takeIf { it > 0 } ?: (DEFAULTS[key] as Double)
    fun bool(key: String): Boolean = runCatching { rc.getBoolean(key) }.getOrDefault(DEFAULTS[key] as Boolean)
}
