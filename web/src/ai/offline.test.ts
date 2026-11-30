import { afterEach, describe, expect, it } from "vitest";
import { cloudUnreachable, isNetworkError, noteCloudReachable } from "./policy";
import { Router } from "./router";

afterEach(() => noteCloudReachable());

describe("cloud unreachable while the browser still says online", () => {
  it("recognises network failures, not other errors", () => {
    expect(isNetworkError("AI: Error fetching from https://firebasevertexai.googleapis.com/...: Failed to fetch (AI/fetch-error)")).toBe(true);
    expect(isNetworkError("TypeError: NetworkError when attempting to fetch resource.")).toBe(true);
    expect(isNetworkError("net::ERR_INTERNET_DISCONNECTED")).toBe(true);
    expect(isNetworkError("[429] RESOURCE_EXHAUSTED")).toBe(false);
    expect(isNetworkError("Invalid JSON in model output")).toBe(false);
  });

  it("a cloud call that fails on the network marks the cloud unreachable; an on-device failure doesn't", async () => {
    const r = new Router(() => 0);
    await r.call("frame_check", "only_on_device", 0, () => Promise.reject(new Error("Failed to fetch")));
    expect(cloudUnreachable()).toBe(false);
    await r.call("frame_check", "only_in_cloud", 0, () => Promise.reject(new Error("AI: Failed to fetch (AI/fetch-error)")));
    expect(cloudUnreachable()).toBe(true);
    noteCloudReachable();
    expect(cloudUnreachable()).toBe(false);
  });
});
