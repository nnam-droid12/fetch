import { describe, expect, it } from "vitest";
import { engineOf, handoffMessage, lastCallLine } from "./handoff";

const d = (mode: string, reason = "because") => ({ mode, reason }) as never;
const log = (p: object) => ({ id: 1, stage: "frame_check", mode: "prefer_on_device", ranOn: "on_device", ranOnFrom: "sdk", latencyMs: 1400, ok: true, imageBytes: 36_000, at: 0, ...p }) as never;

describe("engine bar and handoff banner", () => {
  it("maps every policy mode to an engine", () => {
    expect(engineOf("prefer_on_device")).toBe("device");
    expect(engineOf("only_on_device")).toBe("device");
    expect(engineOf("only_in_cloud")).toBe("cloud");
    expect(engineOf("prefer_in_cloud")).toBe("cloud");
    expect(engineOf("template")).toBe("cloud");
    expect(engineOf("skip")).toBe("none");
  });

  it("announces a handoff only when the engine changes, with the policy's reason", () => {
    expect(handoffMessage(d("only_in_cloud"), d("prefer_on_device", "offline: Gemini Nano takes over"))).toBe("Switched to on-device: offline: Gemini Nano takes over");
    expect(handoffMessage(d("prefer_on_device"), d("only_in_cloud", "Gemini Nano measured too slow"))).toBe("Switched to the cloud: Gemini Nano measured too slow");
    expect(handoffMessage(d("prefer_on_device"), d("skip", "no model"))).toBe("Checks paused: no model");
    expect(handoffMessage(d("prefer_on_device"), d("only_on_device"))).toBeUndefined();
    expect(handoffMessage(undefined, d("only_in_cloud"))).toBeUndefined();
  });

  it("describes the last call from the SDK's report, including fallbacks and bytes sent", () => {
    expect(lastCallLine(log({}))).toBe("PREFER_ON_DEVICE → ran on device · 1.4 s · 0 KB sent");
    expect(lastCallLine(log({ ranOn: "in_cloud" }))).toBe("PREFER_ON_DEVICE → ran in the cloud (fallback) · 1.4 s · 35 KB sent");
    expect(lastCallLine(log({ mode: "template", ranOn: "in_cloud" }))).toBe("SERVER PROMPT TEMPLATE → ran in the cloud · 1.4 s · 35 KB sent");
    expect(lastCallLine(log({ ok: false, latencyMs: 900 }))).toBe("PREFER_ON_DEVICE → failed · 900 ms");
    expect(lastCallLine(undefined)).toBeUndefined();
  });
});
