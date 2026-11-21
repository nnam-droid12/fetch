import { beforeEach, describe, expect, it, vi } from "vitest";

const reply = { text: "", cloudText: "" };
let policyMode = "prefer_on_device";
vi.mock("./models", () => ({ ai: {} }));
vi.mock("./situation", () => ({ choose: () => ({ mode: policyMode, reason: "private camera mode is on and this device has no on-device AI" }) }));
vi.mock("../config", async () => {
  const { DEFAULTS } = await import("../configDefaults");
  return { cfg: (k: keyof typeof DEFAULTS) => DEFAULTS[k] };
});
vi.mock("firebase/ai", async (orig) => ({
  ...(await orig<typeof import("firebase/ai")>()),
  getGenerativeModel: (_ai: unknown, p: { mode: string }) => ({
    generateContent: async () =>
      p.mode === "only_in_cloud"
        ? { response: { text: () => reply.cloudText, inferenceSource: "in_cloud" } }
        : { response: { text: () => reply.text, inferenceSource: "on_device" } },
  }),
}));
const { parseNamed, nameObject, nameObjectPrompt } = await import("./nameObject");

const cup = { object_en: "cup", word: "la taza", command: "Levanta la taza.", command_en: "Lift the cup.", visual_check: "Is the person lifting a cup?", confidence: 0.9 };
const ask = (o: object) => parseNamed(JSON.stringify(o), "es", "A1");

beforeEach(() => {
  policyMode = "prefer_on_device";
});

describe("parseNamed (code verifies what the model saw)", () => {
  it("accepts an everyday object with a target-language word and command", () => {
    expect(ask(cup)).toEqual({ named: { objectEn: "cup", word: "la taza", command: "Levanta la taza.", commandEn: "Lift the cup.", visualCheck: "Is the person lifting a cup?" } });
  });
  it("refuses objects on the safety deny list, however confident the model is", () => {
    expect(ask({ ...cup, object_en: "kitchen knife", word: "el cuchillo", command: "Levanta el cuchillo.", command_en: "Lift the knife.", visual_check: "Is the person lifting a knife?" })).toHaveProperty("refused");
    expect(ask({ ...cup, object_en: "medicine box" })).toHaveProperty("refused");
  });
  it("refuses forbidden actions", () => {
    expect(ask({ ...cup, command_en: "Climb on the chair with the cup." })).toHaveProperty("refused");
  });
  it("is unsure on low confidence, English words, a long command, or a check that doesn't name the object", () => {
    expect(ask({ ...cup, confidence: 0.3 })).toHaveProperty("unsure");
    expect(ask({ ...cup, word: "the cup" })).toHaveProperty("unsure");
    expect(ask({ ...cup, command: "Lift the cup now please." })).toHaveProperty("unsure");
    expect(ask({ ...cup, command: "Levanta la taza y ponla encima de la mesa grande que está al lado de la puerta." })).toHaveProperty("unsure");
    expect(ask({ ...cup, visual_check: "Is the person happy?" })).toHaveProperty("unsure");
    expect(parseNamed("a cup", "es", "A1")).toHaveProperty("unsure");
  });
});

describe("nameObject", () => {
  it("names the object through the router as a camera stage", async () => {
    reply.text = JSON.stringify(cup);
    const r = await nameObject({ base64: "x", bytes: 1000 }, "es", "A1");
    expect(r.result).toHaveProperty("named");
    expect(r.log).toMatchObject({ stage: "name_object", imageBytes: 1000 });
  });
  it("makes no call when the policy says skip (e.g. private mode without on-device AI)", async () => {
    policyMode = "skip";
    const r = await nameObject({ base64: "x", bytes: 1000 }, "es", "A1");
    expect(r.log).toBeUndefined();
    expect(r.result).toEqual({ unsure: "Can't look right now: private camera mode is on and this device has no on-device AI." });
  });
  it("asks the cloud once when the on-device answer is unusable", async () => {
    reply.text = "a cup, I think";
    reply.cloudText = JSON.stringify(cup);
    const r = await nameObject({ base64: "x", bytes: 1000 }, "es", "A1");
    expect(r.result).toHaveProperty("named");
    expect(r.log).toMatchObject({ mode: "only_in_cloud", reason: "the on-device answer was unusable: asked the cloud once" });
  });
  it("never retries in the cloud in private camera mode (ONLY_ON_DEVICE)", async () => {
    policyMode = "only_on_device";
    reply.text = "a cup, I think";
    reply.cloudText = JSON.stringify(cup);
    const r = await nameObject({ base64: "x", bytes: 1000 }, "es", "A1");
    expect(r.result).toHaveProperty("unsure");
    expect(r.log?.mode).toBe("only_on_device");
  });
  it("asks in the learner's language and level", () => {
    expect(nameObjectPrompt("fr", "A2")).toContain("French learner (CEFR A2)");
  });
});
