import { getPerformance, trace } from "firebase/performance";
import { app } from "../firebase";
import { router, type CallLog } from "./router";
import { situation } from "./situation";

/**
 * Firebase Performance Monitoring: one custom code trace per AI call (`ai_<stage>`), so the console shows
 * real-world latency per stage, split by where it actually ran, whether the SDK fell back, and how often
 * Gemini Nano is ready on players' devices. Numbers only: no prompts, images, words or user ids.
 */
export type FallbackKind = "to_cloud" | "to_device" | "none";

export function fallbackOf(log: Pick<CallLog, "mode" | "ranOn">): FallbackKind {
  if (log.mode === "prefer_on_device" && log.ranOn === "in_cloud") return "to_cloud";
  if (log.mode === "prefer_in_cloud" && log.ranOn === "on_device") return "to_device";
  return "none";
}

/** Trace name, attributes (max 5, values ≤100 chars) and metrics for one call. */
export function traceOf(log: CallLog, nano: string) {
  const result = log.ok ? "ok" : /\b429\b|RESOURCE_EXHAUSTED|quota/i.test(log.error ?? "") ? "quota" : /app.?check|attestation|403/i.test(log.error ?? "") ? "app_check" : "error";
  return {
    name: `ai_${log.stage}`.replace(/[^A-Za-z0-9_]/g, "_").slice(0, 100),
    attributes: { mode: log.mode, ran_on: log.ranOn, result, fallback: fallbackOf(log), nano },
    metrics: { image_kb: Math.round(log.imageBytes / 1024) },
  };
}

let started = false;
export function startPerformanceTraces() {
  // Not in tests or automated browsers: their numbers would pollute real players' data.
  if (started || typeof navigator === "undefined" || navigator.webdriver || import.meta.env.MODE === "test") return;
  started = true;
  try {
    const perf = getPerformance(app);
    router.onCall((log) => {
      const t = traceOf(log, situation().device);
      trace(perf, t.name).record(log.at - log.latencyMs, Math.max(1, log.latencyMs), { attributes: t.attributes, metrics: t.metrics });
    });
  } catch {
    /* Performance Monitoring unavailable (e.g. blocked): the app works the same */
  }
}
