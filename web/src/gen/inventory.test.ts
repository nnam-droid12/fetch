import { describe, expect, it, vi } from "vitest";

vi.mock("../ai/models", () => ({ ai: {} }));
vi.mock("../config", async () => {
  const { DEFAULTS } = await import("../configDefaults");
  return { cfg: (k: keyof typeof DEFAULTS) => DEFAULTS[k] };
});
// Fake models: each call records (mode, image count) and answers from `reply`.
const calls: { mode: string; images: number }[] = [];
let reply: (mode: string, images: number) => unknown = () => ({ objects: [] });
vi.mock("firebase/ai", async (orig) => ({
  ...(await orig<typeof import("firebase/ai")>()),
  getGenerativeModel: (_ai: unknown, opts: { mode: string }) => ({
    generateContent: async (parts: unknown[]) => {
      const images = parts.filter((p) => typeof p === "object").length;
      calls.push({ mode: opts.mode, images });
      const r = reply(opts.mode, images);
      if (r instanceof Error) throw r;
      return { response: { text: () => JSON.stringify(r), inferenceSource: opts.mode === "only_on_device" ? "on_device" : "in_cloud" } };
    },
  }),
}));
let decision = { mode: "prefer_in_cloud", reason: "test" };
vi.mock("../ai/situation", () => ({ choose: () => decision }));

const { cleanInventory, mergeLists, scanRoom, ScanUnavailableError } = await import("./inventory");
const photo = { base64: "AAAA", bytes: 3 };
const obj = (id: string) => ({ id, name_en: id, name_target: id, confidence: 0.9, movable: true });

describe("cleanInventory", () => {
  it("keeps safe, confident, unique objects with slug ids", () => {
    const items = cleanInventory({
      objects: [
        { id: "Blue Cup", name_en: "blue cup", name_target: "taza azul", confidence: 0.9 },
        { id: "blue-cup", name_en: "blue cup", name_target: "taza", confidence: 0.8 },
        { id: "kettle", name_en: "electric kettle", name_target: "hervidor", confidence: 0.95 },
        { id: "ghost", name_en: "vase", name_target: "jarrón", confidence: 0.2 },
        { id: "", name_en: "Shoe", name_target: "zapato", confidence: 0.7 },
        { name_en: 42 },
      ],
    });
    expect(items.map((i) => i.id)).toEqual(["blue-cup", "shoe"]);
    expect(items.every((i) => i.movable === false)).toBe(true); // mobility not stated → treated as furniture
  });

  it("caps the list and rejects a malformed reply", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ id: `o${i}`, name_en: `object ${i}`, name_target: `objeto ${i}`, confidence: 1 }));
    expect(cleanInventory({ objects: many })).toHaveLength(20);
    expect(() => cleanInventory({ items: [] })).toThrow("Inventory reply had no objects list");
  });
});

describe("scanRoom (hybrid: cloud first, Gemini Nano offline)", () => {
  it("online: one PREFER_IN_CLOUD call with every photo", async () => {
    calls.length = 0;
    decision = { mode: "prefer_in_cloud", reason: "online" };
    reply = () => ({ objects: [obj("cup"), obj("book"), obj("keys")] });
    const r = await scanRoom([photo, photo, photo], "de");
    expect(calls).toEqual([{ mode: "prefer_in_cloud", images: 3 }]);
    expect(r.where).toBe("cloud");
    expect(r.items.map((i) => i.id)).toEqual(["cup", "book", "keys"]);
  });

  it("offline: Gemini Nano reads each photo (at most 3) and code merges the lists", async () => {
    calls.length = 0;
    decision = { mode: "only_on_device", reason: "offline" };
    let n = 0;
    reply = () => ({ objects: [obj("cup"), obj(`thing-${n++}`)] });
    const r = await scanRoom([photo, photo, photo, photo], "es");
    expect(calls).toEqual(Array(3).fill({ mode: "only_on_device", images: 1 }));
    expect(r.where).toBe("device");
    expect(r.items.map((i) => i.id)).toEqual(["cup", "thing-0", "thing-1", "thing-2"]);
  });

  it("the cloud call fails and the policy now says device: falls through to the device", async () => {
    calls.length = 0;
    let first = true;
    decision = { mode: "prefer_in_cloud", reason: "online" };
    reply = (mode) => {
      if (mode === "prefer_in_cloud") {
        decision = { mode: "only_on_device", reason: "network dropped" };
        return new Error("Failed to fetch");
      }
      return { objects: [obj(first ? "pen" : "cup")] };
    };
    const r = await scanRoom([photo, photo], "fr");
    first = false;
    expect(calls.map((c) => c.mode)).toEqual(["prefer_in_cloud", "only_on_device", "only_on_device"]);
    expect(r.where).toBe("device");
  });

  it("skips one unreadable device answer but fails when none is usable", async () => {
    decision = { mode: "only_on_device", reason: "offline" };
    let i = 0;
    reply = () => (i++ === 0 ? new Error("BUSY") : { objects: [obj("shoe")] });
    expect((await scanRoom([photo, photo], "es")).items.map((x) => x.id)).toEqual(["shoe"]);
    reply = () => new Error("model crashed");
    await expect(scanRoom([photo], "es")).rejects.toThrow("model crashed");
  });

  it("no model anywhere: a ScanUnavailableError with the policy's reason", async () => {
    decision = { mode: "skip", reason: "offline and no on-device model: use your last room, or try again online" };
    await expect(scanRoom([photo], "es")).rejects.toBeInstanceOf(ScanUnavailableError);
    await expect(scanRoom([photo], "es")).rejects.toThrow("use your last room");
  });

  it("mergeLists tolerates malformed per-photo answers", () => {
    expect(mergeLists([{ objects: [1] }, null, { nope: true }, { objects: [2, 3] }])).toEqual({ objects: [1, 2, 3] });
  });
});
