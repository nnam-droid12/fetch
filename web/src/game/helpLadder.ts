/**
 * Help ladder per step (brief §4.4.6): the longer a step goes unsolved, the more help appears.
 * Pure timing logic; the UI decides how to show each rung. Timings come from Remote Config.
 */
export interface LadderConfig {
  slowMs: number;
  transcriptMs: number;
  translationMs: number;
}

export const DEFAULT_LADDER: LadderConfig = { slowMs: 12_000, transcriptMs: 25_000, translationMs: 40_000 };

/** 0 = no help yet, 1 = slow line played, 2 = transcript offered, 3 = translation offered (word missed). */
export type Rung = 0 | 1 | 2 | 3;

export function rungAt(elapsedMs: number, cfg: LadderConfig = DEFAULT_LADDER): Rung {
  if (elapsedMs >= cfg.translationMs) return 3;
  if (elapsedMs >= cfg.transcriptMs) return 2;
  if (elapsedMs >= cfg.slowMs) return 1;
  return 0;
}

export type Outcome = "proven" | "shaky" | "missed";

/**
 * What the player actually used decides the outcome, not the clock alone:
 * no help or just the slow line → proven; read the transcript → shaky; read the translation → missed.
 */
export function stepOutcome(used: { transcript: boolean; translation: boolean }): Outcome {
  if (used.translation) return "missed";
  if (used.transcript) return "shaky";
  return "proven";
}

/** Points for the scorecard: listening without reading earns the most. */
export const POINTS: Record<Outcome, number> = { proven: 3, shaky: 1, missed: 0 };
