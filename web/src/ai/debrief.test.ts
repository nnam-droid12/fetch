import { beforeEach, describe, expect, it, vi } from "vitest";

const reply = { text: "", throws: false };
const modes: string[] = [];
let policyMode = "prefer_in_cloud";
vi.mock("./models", () => ({ ai: {} }));
vi.mock("./situation", () => ({ choose: () => ({ mode: policyMode, reason: "test" }) }));
vi.mock("../config", async () => {
  const { DEFAULTS } = await import("../configDefaults");
  return { cfg: (k: keyof typeof DEFAULTS) => DEFAULTS[k] };
});
vi.mock("firebase/ai", async (orig) => ({
  ...(await orig<typeof import("firebase/ai")>()),
  getGenerativeModel: (_ai: unknown, p: { mode: string }) => {
    modes.push(p.mode);
    return {
      generateContent: async () => {
        if (reply.throws) throw new Error("unavailable");
        return { response: { text: () => reply.text, inferenceSource: "in_cloud" } };
      },
    };
  },
}));
const { parseDebrief, debriefPrompt, writeDebrief } = await import("./debrief");

const input = {
  title: "The Kitchen Rush",
  language: "es" as const,
  level: "A1" as const,
  words: [
    { lemma: "taza", outcome: "proven" as const, gloss: "Put the cup on the table." },
    { lemma: "llaves", outcome: "shaky" as const, gloss: "Show the keys." },
    { lemma: "zapato", outcome: "missed" as const, gloss: "Put the keys inside the shoe." },
  ],
};
const good = { summary: "You understood taza at once. Practise zapato and llaves.", practice: "Las llaves están en el zapato.", practice_en: "The keys are in the shoe.", focus: ["zapato", "llaves", "ordenador"] };

beforeEach(() => {
  reply.text = "";
  reply.throws = false;
  policyMode = "prefer_in_cloud";
});

describe("parseDebrief (code verifies the debrief)", () => {
  it("keeps a good debrief; focus words must come from this mission", () => {
    expect(parseDebrief(JSON.stringify(good), input)).toEqual({
      summary: good.summary,
      practice: { line: good.practice, en: good.practice_en },
      focus: ["zapato", "llaves"],
    });
  });
  it("drops a practice sentence that is English or doesn't use the player's words", () => {
    expect(parseDebrief(JSON.stringify({ ...good, practice: "Put the keys in the shoe." }), input)?.practice).toBeUndefined();
    expect(parseDebrief(JSON.stringify({ ...good, practice: "Hola, buenos días." }), input)?.practice).toBeUndefined();
  });
  it("rejects invalid output", () => {
    expect(parseDebrief("great job!", input)).toBeUndefined();
    expect(parseDebrief(JSON.stringify({ summary: "" }), input)).toBeUndefined();
  });
});

describe("writeDebrief", () => {
  it("uses the mode the policy chose (PREFER_IN_CLOUD online)", async () => {
    reply.text = JSON.stringify(good);
    const r = await writeDebrief(input);
    expect(r.debrief?.summary).toBe(good.summary);
    expect(r.log?.mode).toBe("prefer_in_cloud");
    expect(modes.at(-1)).toBe("prefer_in_cloud");
  });
  it("skips without a model call when the policy says so or there are no words", async () => {
    policyMode = "skip";
    expect(await writeDebrief(input)).toEqual({ skipped: "test" });
    policyMode = "prefer_in_cloud";
    expect(await writeDebrief({ ...input, words: [] })).toEqual({ skipped: "no words this mission" });
  });
  it("reports a failed call instead of throwing", async () => {
    reply.throws = true;
    expect((await writeDebrief(input)).debrief).toBeUndefined();
  });
});

describe("debriefPrompt", () => {
  it("lists the words by how they went", () => {
    const p = debriefPrompt(input);
    expect(p).toContain("Understood straight away: taza");
    expect(p).toContain("Needed the English: zapato");
  });
});
