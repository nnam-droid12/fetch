/**
 * Replay mode (brief §8): a recorded real session — the camera video plus every model decision with its
 * timestamp — played back through the real game logic (vote, help ladder, scorecard). Nothing is
 * re-judged and nothing is presented as live: every surface says REPLAY.
 */
export interface ReplayEvent {
  /** Milliseconds since the session's camera recording started. */
  t: number;
  /** Mission step the decision was for. */
  step: number;
  stage: string;
  /** Where the check really ran when it was recorded. */
  ranOn: "on_device" | "in_cloud" | "unknown";
  latencyMs: number;
  /** The model's validated answer at the time (null = invalid/failed). */
  check: { done: boolean; confidence: number; seen: string; problem: string } | null;
}

export interface ReplayBundle {
  version: 1;
  missionId: string;
  recordedAt: string;
  /** Free text, e.g. "HP EliteBook, Chrome 157, cloud mode". */
  device: string;
  /** Video file name next to the bundle. */
  video: string;
  events: ReplayEvent[];
}

/**
 * Decisions that should be delivered now: for the step the game is on, recorded at or before the current
 * video time, and not delivered yet. Events for later steps wait until the game reaches that step, so a
 * game that runs slightly slower than the recording still sees every decision in order.
 */
export function dueEvents(events: ReplayEvent[], step: number, videoMs: number, delivered: Set<number>): number[] {
  const due: number[] = [];
  events.forEach((e, i) => {
    if (!delivered.has(i) && e.step === step && e.t <= videoMs) due.push(i);
  });
  return due;
}

export function validateBundle(raw: unknown): ReplayBundle {
  const b = raw as Partial<ReplayBundle>;
  if (!b || b.version !== 1 || typeof b.missionId !== "string" || typeof b.video !== "string" || !Array.isArray(b.events)) {
    throw new Error("Not a Fetch replay bundle");
  }
  const events = b.events.filter((e): e is ReplayEvent => typeof e?.t === "number" && typeof e.step === "number").sort((x, y) => x.t - y.t);
  return { version: 1, missionId: b.missionId, recordedAt: String(b.recordedAt ?? ""), device: String(b.device ?? ""), video: b.video, events };
}
