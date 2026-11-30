import { cloudQuotaExhausted, cloudUnreachable, noteCloudReachable, nanoMedianMs, decide, type Decision, type DeviceModel, type Situation, type Stage } from "./policy";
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
    // Only an explicit false means offline (some environments have a navigator without onLine); a failed
    // cloud call also counts, because Chrome can report "online" with Wi-Fi off.
    online: (typeof navigator === "undefined" || navigator.onLine !== false) && !cloudUnreachable(),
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

/**
 * While the cloud is marked unreachable, check every few seconds whether the internet is back (a tiny no-cors
 * request: it resolves when the network works, without sending any data of the player's). Then hand back.
 */
let probing = false;
export async function probeCloud(fetcher: typeof fetch = fetch): Promise<boolean> {
  try {
    await fetcher("https://firebasevertexai.googleapis.com/", { mode: "no-cors", cache: "no-store" });
    return true;
  } catch {
    return false;
  }
}
function watchForReconnect() {
  if (probing || typeof window === "undefined") return;
  probing = true;
  const tick = async () => {
    if (!cloudUnreachable()) {
      probing = false;
      return;
    }
    if (await probeCloud()) {
      noteCloudReachable();
      probing = false;
      listeners.forEach((l) => l());
      return;
    }
    window.setTimeout(() => void tick(), 4000);
  };
  window.setTimeout(() => void tick(), 4000);
}

/** Decide the mode for a stage now, remember it, and tell the panel. */
export function choose(stage: Stage): Decision {
  if (cloudUnreachable()) watchForReconnect();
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
