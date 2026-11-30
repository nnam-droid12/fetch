import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../config", async () => {
  const { DEFAULTS } = await import("../configDefaults");
  return { cfg: (k: keyof typeof DEFAULTS) => DEFAULTS[k] };
});
vi.mock("../progress/store", () => ({ getProgress: () => ({ settings: {} }) }));
const { situation, probeCloud } = await import("./situation");
const { noteCloudUnreachable, noteCloudReachable } = await import("./policy");

afterEach(() => noteCloudReachable());

describe("live situation", () => {
  it("is offline while the cloud is unreachable, even if the browser says online", () => {
    expect(situation().online).toBe(true);
    noteCloudUnreachable();
    expect(situation().online).toBe(false);
  });

  it("the reconnect probe reports whether the network answers", async () => {
    expect(await probeCloud((() => Promise.resolve(new Response())) as typeof fetch)).toBe(true);
    expect(await probeCloud((() => Promise.reject(new TypeError("Failed to fetch"))) as typeof fetch)).toBe(false);
  });
});
