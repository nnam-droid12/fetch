import { describe, expect, it, vi } from "vitest";
import demo from "../../../shared/missions/demo-heist-es.json";

const replies: string[] = [];
const sent: Record<string, unknown>[] = [];
vi.mock("../ai/models", () => ({ ai: {} }));
vi.mock("../config", async () => {
  const { DEFAULTS } = await import("../configDefaults");
  return { cfg: (k: keyof typeof DEFAULTS) => DEFAULTS[k] };
});
vi.mock("firebase/ai", async (orig) => ({
  ...(await orig<typeof import("firebase/ai")>()),
  getTemplateGenerativeModel: () => ({
    generateContent: async (req: { templateVariables: Record<string, unknown> }) => {
      sent.push(req.templateVariables);
      const text = replies.shift();
      if (text === undefined) throw new Error("quota exceeded");
      return { response: { text: () => text } };
    },
  }),
}));

const { generateMission, fallbackMission, THEMES } = await import("./mission");
const { validateMission } = await import("../mission/validate");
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
    expect(report.reason).toBe("quota exceeded");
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
