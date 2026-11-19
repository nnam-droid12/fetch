/**
 * Adaptive check cadence. Cheap pixel work in code first; the model only runs when it can matter.
 */

/** Mean absolute difference (0..255) between two equally sized grayscale thumbnails. */
export function frameDiff(a: Uint8Array, b: Uint8Array): number {
  if (a.length !== b.length || a.length === 0) return 255;
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs((a[i] ?? 0) - (b[i] ?? 0));
  return sum / a.length;
}

/** RGBA pixels → grayscale bytes. */
export function toGray(rgba: Uint8ClampedArray): Uint8Array {
  const out = new Uint8Array(rgba.length / 4);
  for (let i = 0, j = 0; i < rgba.length; i += 4, j++) {
    out[j] = ((rgba[i] ?? 0) * 77 + (rgba[i + 1] ?? 0) * 150 + (rgba[i + 2] ?? 0) * 29) >> 8;
  }
  return out;
}

export interface CadenceConfig {
  /** Target time between check starts when checks run on the device. */
  onDeviceIntervalMs: number;
  /** Minimum time between check starts when checks run in the cloud (slower, rate-limited). */
  cloudIntervalMs: number;
  /** Below this mean pixel difference, the scene "didn't move". */
  stillThreshold: number;
  /** Even if nothing moved, re-check at least this often. */
  maxIdleMs: number;
}

export const DEFAULT_CADENCE: CadenceConfig = {
  onDeviceIntervalMs: 1500, // Remote Config check_interval_ms_device
  cloudIntervalMs: 3000, // Remote Config check_interval_ms_cloud
  stillThreshold: 4,
  maxIdleMs: 6000,
};

export type Decision = { run: true } | { run: false; reason: "in-flight" | "too-soon" | "still" };

/**
 * Should a check start now? Never two in flight; respect the interval for where checks run;
 * skip the model when the frame barely changed since the last check (unless we've idled too long).
 */
export function shouldCheck(
  now: number,
  s: { inFlight: boolean; lastStart: number; lastDiff: number; cloud: boolean },
  cfg: CadenceConfig = DEFAULT_CADENCE,
): Decision {
  if (s.inFlight) return { run: false, reason: "in-flight" };
  const since = now - s.lastStart;
  if (since < (s.cloud ? cfg.cloudIntervalMs : cfg.onDeviceIntervalMs)) return { run: false, reason: "too-soon" };
  if (s.lastDiff < cfg.stillThreshold && since < cfg.maxIdleMs) return { run: false, reason: "still" };
  return { run: true };
}
