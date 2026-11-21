import { cloudQuotaExhausted, nanoMedianMs, decide, type Decision, type DeviceModel, type Situation, type Stage } from "./policy";
import { cfg } from "../config";
import { getProgress } from "../progress/store";

/**
 * The live situation the hybrid policy decides from, and the latest decision per stage (shown in the
 * "How it works" panel). Module state, so every caller sees the same picture.
 */
let device: DeviceModel = "no-api";
let distrusted = false;

const latest = new Map<Stage, Decision & { at: number }>();
const listeners = new Set<() => void>();

export const setDeviceModel = (d: DeviceModel) => {
  device = d;
};
export const setDeviceDistrusted = (v: boolean) => {
  distrusted = v;
};

export function situation(): Situation {
  return {
    // Only an explicit false means offline (some environments have a navigator without onLine).
    online: typeof navigator === "undefined" || navigator.onLine !== false,
    device,
    deviceDistrusted: distrusted,
    cloudQuotaExhausted: cloudQuotaExhausted(),
    privateCamera: !!getProgress().settings.privateCamera,
    deviceSlow: (nanoMedianMs() ?? 0) > cfg("device_slow_ms"),
  };
}

function overrides(): Record<string, string> {
  try {
    return JSON.parse(cfg("policy_overrides")) as Record<string, string>;
  } catch {
    return {};
  }
}

/** Decide the mode for a stage now, remember it, and tell the panel. */
export function choose(stage: Stage): Decision {
  const d = decide(stage, situation(), overrides()[stage]);
  const prev = latest.get(stage);
  latest.set(stage, { ...d, at: Date.now() });
  if (prev?.mode !== d.mode || prev?.reason !== d.reason) listeners.forEach((l) => l());
  return d;
}

export const latestDecisions = () => [...latest.entries()];
export const onDecisions = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
