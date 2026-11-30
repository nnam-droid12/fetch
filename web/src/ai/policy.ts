import { InferenceMode } from "firebase/ai";

/**
 * Hybrid inference policy: which Firebase AI Logic mode each stage uses *right now*, and why.
 *
 * The SDK's modes say what to prefer; this policy decides which mode to ask for from the live situation —
 * connectivity, the on-device model's state, recent on-device failures, cloud quota — so Fetch never wastes a
 * cloud call that can't succeed, never waits on a model that isn't there, and always says what it chose.
 * Pure function, exhaustively tested (policy.test.ts); Remote Config can override any stage.
 */
export type Stage =
  | "frame_check" // camera frame + yes/no question, every ~1.5 s
  | "tie_break" // one cloud confirmation of the final step
  | "name_object" // point and learn: name the object the player holds up
  | "feedback" // a short "not yet" nudge in the target language
  | "speak_check" // co-op: did the player say the right thing?
  | "speak_back" // solo: the player says what they just did; judge meaning, suggest a natural version
  | "transcribe" // voice → text when there's no on-device recognizer (audio isn't supported on-device)
  | "debrief" // scorecard: a short personal debrief after the mission (quality first: cloud, Nano offline)
  | "mission_write" // write a mission (cloud template online; on-device offline)
  | "room_inventory" // room photos -> object list (cloud for quality online; Gemini Nano offline)
  | "live_talk"; // speaking rehearsal: a live voice conversation (Gemini Live API, cloud only)

export type DeviceModel = "available" | "downloadable" | "downloading" | "unavailable" | "no-api";

export interface Situation {
  online: boolean;
  device: DeviceModel;
  /** On-device output was unusable repeatedly this session (useFrameChecker's distrust switch). */
  deviceDistrusted: boolean;
  /** The cloud reported quota exhaustion recently (429 / RESOURCE_EXHAUSTED). */
  cloudQuotaExhausted: boolean;
  /** Private camera mode: camera frames never leave the device (ONLY_ON_DEVICE or no check at all). */
  privateCamera?: boolean;
  /** Gemini Nano works here but was measured too slow for interactive use (Remote Config device_slow_ms). */
  deviceSlow?: boolean;
}

/** Stages where the player waits for the answer; a measured-slow device hands these to the cloud. */
const INTERACTIVE: readonly Stage[] = ["frame_check", "name_object", "speak_check", "speak_back"];

/** Stages that send a camera frame. */
export const CAMERA_STAGES: readonly Stage[] = ["frame_check", "tie_break", "name_object", "room_inventory"];

/** "template" = the cloud server prompt template; "skip" = don't call any model, use the code path. */
export type Decision = { mode: InferenceMode | "template" | "skip"; reason: string };

const deviceReady = (s: Situation) => s.device === "available" && !s.deviceDistrusted;
const cloudReady = (s: Situation) => s.online && !s.cloudQuotaExhausted;

export function decide(stage: Stage, s: Situation, override?: string): Decision {
  // The player's privacy choice beats everything, including Remote Config overrides.
  if (s.privateCamera && CAMERA_STAGES.includes(stage)) {
    if (stage === "room_inventory")
      return deviceReady(s)
        ? { mode: InferenceMode.ONLY_ON_DEVICE, reason: "private camera mode: Gemini Nano reads your room photos on this device; they never leave it" }
        : { mode: "skip", reason: "private camera mode: your room photos stay here, and this device has no on-device AI to read them" };
    if ((stage === "frame_check" || stage === "name_object") && deviceReady(s))
      return { mode: InferenceMode.ONLY_ON_DEVICE, reason: "private camera mode: frames are checked on this device and never leave it" };
    return {
      mode: "skip",
      reason: stage === "tie_break" ? "private camera mode: no cloud double-check" : "private camera mode is on and this device has no on-device AI, so nothing checks the camera",
    };
  }
  if (override && override !== "auto") {
    const m = Object.values(InferenceMode).find((x) => x === override);
    if (m) return { mode: m, reason: `Remote Config override (${override})` };
  }
  if (s.deviceSlow && deviceReady(s) && cloudReady(s) && INTERACTIVE.includes(stage)) {
    return { mode: InferenceMode.ONLY_IN_CLOUD, reason: "Gemini Nano was measured too slow on this device for live play: the cloud answers while you wait" };
  }
  switch (stage) {
    case "frame_check":
    case "name_object":
      if (deviceReady(s))
        return {
          mode: InferenceMode.PREFER_ON_DEVICE,
          reason: s.online ? "Gemini Nano ready: check on the device, cloud only if it fails" : "offline: Gemini Nano checks on this device, nothing leaves it",
        };
      if (cloudReady(s)) {
        return {
          mode: InferenceMode.ONLY_IN_CLOUD,
          reason: s.deviceDistrusted ? "on-device answers were unusable: cloud for this session" : s.device === "downloading" ? "Gemini Nano still downloading: cloud until it's ready" : "no on-device model here: cloud",
        };
      }
      return { mode: "skip", reason: s.online ? "cloud quota used up and no on-device model: can't check now" : "offline and no on-device model: can't check now" };

    case "tie_break":
      if (cloudReady(s)) return { mode: InferenceMode.ONLY_IN_CLOUD, reason: "a second opinion from the cloud on the final step" };
      return { mode: "skip", reason: "cloud unavailable: trust the on-device 2-of-3 vote" };

    case "feedback":
      // Frequent and optional: only where it's free and private.
      if (deviceReady(s)) return { mode: InferenceMode.ONLY_ON_DEVICE, reason: "free and private on the device" };
      return { mode: "skip", reason: "no on-device model: show the model's short note instead of spending a cloud call" };

    case "speak_check":
    case "speak_back":
      if (deviceReady(s)) return { mode: InferenceMode.PREFER_ON_DEVICE, reason: "text-only check on the device" };
      if (cloudReady(s)) return { mode: InferenceMode.ONLY_IN_CLOUD, reason: "no on-device model: cloud" };
      return { mode: "skip", reason: "no model available: decide on the word match alone" };

    case "transcribe":
      // Audio can't run on the on-device model, so this is cloud-only by necessity.
      if (cloudReady(s)) return { mode: InferenceMode.ONLY_IN_CLOUD, reason: "no on-device speech pack here: Gemini transcribes your short recording through Firebase AI Logic" };
      return { mode: "skip", reason: `${s.online ? "cloud quota used up" : "offline"} and no on-device speech pack: speaking practice is skipped` };

    case "debrief":
      // Quality matters more than speed here, and it's text about words, not camera or voice: prefer the
      // cloud, and let Gemini Nano write it offline.
      if (cloudReady(s)) return { mode: InferenceMode.PREFER_IN_CLOUD, reason: "a better-written debrief from the cloud; Gemini Nano if the network drops" };
      if (deviceReady(s)) return { mode: InferenceMode.ONLY_ON_DEVICE, reason: `${s.online ? "cloud quota used up" : "offline"}: Gemini Nano writes the debrief` };
      return { mode: "skip", reason: "no model available: the scorecard shows your words without a debrief" };

    case "mission_write":
      if (cloudReady(s)) return { mode: "template", reason: "online: the cloud prompt template writes the best missions" };
      if (deviceReady(s))
        return { mode: InferenceMode.ONLY_ON_DEVICE, reason: `${s.online ? "cloud quota used up" : "offline"}: Gemini Nano writes a shorter mission, same validator` };
      return { mode: "skip", reason: `${s.online ? "cloud quota used up" : "offline"} and no on-device model: safe built-in mission` };

    case "room_inventory":
      // Several photos, once, and the list quality matters: the cloud first, Gemini Nano as the offline net.
      if (cloudReady(s)) return { mode: InferenceMode.PREFER_IN_CLOUD, reason: "your photos are read once in the cloud for the best list; Gemini Nano reads them here if the network drops" };
      if (deviceReady(s))
        return { mode: InferenceMode.ONLY_ON_DEVICE, reason: `${s.online ? "cloud quota used up" : "offline"}: Gemini Nano reads your photos on this device, one at a time` };
      return { mode: "skip", reason: `${s.online ? "cloud quota used up" : "offline"} and no on-device model: use your last room, or try again online` };

    case "live_talk":
      // Live voice models only run in the cloud. Voice streams only while the learner talks; nothing is stored.
      if (cloudReady(s)) return { mode: InferenceMode.ONLY_IN_CLOUD, reason: "a live conversation runs on the Gemini Live API in the cloud; your voice streams only while you talk and isn't stored" };
      return { mode: "skip", reason: `${s.online ? "cloud quota used up" : "offline"}: the live conversation needs the cloud. The listening missions still work` };
  }
}

/** Live situation in the browser (connectivity + a quota flag set by the router). */
let quotaUntil = 0;
export const noteQuotaExhausted = (now = Date.now()) => {
  quotaUntil = now + 10 * 60_000; // back off cloud calls for 10 minutes
};
export const cloudQuotaExhausted = (now = Date.now()) => now < quotaUntil;
/** Clear the backoff (tests, or when the cloud answers again). */
export const resetQuotaBackoff = () => {
  quotaUntil = 0;
};
export const isQuotaError = (error = "") => /\b429\b|RESOURCE_EXHAUSTED|quota/i.test(error);

/**
 * The cloud can be unreachable while the browser still says it's online (Chrome's navigator.onLine stays true
 * with Wi-Fi off when a VPN or virtual network adapter exists). A network failure marks the cloud unreachable
 * until a connectivity probe succeeds (situation.ts), so the policy hands the work to the device.
 */
let cloudDown = false;
export const isNetworkError = (error = "") =>
  /fetch-error|failed to fetch|networkerror|network error|load failed|fetch failed|err_internet_disconnected|err_name_not_resolved|err_network|err_connection|offline/i.test(error);
export const noteCloudUnreachable = () => {
  cloudDown = true;
};
export const cloudUnreachable = () => cloudDown;
export const noteCloudReachable = () => {
  cloudDown = false;
};

/**
 * Measured speed of Gemini Nano on this device: the median of the last on-device calls, remembered
 * between visits (localStorage), so a slow CPU-only machine hands interactive stages to the cloud.
 */
const SPEED_KEY = "fetch.nanoSpeed.v1";
let recent: number[] = (() => {
  try {
    return (JSON.parse(localStorage.getItem(SPEED_KEY) ?? "{}") as { recent?: number[] }).recent ?? [];
  } catch {
    return [];
  }
})();
export function noteOnDeviceLatency(ms: number) {
  recent = [...recent, ms].slice(-5);
  try {
    localStorage.setItem(SPEED_KEY, JSON.stringify({ recent, at: Date.now() }));
  } catch {
    /* private window: keep it in memory */
  }
}
export function nanoMedianMs(): number | undefined {
  if (!recent.length) return undefined;
  const s = [...recent].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}
