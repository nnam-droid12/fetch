import { describe, expect, it } from "vitest";
import { frameDiff, shouldCheck, toGray } from "./cadence";

describe("frameDiff / toGray", () => {
  it("is 0 for identical frames and large for different ones", () => {
    const a = new Uint8Array([10, 20, 30]);
    expect(frameDiff(a, a)).toBe(0);
    expect(frameDiff(a, new Uint8Array([110, 120, 130]))).toBe(100);
  });

  it("treats mismatched sizes as fully changed", () => {
    expect(frameDiff(new Uint8Array(2), new Uint8Array(3))).toBe(255);
  });

  it("converts RGBA to gray", () => {
    expect(Array.from(toGray(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255])))).toEqual([255, 0]);
  });
});

describe("shouldCheck", () => {
  const base = { inFlight: false, lastStart: 0, lastDiff: 50, cloud: false };

  it("never runs two checks at once", () => {
    expect(shouldCheck(10_000, { ...base, inFlight: true })).toEqual({ run: false, reason: "in-flight" });
  });

  it("waits longer between checks in the cloud", () => {
    expect(shouldCheck(2000, base).run).toBe(true);
    expect(shouldCheck(2000, { ...base, cloud: true })).toEqual({ run: false, reason: "too-soon" });
    expect(shouldCheck(3000, { ...base, cloud: true }).run).toBe(true);
  });

  it("skips the model when nothing moved, but not forever", () => {
    expect(shouldCheck(2000, { ...base, lastDiff: 1 })).toEqual({ run: false, reason: "still" });
    expect(shouldCheck(6000, { ...base, lastDiff: 1 }).run).toBe(true);
  });
});
