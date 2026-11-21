import { beforeEach, describe, expect, it, vi } from "vitest";

const reply = { text: "", throws: false };
let policyMode = "prefer_on_device";
vi.mock("./models", () => ({ ai: {} }));
vi.mock("./situation", () => ({ choose: () => ({ mode: policyMode, reason: "test" }) }));
vi.mock("../config", async () => {
  const { DEFAULTS } = await import("../configDefaults");
  return { cfg: (k: keyof typeof DEFAULTS) => DEFAULTS[k] };
});
vi.mock("firebase/ai", async (orig) => ({
  ...(await orig<typeof import("firebase/ai")>()),
  getGenerativeModel: () => ({
    generateContent: async () => {
      if (reply.throws) throw new Error("model unavailable");
      return { response: { text: () => reply.text, inferenceSource: "on_device" } };
    },
  }),
}));
const { asksAfter, wordMatch, judgeSpeakBack, parseSpeakBack, speakBackPrompt } = await import("./speakBack");

const step = { line: "Pon las llaves dentro del zapato.", lineEn: "Put the keys inside the shoe.", language: "es" as const, level: "A1" as const, exempt: ["llaves", "zapato"] };

beforeEach(() => {
  reply.text = "";
  reply.throws = false;
  policyMode = "prefer_on_device";
});

describe("asksAfter", () => {
  it("asks every Nth step and always after the last, never when disabled", () => {
    expect([0, 1, 2, 3, 4].map((i) => asksAfter(i, 5, 3))).toEqual([false, false, true, false, true]);
    expect([0, 1, 2].map((i) => asksAfter(i, 3, 0))).toEqual([false, false, false]);
  });
});

describe("wordMatch", () => {
  it("credits inflected forms of the instruction's words", () => {
    expect(wordMatch(step.line, "he puesto las llaves dentro del zapato")).toBeGreaterThanOrEqual(0.75);
    expect(wordMatch(step.line, "hola buenos días")).toBe(0);
  });
});

describe("parseSpeakBack", () => {
  it("keeps a verified suggestion and drops an English one", () => {
    expect(parseSpeakBack(JSON.stringify({ understood: true, better: "He puesto las llaves en el zapato.", tip: "Use 'he puesto'." }), step)).toEqual({
      understood: true,
      better: "He puesto las llaves en el zapato.",
      tip: "Use 'he puesto'.",
    });
    expect(parseSpeakBack(JSON.stringify({ understood: true, better: "I put the keys in the shoe.", tip: "" }), step)).toEqual({ understood: true });
    expect(parseSpeakBack("yes", step)).toBeUndefined();
    expect(parseSpeakBack(JSON.stringify({ understood: "yes" }), step)).toBeUndefined();
  });
});

describe("judgeSpeakBack", () => {
  it("uses the model's verdict and suggestion", async () => {
    reply.text = JSON.stringify({ understood: true, better: "He puesto las llaves en el zapato.", tip: "" });
    const { verdict, log } = await judgeSpeakBack({ ...step, heard: "pongo llaves en zapato" });
    expect(verdict).toMatchObject({ understood: true, better: "He puesto las llaves en el zapato.", by: "model" });
    expect(log?.stage).toBe("speak_back");
  });

  it("a confident model can't pass speech that shares nothing with the instruction", async () => {
    reply.text = JSON.stringify({ understood: true, better: "", tip: "" });
    expect((await judgeSpeakBack({ ...step, heard: "hola buenos días" })).verdict.understood).toBe(false);
  });

  it("falls back to the word match when the policy says skip or the model fails", async () => {
    policyMode = "skip";
    const a = await judgeSpeakBack({ ...step, heard: "he puesto las llaves dentro del zapato" });
    expect(a).toEqual({ verdict: { understood: true, by: "word match" } });
    policyMode = "prefer_on_device";
    reply.throws = true;
    expect((await judgeSpeakBack({ ...step, heard: "nada" })).verdict).toEqual({ understood: false, by: "word match" });
  });

  it("never calls a model for empty speech", async () => {
    reply.throws = true;
    expect(await judgeSpeakBack({ ...step, heard: "  " })).toEqual({ verdict: { understood: false, by: "word match" } });
  });
});

describe("speakBackPrompt", () => {
  it("contains the instruction, its meaning and what was heard", () => {
    const p = speakBackPrompt({ ...step, heard: "pongo llaves" });
    expect(p).toContain(step.line);
    expect(p).toContain(step.lineEn);
    expect(p).toContain('"pongo llaves"');
  });
});
