import { describe, expect, it, vi } from "vitest";

vi.mock("../ai/models", () => ({ ai: {} }));
vi.mock("../config", async () => {
  const { DEFAULTS } = await import("../configDefaults");
  return { cfg: (k: keyof typeof DEFAULTS) => DEFAULTS[k] };
});
const { takesFor, ttsParts, voiceDirection } = await import("./voice");
const { VISA_MISSION } = await import("../mission/types");

describe("voice direction from Remote Config", () => {
  it("keeps only a known voice name and a bracketed tag (prose would be read aloud)", () => {
    expect(voiceDirection('{"weber": {"voice": "Kore", "tag": "[warmly]"}, "jonas": {"voice": "x y", "tag": "Speak like a pirate"}, "bad": 3}')).toEqual({
      weber: { voice: "Kore", tag: "[warmly]" },
      jonas: {},
    });
    expect(voiceDirection("not json")).toEqual({});
    expect(voiceDirection("[1,2]")).toEqual({});
  });

  it("overrides a character's tag in the TTS parts; slow lines stay [slowly]", () => {
    const [normal, simple] = takesFor(VISA_MISSION);
    const parts = ttsParts(VISA_MISSION, normal!, { weber: { tag: "[warmly]" } });
    const weberLine = VISA_MISSION.steps.findIndex((s) => s.speaker === "weber");
    expect(parts[weberLine]?.text.startsWith("[warmly] ")).toBe(true);
    expect(ttsParts(VISA_MISSION, simple!, { weber: { tag: "[warmly]" } }).every((p) => p.text.startsWith("[slowly] "))).toBe(true);
    // Default ({}): the theme's own tags.
    expect(ttsParts(VISA_MISSION, normal!)[weberLine]?.text.startsWith(VISA_MISSION.cast.find((c) => c.id === "weber")!.tts_tag)).toBe(true);
  });
});
