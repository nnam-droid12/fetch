import { describe, expect, it } from "vitest";
import { buildReceipt } from "./receipt";
import type { CallLog } from "./router";

let id = 1;
const log = (o: Partial<CallLog>): CallLog => ({
  id: id++,
  stage: "frame_check",
  mode: "prefer_on_device",
  ranOn: "on_device",
  ranOnFrom: "sdk",
  latencyMs: 300,
  ok: true,
  imageBytes: 30_000,
  at: 1000,
  ...o,
});

describe("buildReceipt", () => {
  it("counts only this mission's calls, by stage and where they ran", () => {
    const logs = [
      log({ at: 10 }), // before the mission: ignored
      log({}),
      log({}),
      log({ ranOn: "in_cloud", mode: "only_in_cloud", reason: "final step: one frame double-checked in the cloud", stage: "tie_break" }),
      log({ ok: false, ranOn: "unknown", ranOnFrom: "none" }),
      log({ stage: "feedback", imageBytes: 0 }),
    ];
    const r = buildReceipt(logs, 1000, 60, 1500);
    expect(r.onDevice).toBe(3);
    expect(r.cloud).toBe(1);
    expect(r.cameraBytesToCloud).toBe(30_000);
    expect(r.cameraFramesOnDevice).toBe(2);
    const fc = r.lines.find((l) => l.stage === "frame_check")!;
    expect(fc).toMatchObject({ onDevice: 2, cloud: 0, failed: 1 });
    expect(r.lines.find((l) => l.stage === "tie_break")?.reasons).toEqual(["final step: one frame double-checked in the cloud"]);
  });

  it("estimates the cloud-only design from the session length and the measured frame size", () => {
    const r = buildReceipt([log({}), log({ imageBytes: 40_000 })], 0, 90, 1500);
    expect(r.cloudOnly.frames).toBe(60);
    expect(r.cloudOnly.bytes).toBe(60 * 35_000);
    expect(r.cloudOnly.usd).toBeGreaterThan(0);
    expect(r.usdThisSession).toBe(0); // nothing went to the cloud
  });

  it("uses the measured default frame size when there were no camera checks", () => {
    const r = buildReceipt([], 0, 15, 1500);
    expect(r.cloudOnly.frames).toBe(10);
    expect(r.cloudOnly.bytes).toBeGreaterThan(0);
    expect(r.lines).toEqual([]);
  });
});
