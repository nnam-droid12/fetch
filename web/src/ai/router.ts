import { InferenceSource, type InferenceMode } from "firebase/ai";

/** Where a call actually ran. "unknown" when the SDK didn't say (e.g. the call failed). */
export type RanOn = InferenceSource | "unknown";

export interface CallLog {
  id: number;
  stage: string;
  mode: InferenceMode;
  ranOn: RanOn;
  /** How `ranOn` was determined: "sdk" = response.inferenceSource, "none" = no response. */
  ranOnFrom: "sdk" | "none";
  latencyMs: number;
  ok: boolean;
  error?: string;
  /** Image bytes in the request. Counted as "sent to cloud" only when ranOn is in_cloud. */
  imageBytes: number;
  at: number;
}

interface ResponseLike {
  response: { inferenceSource?: InferenceSource };
}

type Listener = (logs: readonly CallLog[]) => void;

/** The single wrapper every model call goes through. Powers counters, the debug panel and the eval. */
export class Router {
  private logs: CallLog[] = [];
  private listeners = new Set<Listener>();
  private nextId = 1;

  constructor(private readonly clock: () => number = () => performance.now()) {}

  async call<T extends ResponseLike>(
    stage: string,
    mode: InferenceMode,
    imageBytes: number,
    fn: () => Promise<T>,
  ): Promise<{ result?: T; log: CallLog }> {
    const start = this.clock();
    let result: T | undefined;
    let error: string | undefined;
    try {
      result = await fn();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
    const source = result?.response.inferenceSource;
    const log: CallLog = {
      id: this.nextId++,
      stage,
      mode,
      ranOn: source ?? "unknown",
      ranOnFrom: source ? "sdk" : "none",
      latencyMs: Math.round(this.clock() - start),
      ok: error === undefined,
      error,
      imageBytes,
      at: Date.now(),
    };
    this.logs = [log, ...this.logs].slice(0, 200);
    this.listeners.forEach((l) => l(this.logs));
    return { result, log };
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
