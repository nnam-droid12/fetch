import { describe, expect, it, vi } from "vitest";

vi.mock("./models", () => ({ frameCheckModel: vi.fn() }));
vi.mock("../config", async () => {
  const { DEFAULTS } = await import("../configDefaults");
  return { cfg: (k: keyof typeof DEFAULTS) => DEFAULTS[k] };
});
const { wantShortAnswer } = await import("./checkFrame");

describe("wantShortAnswer", () => {
  it("asks for the short answer only when the check may run on a device measured as slow", () => {
    expect(wantShortAnswer("prefer_on_device", 31_604, 8_000)).toBe(true);
    expect(wantShortAnswer("only_on_device", 31_604, 8_000)).toBe(true);
    expect(wantShortAnswer("only_in_cloud", 31_604, 8_000)).toBe(false); // the cloud keeps the full answer
    expect(wantShortAnswer("prefer_on_device", 1_200, 8_000)).toBe(false); // fast device: full answer for hints
    expect(wantShortAnswer("prefer_on_device", undefined, 8_000)).toBe(false); // not measured yet
  });
});
