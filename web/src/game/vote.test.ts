import { describe, expect, it } from "vitest";
import { StepVote } from "./vote";

const yes = { done: true, confidence: 0.9 };
const no = { done: false, confidence: 0.9 };
const weak = { done: true, confidence: 0.3 };

describe("StepVote (2 of last 3)", () => {
  it("one lucky frame does not pass", () => {
    const v = new StepVote(0.6);
    expect(v.push(yes).passed).toBe(false);
  });

  it("two confident yes votes in the last three pass", () => {
    const v = new StepVote(0.6);
    v.push(yes);
    v.push(no);
    expect(v.push(yes).passed).toBe(true);
  });

  it("only the last three votes count", () => {
    const v = new StepVote(0.6);
    v.push(yes);
    v.push(no);
    v.push(no);
    expect(v.push(yes).passed).toBe(false);
  });

  it("low-confidence and invalid outputs count as not done", () => {
    const v = new StepVote(0.6);
    v.push(weak);
    v.push(null);
    expect(v.push(weak).passed).toBe(false);
    expect(v.state().yes).toBe(0);
  });

  it("counts flips and asks for a tie-break after three", () => {
    const v = new StepVote(0.6);
    [yes, no, yes, no].forEach((x) => v.push(x));
    expect(v.state().flips).toBe(3);
    expect(v.needsTieBreak(false)).toBe(true);
  });

  it("always asks for a tie-break on the final step", () => {
    expect(new StepVote(0.6).needsTieBreak(true)).toBe(true);
    expect(new StepVote(0.6).needsTieBreak(false)).toBe(false);
  });

  it("reset clears history", () => {
    const v = new StepVote(0.6);
    v.push(yes);
    v.push(yes);
    v.reset();
    expect(v.state()).toEqual({ passed: false, yes: 0, recent: [], flips: 0 });
  });
});
