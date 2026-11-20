import { StepVote } from "../game/vote";

/**
 * Frame-check accuracy against human labels (brief §9.1). A person marks, in the recorded video, the
 * moment each step was truly done (labels.doneAtMs[step]). A frame shown at time t for step k is "truly
 * done" iff t ≥ doneAtMs[k]. Pure functions so the numbers are reproducible and unit-tested.
 */
export interface Decision {
  step: number;
  /** When the judged frame was captured, ms since recording start. */
  frameMs: number;
  /** Model verdict; null = invalid output or failed call. */
  done: boolean | null;
  confidence: number;
}

export interface Scores {
  n: number;
  accuracy: number;
  /** Of frames where the step was NOT yet done, the share the model called done (the dangerous error). */
  falseDoneRate: number;
  /** Of frames where the step WAS done, the share the model missed. */
  missRate: number;
  invalid: number;
}

const said = (d: Decision, threshold: number) => d.done === true && d.confidence >= threshold;

export function scoreDecisions(ds: Decision[], doneAtMs: number[], threshold: number): Scores {
  let correct = 0;
  let notDone = 0;
  let falseDone = 0;
  let isDone = 0;
  let missed = 0;
  let invalid = 0;
  for (const d of ds) {
    const at = doneAtMs[d.step];
    if (at === undefined) continue;
    const truth = d.frameMs >= at;
    const pred = said(d, threshold);
    if (d.done === null) invalid++;
    if (pred === truth) correct++;
    if (truth) {
      isDone++;
      if (!pred) missed++;
    } else {
      notDone++;
      if (pred) falseDone++;
    }
  }
  const n = notDone + isDone;
  return { n, accuracy: n ? correct / n : 0, falseDoneRate: notDone ? falseDone / notDone : 0, missRate: isDone ? missed / isDone : 0, invalid };
}

/**
 * Steps that a rule would have passed BEFORE the person actually did them, replaying each step's
 * decisions in order: "single" passes on the first confident yes; "2of3" is the game's StepVote.
 */
export function falseAdvances(ds: Decision[], doneAtMs: number[], threshold: number, rule: "single" | "2of3"): number {
  const steps = [...new Set(ds.map((d) => d.step))];
  let early = 0;
  for (const step of steps) {
    const at = doneAtMs[step];
    if (at === undefined) continue;
    const vote = new StepVote(threshold);
    for (const d of ds.filter((x) => x.step === step).sort((a, b) => a.frameMs - b.frameMs)) {
      const passed = rule === "single" ? said(d, threshold) : vote.push(d.done === null ? null : { done: d.done, confidence: d.confidence }).passed;
      if (passed) {
        if (d.frameMs < at) early++;
        break;
      }
    }
  }
  return early;
}
