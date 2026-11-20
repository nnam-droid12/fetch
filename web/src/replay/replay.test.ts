import { describe, expect, it } from "vitest";
import { dueEvents, validateBundle, type ReplayEvent } from "./replay";

const ev = (t: number, step: number): ReplayEvent => ({ t, step, stage: "frame_check", ranOn: "in_cloud", latencyMs: 900, check: { done: true, confidence: 0.9, seen: "", problem: "" } });

describe("dueEvents", () => {
  const events = [ev(1000, 0), ev(2500, 0), ev(4000, 1), ev(5000, 1)];

  it("delivers the current step's decisions once the video reaches them", () => {
    expect(dueEvents(events, 0, 900, new Set())).toEqual([]);
    expect(dueEvents(events, 0, 2600, new Set())).toEqual([0, 1]);
    expect(dueEvents(events, 0, 2600, new Set([0]))).toEqual([1]);
  });

  it("holds later steps until the game gets there, then catches up", () => {
    expect(dueEvents(events, 0, 6000, new Set([0, 1]))).toEqual([]);
    expect(dueEvents(events, 1, 6000, new Set([0, 1]))).toEqual([2, 3]);
  });
});

describe("validateBundle", () => {
  it("accepts a bundle and sorts its events by time", () => {
    const b = validateBundle({ version: 1, missionId: "demo-heist-es", recordedAt: "x", device: "d", video: "session.webm", events: [ev(5, 0), ev(1, 0)] });
    expect(b.events.map((e) => e.t)).toEqual([1, 5]);
  });

  it("rejects anything else", () => {
    expect(() => validateBundle({ version: 2 })).toThrow("Not a Fetch replay bundle");
    expect(() => validateBundle(null)).toThrow();
  });
});
