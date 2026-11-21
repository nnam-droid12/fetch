import { describe, expect, it } from "vitest";
import { OBJECTS, questionsFor, summarize, percent, type BenchCheck } from "./bench";

describe("questionsFor", () => {
  it("asks one yes-question and one no-question per frame, about different objects", () => {
    for (const o of OBJECTS) {
      const [yes, no] = questionsFor(o);
      expect(yes).toEqual({ question: `Is the person holding up a ${o}?`, expected: true });
      expect(no?.expected).toBe(false);
      expect(no?.question).not.toContain(o);
    }
  });
});

describe("summarize", () => {
  const c = (o: Partial<BenchCheck>): BenchCheck => ({ engine: "device", object: "cup", question: "q", expected: true, done: true, latencyMs: 100, ...o });
  it("counts correct answers, false 'done' and failures per engine", () => {
    const checks = [
      c({}),
      c({ expected: false, done: true, latencyMs: 300 }), // false done
      c({ expected: false, done: false, latencyMs: 200 }),
      c({ done: undefined, latencyMs: 9999 }), // failed: counted as "not done" → wrong here
      c({ engine: "cloud", latencyMs: 2000 }),
    ];
    expect(summarize(checks, "device")).toEqual({ n: 4, correct: 2, falseDone: 1, failed: 1, medianMs: 200 });
    expect(summarize(checks, "cloud")).toEqual({ n: 1, correct: 1, falseDone: 0, failed: 0, medianMs: 2000 });
    expect(summarize([], "cloud")).toEqual({ n: 0, correct: 0, falseDone: 0, failed: 0, medianMs: 0 });
  });
  it("percent handles zero", () => {
    expect(percent(3, 4)).toBe(75);
    expect(percent(0, 0)).toBe(0);
  });
});
