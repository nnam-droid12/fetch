import { describe, expect, it } from "vitest";
import { falseAdvances, scoreDecisions, type Decision } from "./metrics";

const d = (step: number, frameMs: number, done: boolean | null, confidence = 0.9): Decision => ({ step, frameMs, done, confidence });

describe("scoreDecisions", () => {
  it("scores against the labelled done-times", () => {
    // Step 0 truly done at 5 s.
    const ds = [d(0, 1000, false), d(0, 3000, true), d(0, 6000, true), d(0, 7000, false)];
    const s = scoreDecisions(ds, [5000], 0.6);
    expect(s).toMatchObject({ n: 4, invalid: 0 });
    expect(s.accuracy).toBeCloseTo(0.5);
    expect(s.falseDoneRate).toBeCloseTo(0.5); // 1 of 2 not-done frames called done
    expect(s.missRate).toBeCloseTo(0.5); // 1 of 2 done frames missed
  });

  it("treats low confidence and invalid output as 'not done'", () => {
    const s = scoreDecisions([d(0, 6000, true, 0.2), d(0, 7000, null, 0)], [5000], 0.6);
    expect(s).toMatchObject({ missRate: 1, invalid: 1 });
  });
});

describe("falseAdvances", () => {
  it("one lucky early yes advances a single-check rule but not the 2-of-3 vote", () => {
    const ds = [d(0, 1000, true), d(0, 2000, false), d(0, 6000, true), d(0, 7000, true)];
    expect(falseAdvances(ds, [5000], 0.6, "single")).toBe(1);
    expect(falseAdvances(ds, [5000], 0.6, "2of3")).toBe(0);
  });

  it("counts per step", () => {
    const ds = [d(0, 1000, true), d(0, 1500, true), d(1, 9000, true), d(1, 9500, true)];
    expect(falseAdvances(ds, [5000, 8000], 0.6, "2of3")).toBe(1);
  });
});
