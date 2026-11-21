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
  | "feedback" // a short "not yet" nudge in the target language
  | "speak_check" // co-op: did the player say the right thing?
  | "speak_back" // solo: the player says what they just did; judge meaning, suggest a natural version
  | "mission_write"; // write a mission (cloud template online; on-device offline)

export type DeviceModel = "available" | "downloadable" | "downloading" | "unavailable" | "no-api";

export interface Situation {
  online: boolean;
  device: DeviceModel;
  /** On-device output was unusable repeatedly this session (useFrameChecker's distrust switch). */
  deviceDistrusted: boolean;
  /** The cloud reported quota exhaustion recently (429 / RESOURCE_EXHAUSTED). */
  cloudQuotaExhausted: boolean;
}

/** "template" = the cloud server prompt template; "skip" = don't call any model, use the code path. */
export type Decision = { mode: InferenceMode | "template" | "skip"; reason: string };

const deviceReady = (s: Situation) => s.device === "available" && !s.deviceDistrusted;
const cloudReady = (s: Situation) => s.online && !s.cloudQuotaExhausted;

export function decide(stage: Stage, s: Situation, override?: string): Decision {
  if (override && override !== "auto") {
    const m = Object.values(InferenceMode).find((x) => x === override);
    if (m) return { mode: m, reason: `Remote Config override (${override})` };
  }
  switch (stage) {
    case "frame_check":
      if (deviceReady(s)) return { mode: InferenceMode.PREFER_ON_DEVICE, reason: "Gemini Nano ready: check on the device, cloud only if it fails" };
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

    case "mission_write":
      if (cloudReady(s)) return { mode: "template", reason: "online: the cloud prompt template writes the best missions" };
      if (deviceReady(s))
        return { mode: InferenceMode.ONLY_ON_DEVICE, reason: `${s.online ? "cloud quota used up" : "offline"}: Gemini Nano writes a shorter mission, same validator` };
      return { mode: "skip", reason: `${s.online ? "cloud quota used up" : "offline"} and no on-device model: safe built-in mission` };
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
