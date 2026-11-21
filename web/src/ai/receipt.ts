import { InferenceSource } from "firebase/ai";
import type { CallLog } from "./router";
import pricing from "../../../shared/pricing.json";

/**
 * "What left your device": a receipt for one mission, built only from the router log (real calls).
 * The comparison with a cloud-only design is an estimate and is labelled as one.
 */
export interface ReceiptLine {
  stage: string;
  onDevice: number;
  cloud: number;
  failed: number;
  /** Why the cloud calls of this stage ran in the cloud (deduplicated). */
  reasons: string[];
}

export interface Receipt {
  lines: ReceiptLine[];
  onDevice: number;
  cloud: number;
  cameraBytesToCloud: number;
  cameraFramesOnDevice: number;
  /** Estimate: the same session if every frame check had gone to the cloud. */
  cloudOnly: { frames: number; bytes: number; usd: number };
  /** Estimate of this session's cloud cost at paid-tier prices (camera-check calls only). */
  usdThisSession: number;
  priceSource: { url: string; retrieved: string };
}

export const STAGE_LABEL: Record<string, string> = {
  frame_check: "Watching you (frame checks)",
  tie_break: "Double-checks",
  feedback: "Hints",
  speak_check: "Speaking checks",
  speak_back: "Saying what you did",
  name_object: "Naming objects",
  mission_write: "Writing the mission",
  room_inventory: "Reading your room photos",
  voice_normal: "Voices",
  voice_simple: "Slow voices",
  speech: "Your voice (speech to text)",
  debrief: "Coach's debrief",
};

const CAMERA_STAGES = new Set(["frame_check", "tie_break", "name_object"]);
const perCheckUsd = ((pricing.imageTokens + pricing.checkPromptTokens) * pricing.flashLiteInPerM + pricing.checkOutputTokens * pricing.flashLiteOutPerM) / 1e6;

/**
 * @param speech speech-recognition sessions this mission (not model calls, so not in the router log):
 * on the device, or through the browser's cloud speech service.
 */
export function buildReceipt(logs: readonly CallLog[], since: number, seconds: number, checkIntervalMs: number, speech: { local: boolean }[] = []): Receipt {
  const mine = logs.filter((l) => l.at >= since);
  const byStage = new Map<string, ReceiptLine>();
  for (const l of mine) {
    const line = byStage.get(l.stage) ?? { stage: l.stage, onDevice: 0, cloud: 0, failed: 0, reasons: [] };
    if (!l.ok) line.failed++;
    else if (l.ranOn === InferenceSource.ON_DEVICE) line.onDevice++;
    else if (l.ranOn === InferenceSource.IN_CLOUD) {
      line.cloud++;
      if (l.reason && !line.reasons.includes(l.reason)) line.reasons.push(l.reason);
    }
    byStage.set(l.stage, line);
  }
  const cam = mine.filter((l) => CAMERA_STAGES.has(l.stage) && l.ok);
  const camCloud = cam.filter((l) => l.ranOn === InferenceSource.IN_CLOUD);
  const avgFrame = cam.length ? cam.reduce((s, l) => s + l.imageBytes, 0) / cam.length : pricing.frameBytesMeasured;
  const frames = Math.max(1, Math.round((seconds * 1000) / checkIntervalMs));
  if (speech.length) {
    const cloudSpeech = speech.filter((u) => !u.local).length;
    byStage.set("speech", {
      stage: "speech",
      onDevice: speech.length - cloudSpeech,
      cloud: cloudSpeech,
      failed: 0,
      reasons: cloudSpeech ? ["no on-device speech pack for this language: Chrome used Google's speech service"] : [],
    });
  }
  const lines = [...byStage.values()].sort((a, b) => b.onDevice + b.cloud - (a.onDevice + a.cloud));
  return {
    lines,
    onDevice: lines.reduce((s, l) => s + l.onDevice, 0),
    cloud: lines.reduce((s, l) => s + l.cloud, 0),
    cameraBytesToCloud: camCloud.reduce((s, l) => s + l.imageBytes, 0),
    cameraFramesOnDevice: cam.filter((l) => l.ranOn === InferenceSource.ON_DEVICE).length,
    cloudOnly: { frames, bytes: Math.round(frames * avgFrame), usd: frames * perCheckUsd },
    usdThisSession: camCloud.length * perCheckUsd,
    priceSource: { url: pricing.url, retrieved: pricing.retrieved },
  };
}

export const formatBytes = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${(b / 1024).toFixed(1)} KB`);
