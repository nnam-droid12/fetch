import { InferenceSource, type InferenceMode } from "firebase/ai";
import { isNetworkError, isQuotaError, noteCloudUnreachable, noteOnDeviceLatency, noteQuotaExhausted } from "./policy";

/** Where a call actually ran. "unknown" when the SDK didn't say (e.g. the call failed). */
export type RanOn = InferenceSource | "unknown";

/** Hybrid modes, plus cloud-only call kinds that have no inference mode (templates, TTS). */
export type CallMode = InferenceMode | "template" | "tts";

export interface CallLog {
  id: number;
  stage: string;
  mode: CallMode;
  ranOn: RanOn;
  /**
   * How `ranOn` was determined: "sdk" = response.inferenceSource; "derived" = a cloud-only call
   * (ONLY_IN_CLOUD, template, TTS) that succeeded but the SDK didn't report a source; "none" = failed.
   */
  ranOnFrom: "sdk" | "derived" | "none";
  latencyMs: number;
  ok: boolean;
  error?: string;
  /** Image bytes in the request. Counted as "sent to cloud" only when ranOn is in_cloud. */
  imageBytes: number;
  at: number;
  /** Why this call ran where it did (from the hybrid policy), shown on the privacy receipt. */
  reason?: string;
}

interface ResponseLike {
  response: { inferenceSource?: InferenceSource };
}

type Listener = (logs: readonly CallLog[]) => void;

/** The single wrapper every model call goes through. Powers counters, the debug panel and the eval. */
export class Router {
  private logs: CallLog[] = [];
  private listeners = new Set<Listener>();
  private callListeners = new Set<(log: CallLog) => void>();
  private nextId = 1;

  constructor(private readonly clock: () => number = () => performance.now()) {}

  async call<T extends ResponseLike>(
    stage: string,
    mode: CallMode,
    imageBytes: number,
    fn: () => Promise<T>,
    reason?: string,
  ): Promise<{ result?: T; log: CallLog }> {
    const start = this.clock();
    let result: T | undefined;
    let error: string | undefined;
    try {
      result = await fn();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
      // Out of cloud quota: the hybrid policy stops asking the cloud for a while.
      if (isQuotaError(error)) noteQuotaExhausted();
      // A cloud call that failed on the network: treat the cloud as unreachable until a probe says otherwise.
      else if (mode !== "only_on_device" && isNetworkError(error)) noteCloudUnreachable();
    }
    const source = result?.response.inferenceSource;
    const cloudOnly = mode === "template" || mode === "tts" || mode === "only_in_cloud";
    const derived = !source && error === undefined && cloudOnly;
    const log: CallLog = {
      id: this.nextId++,
      stage,
      mode,
      ranOn: source ?? (derived ? InferenceSource.IN_CLOUD : "unknown"),
      ranOnFrom: source ? "sdk" : derived ? "derived" : "none",
      latencyMs: Math.round(this.clock() - start),
      ok: error === undefined,
      error,
      imageBytes,
      at: Date.now(),
      ...(reason ? { reason } : {}),
    };
    if (log.ok && log.ranOn === InferenceSource.ON_DEVICE) noteOnDeviceLatency(log.latencyMs);
    this.logs = [log, ...this.logs].slice(0, 200);
    this.listeners.forEach((l) => l(this.logs));
    this.callListeners.forEach((l) => {
      try {
        l(log);
      } catch {
        /* a sink (e.g. performance traces) must never break a model call */
      }
    });
    return { result, log };
  }

  /** One callback per finished call (performance traces). */
  onCall(listener: (log: CallLog) => void): () => void {
    this.callListeners.add(listener);
    return () => {
      this.callListeners.delete(listener);
    };
  }

  logsSnapshot(): readonly CallLog[] {
    return this.logs;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.logs);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Counters for the "How Fetch works" panel. */
  static summarize(logs: readonly CallLog[]) {
    const onDevice = logs.filter((l) => l.ranOn === InferenceSource.ON_DEVICE);
    const cloud = logs.filter((l) => l.ranOn === InferenceSource.IN_CLOUD);
    const avg = (xs: CallLog[]) =>
      xs.length ? Math.round(xs.reduce((s, l) => s + l.latencyMs, 0) / xs.length) : null;
    return {
      onDevice: onDevice.length,
      cloud: cloud.length,
      failed: logs.filter((l) => !l.ok).length,
      avgOnDeviceMs: avg(onDevice),
      avgCloudMs: avg(cloud),
      imageBytesToCloud: cloud.reduce((s, l) => s + l.imageBytes, 0),
    };
  }
}

export const router = new Router();
