import { describe, expect, it } from "vitest";
import { InferenceMode, InferenceSource } from "firebase/ai";
import { Router } from "./router";

function fakeClock(...times: number[]) {
  return () => times.shift() ?? 0;
}

describe("Router", () => {
  it("logs where a call ran, from the SDK, with latency", async () => {
    const r = new Router(fakeClock(100, 340));
    const { log } = await r.call("frame_check", InferenceMode.PREFER_ON_DEVICE, 30_000, async () => ({
      response: { inferenceSource: InferenceSource.ON_DEVICE },
    }));
    expect(log).toMatchObject({ ranOn: "on_device", ranOnFrom: "sdk", latencyMs: 240, ok: true });
  });

  it("records failures without throwing", async () => {
    const r = new Router(fakeClock(0, 5));
    const { result, log } = await r.call("frame_check", InferenceMode.ONLY_ON_DEVICE, 0, async () => {
      throw new Error("model unavailable");
    });
    expect(result).toBeUndefined();
    expect(log).toMatchObject({ ok: false, ranOn: "unknown", ranOnFrom: "none", error: "model unavailable" });
  });

  it("derives in_cloud for successful cloud-only calls the SDK doesn't label", async () => {
    const r = new Router(fakeClock(0, 80));
    const { log } = await r.call("mission_write", "template", 0, async () => ({ response: {} }));
    expect(log).toMatchObject({ ranOn: "in_cloud", ranOnFrom: "derived", ok: true });
    const failed = await new Router(fakeClock(0, 1)).call("tts", "tts", 0, async () => {
      throw new Error("quota");
    });
    expect(failed.log).toMatchObject({ ranOn: "unknown", ranOnFrom: "none" });
  });

  it("counts image bytes sent to the cloud only for cloud calls", async () => {
    const r = new Router(fakeClock(0, 10, 0, 50));
    await r.call("a", InferenceMode.PREFER_ON_DEVICE, 1000, async () => ({
      response: { inferenceSource: InferenceSource.ON_DEVICE },
    }));
    await r.call("b", InferenceMode.ONLY_IN_CLOUD, 2000, async () => ({
      response: { inferenceSource: InferenceSource.IN_CLOUD },
    }));
    let logs: readonly import("./router").CallLog[] = [];
    r.subscribe((l) => (logs = l));
    expect(Router.summarize(logs)).toEqual({
      onDevice: 1,
      cloud: 1,
      failed: 0,
      avgOnDeviceMs: 10,
      avgCloudMs: 50,
      imageBytesToCloud: 2000,
    });
  });
});
