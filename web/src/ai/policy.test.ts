import { describe, expect, it } from "vitest";
import { InferenceMode } from "firebase/ai";
import { cloudQuotaExhausted, decide, isQuotaError, nanoMedianMs, noteOnDeviceLatency, noteQuotaExhausted, type DeviceModel, type Situation, type Stage } from "./policy";

const base: Situation = { online: true, device: "available", deviceDistrusted: false, cloudQuotaExhausted: false };
const s = (p: Partial<Situation>): Situation => ({ ...base, ...p });

describe("hybrid policy — frame check", () => {
  it("prefers the device when Gemini Nano is ready", () => {
    expect(decide("frame_check", base).mode).toBe(InferenceMode.PREFER_ON_DEVICE);
  });
  it("uses the cloud while Nano downloads, when unavailable, or after unusable answers", () => {
    for (const p of [{ device: "downloading" as DeviceModel }, { device: "unavailable" as DeviceModel }, { deviceDistrusted: true }]) {
      expect(decide("frame_check", s(p)).mode).toBe(InferenceMode.ONLY_IN_CLOUD);
    }
  });
  it("still checks on the device offline", () => {
    expect(decide("frame_check", s({ online: false })).mode).toBe(InferenceMode.PREFER_ON_DEVICE);
  });
  it("skips (no wasted call) when neither side can answer", () => {
    expect(decide("frame_check", s({ online: false, device: "unavailable" })).mode).toBe("skip");
    expect(decide("frame_check", s({ cloudQuotaExhausted: true, device: "no-api" })).mode).toBe("skip");
  });
});

describe("hybrid policy — other stages", () => {
  it("tie-break needs the cloud, otherwise trusts the vote", () => {
    expect(decide("tie_break", base).mode).toBe(InferenceMode.ONLY_IN_CLOUD);
    expect(decide("tie_break", s({ online: false })).mode).toBe("skip");
  });
  it("feedback only runs where it's free (on the device)", () => {
    expect(decide("feedback", base).mode).toBe(InferenceMode.ONLY_ON_DEVICE);
    expect(decide("feedback", s({ device: "unavailable" })).mode).toBe("skip");
  });
  it("mission writing: cloud template online, Nano offline, safe mission otherwise", () => {
    expect(decide("mission_write", base).mode).toBe("template");
    expect(decide("mission_write", s({ online: false })).mode).toBe(InferenceMode.ONLY_ON_DEVICE);
    expect(decide("mission_write", s({ cloudQuotaExhausted: true })).mode).toBe(InferenceMode.ONLY_ON_DEVICE);
    expect(decide("mission_write", s({ online: false, device: "no-api" })).mode).toBe("skip");
  });
  it("debrief prefers the cloud for quality, Nano offline, nothing otherwise", () => {
    expect(decide("debrief", base).mode).toBe(InferenceMode.PREFER_IN_CLOUD);
    expect(decide("debrief", s({ online: false })).mode).toBe(InferenceMode.ONLY_ON_DEVICE);
    expect(decide("debrief", s({ online: false, device: "no-api" })).mode).toBe("skip");
  });
  it("a device measured too slow hands interactive stages to the cloud, keeps background hints on the device", () => {
    const slow = s({ deviceSlow: true });
    for (const st of ["frame_check", "name_object", "speak_check", "speak_back"] as Stage[]) expect(decide(st, slow).mode).toBe(InferenceMode.ONLY_IN_CLOUD);
    expect(decide("feedback", slow).mode).toBe(InferenceMode.ONLY_ON_DEVICE);
    expect(decide("frame_check", s({ deviceSlow: true, online: false })).mode).toBe(InferenceMode.PREFER_ON_DEVICE); // slow beats nothing
    expect(decide("frame_check", s({ deviceSlow: true, privateCamera: true })).mode).toBe(InferenceMode.ONLY_ON_DEVICE); // privacy wins
  });
  it("private camera mode: on-device only, no cloud double-check", () => {
    expect(decide("frame_check", s({ privateCamera: true })).mode).toBe(InferenceMode.ONLY_ON_DEVICE);
    expect(decide("frame_check", s({ privateCamera: true, device: "unavailable" })).mode).toBe("skip");
    expect(decide("tie_break", s({ privateCamera: true })).mode).toBe("skip");
    expect(decide("speak_check", s({ privateCamera: true })).mode).toBe(InferenceMode.PREFER_ON_DEVICE); // not a camera stage
  });
  it("speaking check: device, then cloud, then the word match alone", () => {
    expect(decide("speak_check", base).mode).toBe(InferenceMode.PREFER_ON_DEVICE);
    expect(decide("speak_check", s({ device: "unavailable" })).mode).toBe(InferenceMode.ONLY_IN_CLOUD);
    expect(decide("speak_check", s({ device: "unavailable", online: false })).mode).toBe("skip");
  });
});

describe("hybrid policy — room photos", () => {
  it("online: cloud first with Gemini Nano as the fallback; offline: Gemini Nano; neither: skip", () => {
    expect(decide("room_inventory", s({})).mode).toBe(InferenceMode.PREFER_IN_CLOUD);
    expect(decide("room_inventory", s({ online: false })).mode).toBe(InferenceMode.ONLY_ON_DEVICE);
    expect(decide("room_inventory", s({ cloudQuotaExhausted: true })).mode).toBe(InferenceMode.ONLY_ON_DEVICE);
    expect(decide("room_inventory", s({ online: false, device: "downloadable" })).mode).toBe("skip");
  });
  it("private camera mode keeps room photos on the device, even against an override", () => {
    expect(decide("room_inventory", s({ privateCamera: true }), "only_in_cloud").mode).toBe(InferenceMode.ONLY_ON_DEVICE);
    expect(decide("room_inventory", s({ privateCamera: true, device: "unavailable" })).mode).toBe("skip");
  });
});

describe("hybrid policy — properties over every situation", () => {
  const stages: Stage[] = ["frame_check", "tie_break", "name_object", "feedback", "speak_check", "speak_back", "transcribe", "debrief", "mission_write"];
  const devices: DeviceModel[] = ["available", "downloadable", "downloading", "unavailable", "no-api"];
  const all: Situation[] = devices.flatMap((device) =>
    [true, false].flatMap((online) =>
      [true, false].flatMap((deviceDistrusted) =>
        [true, false].flatMap((cloudQuotaExhausted) => [true, false].map((privateCamera) => ({ online, device, deviceDistrusted, cloudQuotaExhausted, privateCamera }))),
      ),
    ),
  );

  it("private camera mode never sends a frame to the cloud, whatever the situation or override", () => {
    for (const st of ["frame_check", "tie_break", "name_object"] as Stage[])
      for (const x of all.filter((a) => a.privateCamera))
        for (const o of [undefined, "only_in_cloud", "prefer_in_cloud", "prefer_on_device"]) {
          expect([InferenceMode.ONLY_ON_DEVICE, "skip"]).toContain(decide(st, x, o).mode);
        }
  });

  it("never asks the cloud when offline or out of quota", () => {
    for (const st of stages) for (const x of all.filter((a) => !a.online || a.cloudQuotaExhausted)) {
      const m = decide(st, x).mode;
      expect([InferenceMode.ONLY_IN_CLOUD, InferenceMode.PREFER_IN_CLOUD, "template"]).not.toContain(m);
    }
  });
  it("never relies on the device unless Nano is ready and trusted", () => {
    for (const st of stages) for (const x of all.filter((a) => a.device !== "available" || a.deviceDistrusted)) {
      const m = decide(st, x).mode;
      expect([InferenceMode.ONLY_ON_DEVICE, InferenceMode.PREFER_ON_DEVICE]).not.toContain(m);
    }
  });
  it("always gives a reason", () => {
    for (const st of stages) for (const x of all) expect(decide(st, x).reason.length).toBeGreaterThan(5);
  });
  it("honours a Remote Config override, ignores junk", () => {
    expect(decide("frame_check", base, "only_in_cloud")).toMatchObject({ mode: InferenceMode.ONLY_IN_CLOUD });
    expect(decide("frame_check", base, "auto").mode).toBe(InferenceMode.PREFER_ON_DEVICE);
    expect(decide("frame_check", base, "bogus").mode).toBe(InferenceMode.PREFER_ON_DEVICE);
  });
});

describe("measured on-device speed", () => {
  it("keeps the median of the last five on-device calls", () => {
    for (const ms of [46755, 64761, 900, 50000, 52000, 48000]) noteOnDeviceLatency(ms);
    expect(nanoMedianMs()).toBe(50000);
  });
});

describe("quota backoff", () => {
  it("recognises quota errors and backs off for 10 minutes", () => {
    expect(isQuotaError("[429 ] You exceeded your current quota")).toBe(true);
    expect(isQuotaError("RESOURCE_EXHAUSTED")).toBe(true);
    expect(isQuotaError("[500 ] high demand")).toBe(false);
    noteQuotaExhausted(1000);
    expect(cloudQuotaExhausted(1000 + 5 * 60_000)).toBe(true);
    expect(cloudQuotaExhausted(1000 + 11 * 60_000)).toBe(false);
  });
});

describe("hybrid policy — cloud unreachable", () => {
  it("an unreachable cloud counts as offline: Gemini Nano takes the camera checks even on a device measured as slow", async () => {
    const { decide } = await import("./policy");
    const s = { online: false, device: "available", deviceDistrusted: false, cloudQuotaExhausted: false, deviceSlow: true } as const;
    expect(decide("frame_check", s).mode).toBe("prefer_on_device");
    expect(decide("frame_check", { ...s, online: true }).mode).toBe("only_in_cloud");
  });
});
