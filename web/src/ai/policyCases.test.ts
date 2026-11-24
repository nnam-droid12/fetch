import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { decide, type DeviceModel, type Situation, type Stage } from "./policy";

/**
 * Every (stage × situation) decision, written to shared/policy-cases.json. The Android port
 * (android/.../ai/Policy.kt) is tested against the same file, so both platforms decide identically.
 * After an intended policy change: UPDATE_POLICY_CASES=1 npm test -w web -- policyCases
 */
const STAGES: Stage[] = ["frame_check", "tie_break", "name_object", "feedback", "speak_check", "speak_back", "transcribe", "debrief", "mission_write", "room_inventory", "live_talk"];
const DEVICES: DeviceModel[] = ["available", "downloadable", "downloading", "unavailable", "no-api"];
const file = new URL("../../../shared/policy-cases.json", import.meta.url);

function cases() {
  const out: { stage: Stage; situation: Required<Situation>; mode: string }[] = [];
  for (const stage of STAGES)
    for (const device of DEVICES)
      for (const online of [true, false])
        for (const deviceDistrusted of [true, false])
          for (const cloudQuotaExhausted of [true, false])
            for (const privateCamera of [true, false])
              for (const deviceSlow of [true, false]) {
                const situation = { online, device, deviceDistrusted, cloudQuotaExhausted, privateCamera, deviceSlow };
                out.push({ stage, situation, mode: decide(stage, situation).mode });
              }
  return out;
}

describe("shared policy cases (web ↔ Android)", () => {
  it("shared/policy-cases.json matches the web policy", () => {
    const now = cases();
    if (process.env.UPDATE_POLICY_CASES) fs.writeFileSync(file, JSON.stringify(now, null, 1) + "\n");
    expect(JSON.parse(fs.readFileSync(file, "utf8"))).toEqual(now);
  });
});
