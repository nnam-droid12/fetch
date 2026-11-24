import { InferenceMode } from "firebase/ai";
import type { Stage } from "./policy";

/**
 * Every AI feature in Fetch and the inference mode it uses by default, with the reason. One source for
 * the "How Fetch works" panel and the docs; a test checks every policy stage is listed. The live policy
 * (policy.ts) can move a feature to another engine when the situation changes, and says why.
 */
export interface Feature {
  name: string;
  stage: Stage | "voice";
  mode: InferenceMode | "server template" | "cloud TTS";
  why: string;
}

export const FEATURES: Feature[] = [
  { name: "Watching you do it", stage: "frame_check", mode: InferenceMode.PREFER_ON_DEVICE, why: "every 1.5 s: free, private, works offline; the cloud only when Nano can't" },
  { name: "Private camera mode", stage: "frame_check", mode: InferenceMode.ONLY_ON_DEVICE, why: "your choice: camera frames never leave this device" },
  { name: "Point and learn: naming what you hold up", stage: "name_object", mode: InferenceMode.PREFER_ON_DEVICE, why: "a camera frame: on the device when it can be; private mode keeps it there" },
  { name: "Hints when you're stuck", stage: "feedback", mode: InferenceMode.ONLY_ON_DEVICE, why: "frequent and optional: never worth a cloud call" },
  { name: "Speaking checks", stage: "speak_back", mode: InferenceMode.PREFER_ON_DEVICE, why: "short text, so even text-only on-device models can judge it" },
  { name: "Speaking practice: judging your interview answers", stage: "speak_back", mode: InferenceMode.PREFER_ON_DEVICE, why: "short text: Gemini Nano on the device when ready, the cloud otherwise" },
  { name: "Speaking practice, live (Android app)", stage: "live_talk", mode: InferenceMode.ONLY_IN_CLOUD, why: "a live voice conversation on the Gemini Live API; live models don't run on devices" },
  { name: "Turning your voice into text", stage: "transcribe", mode: InferenceMode.ONLY_IN_CLOUD, why: "only when Chrome has no on-device speech pack: on-device models don't take audio yet" },
  { name: "Co-op: did your partner say it?", stage: "speak_check", mode: InferenceMode.PREFER_ON_DEVICE, why: "text only, works offline" },
  { name: "Final-step double-check", stage: "tie_break", mode: InferenceMode.ONLY_IN_CLOUD, why: "one frame, a second opinion from a bigger model" },
  { name: "Coach's debrief", stage: "debrief", mode: InferenceMode.PREFER_IN_CLOUD, why: "writing quality first; Gemini Nano writes it offline" },
  { name: "Reading your room photos", stage: "room_inventory", mode: InferenceMode.PREFER_IN_CLOUD, why: "several photos at once read best in the cloud; offline, Gemini Nano reads them one at a time" },
  { name: "Writing your mission", stage: "mission_write", mode: "server template", why: "creative and long; the prompt lives on the server. Offline: Gemini Nano, same prompt" },
  { name: "Character voices", stage: "voice", mode: "cloud TTS", why: "no on-device text-to-speech; made once, then kept for offline play" },
];

export const MODE_SHORT: Record<string, string> = {
  [InferenceMode.PREFER_ON_DEVICE]: "Prefer on-device",
  [InferenceMode.ONLY_ON_DEVICE]: "On-device only",
  [InferenceMode.PREFER_IN_CLOUD]: "Prefer cloud",
  [InferenceMode.ONLY_IN_CLOUD]: "Cloud only",
  "server template": "Cloud template",
  "cloud TTS": "Cloud TTS",
};
