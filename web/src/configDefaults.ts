/**
 * Remote Config (brief §7): model names, thresholds, cadence, help-ladder timings, kill switch and caps
 * change without an app release. These defaults are used offline and until the first fetch completes;
 * they mirror remoteconfig.template.json (a unit test keeps the two in sync).
 */
export const DEFAULTS = {
  model_cloud_check: "gemini-3.5-flash-lite",
  model_inventory: "gemini-3.5-flash-lite",
  mission_template_id: "fetch-mission-v1-2-0",
  tiebreak_template_id: "fetch-tiebreak-v1-0-0",
  transcribe_template_id: "fetch-transcribe-v1-0-0",
  tts_models: "gemini-3.8-flash-tts,gemini-3.8-flash-lite-tts",
  check_confidence_threshold: 0.6,
  check_interval_ms_device: 1500,
  check_interval_ms_cloud: 3000,
  help_slow_ms: 12000,
  help_transcript_ms: 25000,
  help_translation_ms: 40000,
  cloud_tiebreak_enabled: true,
  cloud_generation_enabled: true,
  daily_mission_cap: 5,
  policy_overrides: "{}",
  speak_back_every: 3,
  device_slow_ms: 8000,
  voice_direction: "{}",
  model_live: "gemini-3.1-flash-live-preview",
  live_voice: "Erinome",
  live_enabled: true,
  live_max_seconds: 240,
} as const;
