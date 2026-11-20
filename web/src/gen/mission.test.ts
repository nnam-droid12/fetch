import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import demo from "../../../shared/missions/demo-heist-es.json";

const replies: string[] = [];
const sent: Record<string, unknown>[] = [];
/** Replies from Gemini Nano (the on-device writer). */
const deviceReplies: string[] = [];
const devicePrompts: string[] = [];
vi.mock("../ai/models", () => ({ ai: {} }));
vi.mock("../config", async () => {
  const { DEFAULTS } = await import("../configDefaults");
  return { cfg: (k: keyof typeof DEFAULTS) => DEFAULTS[k] };
});
vi.mock("firebase/ai", async (orig) => ({
  ...(await orig<typeof import("firebase/ai")>()),
  getGenerativeModel: () => ({
    generateContent: async (prompt: string) => {
      devicePrompts.push(prompt);
      const text = deviceReplies.shift();
      if (text === undefined) throw new Error("on-device model failed");
      return { response: { text: () => text, inferenceSource: "on_device" } };
    },
  }),
  getTemplateGenerativeModel: () => ({
    generateContent: async (req: { templateVariables: Record<string, unknown> }) => {
      sent.push(req.templateVariables);
      const text = replies.shift();
      if (text === undefined) throw new Error("[429 ] quota exceeded");
      if (text === "OVERLOADED") throw new Error("[500 ] This model is currently experiencing high demand.");
      return { response: { text: () => text } };
    },
  }),
}));

const { generateMission, fallbackMission, THEMES, isTransient, setRetryDelay } = await import("./mission");
setRetryDelay(1);
const { validateMission } = await import("../mission/validate");
const { resetQuotaBackoff } = await import("../ai/policy");
const { setDeviceModel } = await import("../ai/situation");

beforeEach(() => {
  resetQuotaBackoff();
  setDeviceModel("no-api");
  deviceReplies.splice(0);
  devicePrompts.splice(0);
});
afterEach(() => vi.unstubAllGlobals());
const { lexicon } = await import("../mission/level");

const heist = THEMES.find((t) => t.id === "heist")!;
const inventory = ["cup", "book", "table", "keys", "shoe", "hand"].map((id) => ({
  id,
  name_en: id,
  name_target: { cup: "taza", book: "libro", table: "mesa", keys: "llaves", shoe: "zapato", hand: "mano" }[id]!,
}));
const good = JSON.stringify({ title: demo.title, steps: demo.steps, praise: demo.praise, finale: demo.finale });
const bad = JSON.stringify({ ...JSON.parse(good), steps: [{ ...demo.steps[0], objects: ["laptop"] }, ...demo.steps.slice(1)] });

describe("generateMission", () => {
  it("returns the first draft that passes validation", async () => {
    replies.splice(0, replies.length, good);
    const { mission, report } = await generateMission({ inventory, theme: heist, language: "es", level: "A1" });
    expect(report.usedFallback).toBe(false);
    expect(report.attempts).toHaveLength(1);
    expect(mission.steps.map((s) => s.id)).toEqual(["s1", "s2", "s3", "s4", "s5"]);
    expect(mission.cast).toEqual(heist.cast);
  });

  it("sends the validator's errors back and accepts the corrected retry", async () => {
    replies.splice(0, replies.length, bad, good);
    sent.length = 0;
    const { report } = await generateMission({ inventory, theme: heist, language: "es", level: "A1" });
    expect(report.attempts).toHaveLength(2);
    expect(sent[1]?.feedback).toEqual(['Step 1: object id "laptop" is not in the approved inventory.']);
    expect(report.usedFallback).toBe(false);
  });

  it("falls back to a safe gesture mission after three rejected drafts", async () => {
    replies.splice(0, replies.length, bad, "not json", bad);
    const { mission, report } = await generateMission({ inventory, theme: heist, language: "es", level: "A1" });
    expect(report.attempts).toHaveLength(3);
    expect(report.usedFallback).toBe(true);
    expect(mission.steps.every((s) => s.verb === "gesture" && s.objects.length === 0)).toBe(true);
  });

  it("falls back immediately when the cloud call fails", async () => {
    replies.splice(0, replies.length);
    const { report } = await generateMission({ inventory, theme: heist, language: "es", level: "A1" });
    expect(report.attempts).toHaveLength(1);
    expect(report.usedFallback).toBe(true);
    expect(report.reason).toBe("[429 ] quota exceeded");
  });

  it("retries a temporary overload, then succeeds", async () => {
    replies.splice(0, replies.length, "OVERLOADED", good);
    const { report } = await generateMission({ inventory, theme: heist, language: "es", level: "A1" });
    expect(report.attempts).toHaveLength(2);
    expect(report.usedFallback).toBe(false);
  });

  it("classifies transient errors", () => {
    expect(isTransient("[500 ] This model is currently experiencing high demand.")).toBe(true);
    expect(isTransient("Deadline expired before operation could complete.")).toBe(true);
    expect(isTransient("[429 ] You exceeded your current quota")).toBe(false);
    expect(isTransient("[403 ] App Check token is invalid")).toBe(false);
  });
});

describe("fallback missions", () => {
  it.each(["es", "fr", "de"] as const)("the %s fallback passes the validator for every theme", (lang) => {
    for (const theme of THEMES) {
      const m = fallbackMission(theme, lang, "A1", "x");
      const r = validateMission(m, { language: lang, inventory: [], castIds: theme.cast.map((c) => c.id), level: "A1", lexicon: lexicon(lang) });
      expect(r.errors).toEqual([]);
    }
  });
});

describe("generateMission — hybrid writers", () => {
  it("writes on the device with the same prompt when offline", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    setDeviceModel("available");
    replies.splice(0, replies.length, good); // the cloud must not be used
    deviceReplies.push(good);
    const { mission, report } = await generateMission({ inventory, theme: heist, language: "es", level: "A1" });
    expect(report.writtenBy).toBe("on-device");
    expect(report.attempts.map((a) => a.writer)).toEqual(["on-device"]);
    expect(mission.steps.length).toBe(demo.steps.length);
    expect(replies).toHaveLength(1); // untouched
    // Same rules as the cloud template, rendered from the same prompt file.
    expect(devicePrompts[0]).toContain("Use ONLY objects from the inventory");
    expect(devicePrompts[0]).toContain("- keys: keys / llaves (movable)");
  });

  it("switches to the device in the same generation when the cloud quota runs out", async () => {
    setDeviceModel("available");
    replies.splice(0); // the template call fails with 429
    deviceReplies.push(bad, good);
    const { report } = await generateMission({ inventory, theme: heist, language: "es", level: "A1" });
    expect(report.attempts.map((a) => a.writer)).toEqual(["cloud template", "on-device", "on-device"]);
    expect(report.writtenBy).toBe("on-device");
    // The validator's errors went back to the device too.
    expect(devicePrompts[1]).toContain("Your previous attempt was rejected");
  });

  it("plays the safe drill, without calling any model, when offline with no on-device model", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    replies.splice(0, replies.length, good);
    const { mission, report } = await generateMission({ inventory, theme: heist, language: "es", level: "A1" });
    expect(report.attempts).toHaveLength(0);
    expect(report.usedFallback).toBe(true);
    expect(report.reason).toMatch(/offline/);
    expect(mission.steps.every((s) => s.verb === "gesture")).toBe(true);
    expect(replies).toHaveLength(1);
  });

  it("falls back to the safe drill if the device's drafts keep failing validation", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    setDeviceModel("available");
    deviceReplies.push(bad, bad, "not json");
    const { report } = await generateMission({ inventory, theme: heist, language: "es", level: "A1" });
    expect(report.attempts).toHaveLength(3);
    expect(report.usedFallback).toBe(true);
    expect(report.writtenBy).toBeUndefined();
  });
});
