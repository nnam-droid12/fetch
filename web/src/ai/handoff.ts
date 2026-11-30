import type { CallLog } from "./router";
import type { Decision } from "./policy";

/**
 * The engine bar: where Fetch's AI is running right now, made easy to see. Two facts, kept apart:
 * - the PLAN: the hybrid policy's current decision for a stage (which Firebase AI Logic mode, and why);
 * - the RESULT: where the last call actually ran, as reported by the Firebase AI Logic SDK (inferenceSource).
 * A handoff banner appears when the plan moves between the device and the cloud.
 */
export type Engine = "device" | "cloud" | "none";

/** The engine a decision points at. PREFER modes point at their preferred engine; the result shows fallbacks. */
export function engineOf(mode: Decision["mode"] | undefined): Engine {
  if (mode === "prefer_on_device" || mode === "only_on_device") return "device";
  if (mode === "prefer_in_cloud" || mode === "only_in_cloud" || mode === "template") return "cloud";
  return "none";
}

export const MODE_NAME: Record<string, string> = {
  prefer_on_device: "PREFER_ON_DEVICE",
  only_on_device: "ONLY_ON_DEVICE",
  prefer_in_cloud: "PREFER_IN_CLOUD",
  only_in_cloud: "ONLY_IN_CLOUD",
  template: "SERVER PROMPT TEMPLATE",
  tts: "GEMINI TTS",
  skip: "NO MODEL CALL",
};

/** One line about the last call: requested mode → where it ran, how long, image bytes that left the device. */
export function lastCallLine(log: CallLog | undefined): string | undefined {
  if (!log) return undefined;
  const mode = MODE_NAME[log.mode] ?? String(log.mode).toUpperCase();
  if (!log.ok) return `${mode} → failed · ${log.latencyMs} ms${log.error ? ` · ${log.error.replace(/\s+/g, " ").slice(0, 120)}` : ""}`;
  const where = log.ranOn === "on_device" ? "ran on device" : log.ranOn === "in_cloud" ? "ran in the cloud" : "ran (unknown)";
  const sent = log.ranOn === "in_cloud" ? `${Math.round(log.imageBytes / 1024)} KB sent` : "0 KB sent";
  const fellBack = (log.mode === "prefer_on_device" && log.ranOn === "in_cloud") || (log.mode === "prefer_in_cloud" && log.ranOn === "on_device") ? " (fallback)" : "";
  return `${mode} → ${where}${fellBack} · ${(log.latencyMs / 1000).toFixed(1)} s · ${sent}`;
}

/** The banner text when the plan moves between engines, or undefined when nothing changed. */
export function handoffMessage(prev: Decision | undefined, next: Decision | undefined): string | undefined {
  if (!prev || !next) return undefined;
  const a = engineOf(prev.mode);
  const b = engineOf(next.mode);
  if (a === b) return undefined;
  if (b === "device") return `Switched to on-device: ${next.reason}`;
  if (b === "cloud") return `Switched to the cloud: ${next.reason}`;
  return `Checks paused: ${next.reason}`;
}
