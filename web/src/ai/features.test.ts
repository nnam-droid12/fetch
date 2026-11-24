import { describe, expect, it } from "vitest";
import { InferenceMode } from "firebase/ai";
import { FEATURES, MODE_SHORT } from "./features";

describe("feature → inference mode map", () => {
  it("lists every hybrid-policy stage", () => {
    const stages = ["frame_check", "tie_break", "name_object", "feedback", "speak_check", "speak_back", "transcribe", "debrief", "mission_write", "room_inventory", "live_talk"];
    for (const s of stages) expect(FEATURES.some((f) => f.stage === s)).toBe(true);
  });
  it("uses all four Firebase AI Logic inference modes, each with a reason and a label", () => {
    for (const m of Object.values(InferenceMode)) expect(FEATURES.some((f) => f.mode === m)).toBe(true);
    for (const f of FEATURES) {
      expect(f.why.length).toBeGreaterThan(10);
      expect(MODE_SHORT[f.mode]).toBeTruthy();
    }
  });
});
