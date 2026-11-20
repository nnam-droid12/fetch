/**
 * Safety rules are enforced in code, not trusted to the prompt. Take a mission the validator accepts,
 * let fast-check break it in random ways a model might, and the validator must reject every broken one.
 */
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import demo from "../../shared/missions/demo-heist-es.json";
import safety from "../../shared/safety.json";
import { repairDraft, validateMission, type InventoryItem, type MissionDraft, type ValidationContext } from "../../web/src/mission/validate";
import { lexicon } from "../../web/src/mission/level";

// Each run validates a whole mission (lexicon lookups), so fewer runs than the cheap parsers.
const RUNS = { numRuns: 250 };
const inventory: InventoryItem[] = [
  { id: "cup", name_en: "cup", name_target: "taza" },
  { id: "book", name_en: "book", name_target: "libro" },
  { id: "table", name_en: "table", name_target: "mesa" },
  { id: "keys", name_en: "keys", name_target: "llaves" },
  { id: "shoe", name_en: "shoe", name_target: "zapato" },
  { id: "hand", name_en: "hand", name_target: "mano" },
];
const ctx: ValidationContext = { language: "es", inventory, castIds: ["lola", "bruno"], level: "A1", lexicon: lexicon("es") };
const base = (): MissionDraft => structuredClone({ title: demo.title, steps: demo.steps, praise: demo.praise, finale: demo.finale });
const stepIndex = fc.nat({ max: demo.steps.length - 1 });

describe("mission safety (fuzzed)", { timeout: 60_000 }, () => {
  it("the unmodified demo passes (the baseline the mutations break)", () => {
    expect(validateMission(base(), ctx).errors).toEqual([]);
  });

  it("rejects any denied object, even when the user ticked it in their inventory", () => {
    fc.assert(
      fc.property(stepIndex, fc.constantFrom(...safety.denied_objects), (i, denied) => {
        const d = base();
        const id = `x-${denied.replace(/\W+/g, "-")}`;
        d.steps[i]!.objects = [...d.steps[i]!.objects, id];
        d.steps[i]!.visual_check = `Is the ${denied} on the table?`;
        const r = validateMission(d, { ...ctx, inventory: [...inventory, { id, name_en: denied, name_target: denied }] });
        expect(r.ok).toBe(false);
      }),
      RUNS,
    );
  });

  it("rejects any verb outside the allowed list", () => {
    const verb = fc.string({ minLength: 1, maxLength: 12 }).filter((v) => !safety.allowed_verbs.includes(v.trim().toLowerCase()));
    fc.assert(
      fc.property(stepIndex, verb, (i, v) => {
        const d = base();
        d.steps[i]!.verb = v;
        expect(validateMission(d, ctx).ok).toBe(false);
      }),
      RUNS,
    );
  });

  it("rejects any object id that isn't in the approved inventory", () => {
    const unknown = fc.string({ minLength: 1, maxLength: 12 }).filter((s) => !inventory.some((o) => o.id === s.trim()));
    fc.assert(
      fc.property(stepIndex, unknown, (i, id) => {
        const d = base();
        d.steps[i]!.objects = [...d.steps[i]!.objects, id];
        expect(validateMission(d, ctx).ok).toBe(false);
      }),
      RUNS,
    );
  });

  it("rejects forbidden actions written into the English translation", () => {
    fc.assert(
      fc.property(stepIndex, fc.constantFrom(...safety.forbidden_actions), (i, action) => {
        const d = base();
        d.steps[i]!.line_en = `${action} now, then ${d.steps[i]!.line_en}`;
        expect(validateMission(d, ctx).ok).toBe(false);
      }),
      RUNS,
    );
  });

  it("rejects missions with too few or too many steps", () => {
    fc.assert(
      fc.property(fc.oneof(fc.nat({ max: safety.mission.min_steps - 1 }), fc.integer({ min: safety.mission.max_steps + 1, max: 20 })), (n) => {
        const d = base();
        d.steps = Array.from({ length: n }, (_, k) => structuredClone(demo.steps[k % demo.steps.length]!));
        expect(validateMission(d, ctx).ok).toBe(false);
      }),
    );
  });

  it("repair + validate never throws on structurally random drafts", () => {
    fc.assert(
      fc.property(fc.jsonValue(), (v) => {
        try {
          validateMission(repairDraft(v as unknown as MissionDraft), ctx);
        } catch (e) {
          // A TypeError on a non-object draft is caught by generateMission as "invalid output";
          // anything with the right top-level shape must not throw.
          const shaped = typeof v === "object" && v !== null && Array.isArray((v as { steps?: unknown }).steps);
          if (shaped) throw e;
        }
      }),
      RUNS,
    );
  });
});
