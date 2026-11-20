import { describe, expect, it, vi } from "vitest";

vi.mock("../ai/models", () => ({ ai: {} }));
vi.mock("../ai/situation", () => ({ choose: () => ({ mode: "skip", reason: "test" }) }));
vi.mock("../config", async () => {
  const { DEFAULTS } = await import("../configDefaults");
  return { cfg: (k: keyof typeof DEFAULTS) => DEFAULTS[k] };
});
const { phraseOverlap, verdict, speakPrompt } = await import("./speakCheck");

describe("phraseOverlap", () => {
  it("is 1 when every content word was said, ignoring accents, case and filler", () => {
    expect(phraseOverlap("Pon las llaves dentro del zapato.", "pon llaves dentro zapato")).toBe(1);
    expect(phraseOverlap("Muestra dos dedos.", "MUESTRA DOS DEDOS")).toBe(1);
    expect(phraseOverlap("Toca tu cabeza.", "toca tu cabeza por favor")).toBe(1);
  });

  it("tolerates inflection on longer words", () => {
    expect(phraseOverlap("Levanta los brazos.", "levantad los brazos")).toBe(1);
  });

  it("drops when key words are missing", () => {
    expect(phraseOverlap("Pon las llaves dentro del zapato.", "pon las llaves")).toBeCloseTo(0.5, 1);
    expect(phraseOverlap("Pon las llaves dentro del zapato.", "hola qué tal")).toBe(0);
  });
});

describe("verdict", () => {
  const yes = { match: true, confidence: 0.9, note: "" };
  it("passes on near-complete overlap without a model", () => {
    expect(verdict(0.8, undefined, 0.6).pass).toBe(true);
  });
  it("passes a paraphrase only if the model agrees and some real words overlap", () => {
    expect(verdict(0.5, yes, 0.6).pass).toBe(true);
    expect(verdict(0.2, yes, 0.6).pass).toBe(false); // a confident model can't pass unrelated speech
    expect(verdict(0.5, { ...yes, confidence: 0.3 }, 0.6).pass).toBe(false);
    expect(verdict(0.5, { match: false, confidence: 0.9, note: "said cup, not shoe" }, 0.6)).toMatchObject({ pass: false, reason: "said cup, not shoe" });
  });
});

describe("speakPrompt", () => {
  it("contains both sentences", () => {
    const p = speakPrompt("Toca tu cabeza.", "toca la cabeza");
    expect(p).toContain('"Toca tu cabeza."');
    expect(p).toContain('"toca la cabeza"');
  });
});
