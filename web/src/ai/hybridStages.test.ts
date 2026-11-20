/**
 * The model paths of the text stages (on-device coach, co-op speaking check): what the code does with
 * whatever the model replies, and which inference mode the hybrid policy hands the SDK.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const reply = { text: "", throws: false };
const created: { mode: string }[] = [];
let policyMode = "only_on_device";

vi.mock("./models", () => ({ ai: {} }));
vi.mock("./situation", () => ({ choose: () => ({ mode: policyMode, reason: "test" }) }));
vi.mock("../config", async () => {
  const { DEFAULTS } = await import("../configDefaults");
  return { cfg: (k: keyof typeof DEFAULTS) => DEFAULTS[k] };
});
vi.mock("firebase/ai", async (orig) => ({
  ...(await orig<typeof import("firebase/ai")>()),
  getGenerativeModel: (_ai: unknown, params: { mode: string }) => {
    created.push(params);
    return {
      generateContent: async () => {
        if (reply.throws) throw new Error("on-device model not available");
        return { response: { text: () => reply.text, inferenceSource: params.mode === "only_in_cloud" ? "in_cloud" : "on_device" } };
      },
    };
  },
}));

const { coach } = await import("./coach");
const { checkSpoken } = await import("../coop/speakCheck");

beforeEach(() => {
  reply.text = "";
  reply.throws = false;
  policyMode = "only_on_device";
});

const ctx = { line: "Pon las llaves dentro del zapato.", problem: "that is a sock", seen: "a sock", language: "es" as const, level: "A1" as const, exempt: ["llaves", "zapato", "calcetín"] };

describe("on-device coach", () => {
  it("returns a verified target-language hint, on the device only", async () => {
    reply.text = JSON.stringify({ hint: "¡Casi! Eso es un calcetín, no un zapato." });
    const r = await coach(ctx);
    expect(r.hint).toBe("¡Casi! Eso es un calcetín, no un zapato.");
    expect(r.log?.stage).toBe("feedback");
    expect(created.every((p) => p.mode === "only_on_device")).toBe(true);
  });

  it("drops invalid JSON, English hints and model failures — the player just sees no hint", async () => {
    reply.text = "Almost there!";
    expect((await coach(ctx)).skipped).toBe("invalid JSON");
    reply.text = JSON.stringify({ hint: "Almost! That is a sock, not a shoe." });
    expect((await coach(ctx)).skipped).toMatch(/hint rejected/);
    reply.throws = true;
    expect((await coach(ctx)).hint).toBeUndefined();
  });

  it("never runs in the cloud, even if the policy picked a cloud mode", async () => {
    policyMode = "only_in_cloud";
    reply.text = JSON.stringify({ hint: "¡Casi!" });
    expect(await coach(ctx)).toEqual({ skipped: "test" });
  });
});

describe("co-op speaking check", () => {
  const expected = "Pon las llaves dentro del zapato.";
  const partial = "pon las llaves en la caja"; // half the key words → asks the model

  it("passes a paraphrase when the model agrees, using the mode the policy chose", async () => {
    for (const mode of ["prefer_on_device", "only_in_cloud"]) {
      policyMode = mode;
      reply.text = JSON.stringify({ match: true, confidence: 0.9, note: "" });
      const { verdict, log } = await checkSpoken(expected, partial, "es");
      expect(verdict.pass).toBe(true);
      expect(log?.mode).toBe(mode);
    }
  });

  it("decides on the word match alone when the model output is invalid or the policy says skip", async () => {
    reply.text = "yes";
    expect((await checkSpoken(expected, partial, "es")).verdict).toMatchObject({ pass: false, model: undefined });
    policyMode = "skip";
    const r = await checkSpoken(expected, partial, "es");
    expect(r.log).toBeUndefined();
    expect(r.verdict.pass).toBe(false);
  });

  it("clamps an out-of-range confidence and caps the note", async () => {
    reply.text = JSON.stringify({ match: false, confidence: 7, note: "x".repeat(500) });
    const { verdict } = await checkSpoken(expected, partial, "es");
    expect(verdict.model?.confidence).toBe(1);
    expect(verdict.model?.note.length).toBe(120);
  });

  it("needs no model at all for clear cases", async () => {
    reply.throws = true;
    expect((await checkSpoken(expected, "pon llaves dentro zapato", "es")).verdict.pass).toBe(true);
    expect((await checkSpoken(expected, "hola qué tal", "es")).verdict.pass).toBe(false);
  });
});
