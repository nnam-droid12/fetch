import { describe, expect, it, vi } from "vitest";

vi.mock("../firebase", () => ({ app: {} }));
vi.mock("./situation", () => ({ situation: () => ({ device: "available" }) }));
vi.mock("firebase/performance", () => ({ getPerformance: () => ({}), trace: () => ({ record: () => {} }) }));
const { fallbackOf, traceOf } = await import("./perf");

const log = (p: object) => ({ id: 1, stage: "frame_check", mode: "prefer_on_device", ranOn: "on_device", ranOnFrom: "sdk", latencyMs: 900, ok: true, imageBytes: 36_000, at: 10_000, ...p }) as never;

describe("performance traces", () => {
  it("names a fallback only when the SDK ran somewhere other than the preferred engine", () => {
    expect(fallbackOf(log({}))).toBe("none");
    expect(fallbackOf(log({ ranOn: "in_cloud" }))).toBe("to_cloud");
    expect(fallbackOf(log({ mode: "prefer_in_cloud", ranOn: "on_device" }))).toBe("to_device");
    expect(fallbackOf(log({ mode: "only_in_cloud", ranOn: "in_cloud" }))).toBe("none");
  });

  it("keeps to five attributes and only numbers and categories", () => {
    const t = traceOf(log({ stage: "room_inventory", ok: false, error: "[429] quota" }), "downloadable");
    expect(t.name).toBe("ai_room_inventory");
    expect(Object.keys(t.attributes)).toHaveLength(5);
    expect(t.attributes).toEqual({ mode: "prefer_on_device", ran_on: "on_device", result: "quota", fallback: "none", nano: "downloadable" });
    expect(t.metrics).toEqual({ image_kb: 35 });
    expect(traceOf(log({ ok: false, error: "App Check token: attestation failed" }), "x").attributes.result).toBe("app_check");
    expect(Object.values(t.attributes).every((v) => v.length <= 100)).toBe(true);
  });
});
