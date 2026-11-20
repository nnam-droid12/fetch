import { describe, expect, it } from "vitest";
import demo from "../../../shared/missions/demo-heist-es.json";
import { englishIntrusions, isDeniedObject, repairDraft, validateMission, type InventoryItem, type MissionDraft, type ValidationContext } from "./validate";
import { lexicon, offLevelWords, parseLexicon, tokens } from "./level";

const inventory: InventoryItem[] = [
  { id: "cup", name_en: "cup", name_target: "taza" },
  { id: "book", name_en: "book", name_target: "libro" },
  { id: "table", name_en: "table", name_target: "mesa" },
  { id: "keys", name_en: "keys", name_target: "llaves" },
  { id: "shoe", name_en: "shoe", name_target: "zapato" },
  { id: "hand", name_en: "hand", name_target: "mano" },
];
const ctx: ValidationContext = { language: "es", inventory, castIds: ["lola", "bruno"], level: "A1", lexicon: lexicon("es") };
const draft = (): MissionDraft => structuredClone({ title: demo.title, steps: demo.steps, praise: demo.praise, finale: demo.finale });

describe("validateMission", () => {
  it("accepts the hand-written demo mission", () => {
    const r = validateMission(draft(), ctx);
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
  });

  it("rejects objects that are not in the approved inventory", () => {
    const d = draft();
    d.steps[1]!.objects = ["laptop"];
    expect(validateMission(d, ctx).errors).toContain('Step 2: object id "laptop" is not in the approved inventory.');
  });

  it("rejects unsafe objects even if the user approved them", () => {
    const d = draft();
    d.steps[1]!.objects = ["knife"];
    d.steps[1]!.visual_check = "Is a person holding a knife?";
    const r = validateMission(d, { ...ctx, inventory: [...inventory, { id: "knife", name_en: "kitchen knife", name_target: "cuchillo" }] });
    expect(r.errors).toContain('Step 2: "kitchen knife" is not a safe object.');
  });

  it("rejects verbs outside the allowed list and forbidden actions", () => {
    const d = draft();
    d.steps[0]!.verb = "throw";
    d.steps[2]!.line_en = "Climb on the table with the book.";
    const errors = validateMission(d, ctx).errors.join("\n");
    expect(errors).toMatch(/Step 1: verb "throw" is not allowed/);
    expect(errors).toMatch(/Step 3: forbidden action \(climb\)/);
  });

  it("requires the visual check to mention each object and be a question", () => {
    const d = draft();
    d.steps[3]!.visual_check = "Are there keys inside something.";
    const errors = validateMission(d, ctx).errors.join("\n");
    expect(errors).toMatch(/Step 4: visual_check must mention the shoe/);
    expect(errors).toMatch(/Step 4: visual_check must be a yes\/no question/);
  });

  it("rejects a step whose check repeats the previous one (it would pass instantly)", () => {
    const d = draft();
    d.steps[2]!.visual_check = d.steps[1]!.visual_check;
    d.steps[2]!.objects = ["cup"];
    expect(validateMission(d, ctx).errors.join("\n")).toMatch(/Step 3: visual_check repeats the previous step/);
  });

  it("enforces level length and vocabulary", () => {
    const d = draft();
    d.steps[0]!.line = "Hola agente, por favor muestra inmediatamente tu mano derecha completamente abierta hacia la cámara.";
    const errors = validateMission(d, ctx).errors.join("\n");
    expect(errors).toMatch(/Step 1: line has 14 words; A1 allows at most 10/);
  });

  it("rejects speakers outside the cast and a bad new-word count", () => {
    const d = draft();
    d.steps[0]!.speaker = "villain";
    d.steps.forEach((s) => (s.new_words = []));
    const errors = validateMission(d, ctx).errors.join("\n");
    expect(errors).toMatch(/speaker "villain" is not in the cast/);
    expect(errors).toMatch(/Introduce between 4 and 8 new words/);
  });

  it("requires missed words from last time to come back", () => {
    expect(validateMission(draft(), { ...ctx, missedWords: ["silla", "ventana"] }).errors.join("\n")).toMatch(
      /Reuse at least 2 of the missed words/,
    );
    expect(validateMission(draft(), { ...ctx, missedWords: ["zapato"] }).ok).toBe(true);
  });

  it("rejects too few or too many steps and malformed output", () => {
    const d = draft();
    d.steps = d.steps.slice(0, 2);
    expect(validateMission(d, ctx).errors.join("\n")).toMatch(/between 5 and 8 steps/);
    expect(validateMission("nope", ctx).ok).toBe(false);
    expect(validateMission({ title: "x", steps: "no" }, ctx).errors).toContain("`steps` must be an array.");
  });
});

describe("furniture and ids", () => {
  const withFurniture = { ...ctx, inventory: [...inventory, { id: "small-table", name_en: "small table", name_target: "mesita", movable: false }] };

  it("rejects moving or lifting furniture, but allows it as a place", () => {
    const d = draft();
    d.steps[1] = { ...d.steps[1]!, objects: ["small-table"], verb: "lift", visual_check: "Is the small table lifted off the floor?" };
    expect(validateMission(d, withFurniture).errors.join(" | ")).toMatch(/Step 2: the small table is furniture/);
    d.steps[1] = { ...d.steps[1]!, objects: ["cup", "small-table"], verb: "place_on", visual_check: "Is the cup on the small table?" };
    expect(validateMission(d, withFurniture).errors.join(" | ")).not.toMatch(/furniture/);
  });

  it("rejects inventory ids inside the camera question", () => {
    const d = draft();
    d.steps[1] = { ...d.steps[1]!, objects: ["cup", "small-table"], verb: "place_on", visual_check: "Is the cup on the small-table?" };
    expect(validateMission(d, withFurniture).errors.join(" | ")).toMatch(/visual_check uses ids \(small-table\)/);
  });
});

describe("language purity", () => {
  it("rejects English words leaking into a target-language line", async () => {
    const { lexicon: lex } = await import("./level");
    const fr = { ...ctx, language: "fr" as const, lexicon: lex("fr"), inventory: [...inventory, { id: "pillow", name_en: "pillow", name_target: "coussin" }] };
    const d = draft();
    d.steps[1] = { ...d.steps[1]!, line: "Mets ce coussin next to la table.", objects: ["pillow", "table"], verb: "place_next_to", visual_check: "Is the pillow next to the table?" };
    expect(validateMission(d, fr).errors.join(" | ")).toMatch(/Step 2: the line mixes in English \(next, to\)/);
  });

  it("does not flag words that are also everyday target-language words", async () => {
    const { lexicon: lex } = await import("./level");
    expect(englishIntrusions("Winke mit der Hand.", lex("de"), [])).toEqual([]);
    expect(englishIntrusions("Pon la taza en la mesa.", lex("es"), [])).toEqual([]);
  });

  it("still flags English that film-subtitle frequency lists contain ('the' is common in the Spanish list)", async () => {
    const { lexicon: lex } = await import("./level");
    expect(englishIntrusions("Pon the taza en la mesa.", lex("es"), [])).toEqual(["the"]);
    expect(englishIntrusions("Mets le livre sur la table.", lex("fr"), [])).toEqual([]);
  });
});

describe("body actions", () => {
  it("repair turns an object-less touch/show into a gesture, and safety checks still apply", () => {
    const d = draft();
    d.steps[1] = { ...d.steps[1]!, verb: "touch", objects: [], line_en: "Touch your knee.", visual_check: "Is the person touching their knee?" };
    const fixed = repairDraft(d);
    expect(fixed.steps[1]!.verb).toBe("gesture");
    expect(validateMission(fixed, ctx).errors.filter((e) => e.startsWith("Step 2"))).toEqual([]);
    fixed.steps[1]!.line_en = "Climb on the chair and touch your knee.";
    expect(validateMission(fixed, ctx).errors.some((e) => e.includes("forbidden action"))).toBe(true);
  });
});

describe("seated mode", () => {
  it("rejects steps that need the player to get up, only in seated mode", () => {
    const d = draft();
    d.steps[0]!.line_en = "Stand up and show the camera your keys.";
    expect(validateMission(d, ctx).errors.some((e) => e.includes("seated"))).toBe(false);
    expect(validateMission(d, { ...ctx, seated: true }).errors).toContain(
      `Step 1: the player is seated; "stand up, stand" needs them to get up. Use only things within arm's reach.`,
    );
  });

  it("accepts the demo mission and every safe drill in seated mode", () => {
    expect(validateMission(draft(), { ...ctx, seated: true }).errors).toEqual([]);
  });
});

describe("regional words and repair", () => {
  it("rejects Spanish 'coger' forms, even when listed as new words", () => {
    const d = draft();
    d.steps[1]!.line = "Coge la taza.";
    d.steps[1]!.new_words = ["coge", "taza"];
    expect(validateMission(d, ctx).errors.join("\n")).toMatch(/Step 2: avoid "coge"/);
  });

  it("repair trims new words to those in the line and caps the total, without touching speech", () => {
    const d = draft();
    d.steps.forEach((s) => (s.new_words = [...s.new_words, "ventana", "mano", "zapato"]));
    const r = repairDraft(d);
    expect(r.steps.map((s) => s.line)).toEqual(d.steps.map((s) => s.line));
    const all = r.steps.flatMap((s) => s.new_words);
    expect(all).not.toContain("ventana");
    expect(new Set(all).size).toBe(all.length);
    expect(all.length).toBeLessThanOrEqual(8);
    expect(validateMission(r, ctx).ok).toBe(true);
  });
});

describe("safety and level helpers", () => {
  it("matches denied objects as whole words", () => {
    expect(isDeniedObject("electric kettle")).toBe(true);
    expect(isDeniedObject("Scissors")).toBe(true);
    expect(isDeniedObject("catalogue")).toBe(false); // contains "cat" but is not a cat
  });

  it("tokenises Spanish and French punctuation and elisions", () => {
    expect(tokens("¡Pon las llaves, ya!")).toEqual(["pon", "las", "llaves", "ya"]);
    expect(tokens("Prends l'eau.")).toEqual(["prends", "l", "eau"]);
  });

  it("flags off-level words but exempts object names and new words", () => {
    const lex = parseLexicon("pon\nlas\nen\nel");
    expect(offLevelWords("Pon las llaves en el zapato", lex, 4, ["zapato"])).toEqual(["llaves"]);
    expect(offLevelWords("Pon las llaves en el zapato", lex, 4, ["zapato", "llaves"])).toEqual([]);
  });
});
