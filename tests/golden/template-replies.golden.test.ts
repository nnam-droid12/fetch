/**
 * Golden tests on real model output. tests/golden/fixtures/ holds raw replies from the deployed mission
 * template (captured by `EVAL_GOLDEN=1 npm run eval:validator`, real calls) with their exact inputs and the
 * validator's verdict at capture time. Offline, with no model calls, each reply is replayed through today's
 * repair + validator: any change in what we accept or reject on real model output shows up here.
 *
 * After an intended rule change, re-baseline: UPDATE_GOLDEN=1 npm test -- golden   (then review the diff).
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import themes from "../../shared/themes.json";
import { repairDraft, validateMission, type InventoryItem, type MissionDraft } from "../../web/src/mission/validate";
import { lexicon, type Language, type Level } from "../../web/src/mission/level";

interface Reply {
  room: string;
  theme: string;
  language: Language;
  level: Level;
  seated?: boolean;
  attempt: number;
  inventory: InventoryItem[];
  raw: string;
  errors: string[];
}
interface Fixture {
  capturedAt: string;
  template: string;
  replies: Reply[];
  rebaselinedAt?: string;
}

const dir = new URL("./fixtures/", import.meta.url);
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json"));

function verdict(r: Reply): string[] {
  try {
    const draft = repairDraft(JSON.parse(r.raw) as MissionDraft);
    const cast = themes.find((t) => t.id === r.theme)?.cast.map((c) => c.id) ?? [];
    return validateMission(draft, { language: r.language, inventory: r.inventory, castIds: cast, level: r.level, lexicon: lexicon(r.language), seated: r.seated }).errors;
  } catch (e) {
    return [`invalid JSON (${String(e).slice(0, 60)})`];
  }
}

describe.each(files)("real template replies: %s", (file) => {
  const url = new URL(file, dir);
  const fixture = JSON.parse(fs.readFileSync(url, "utf8")) as Fixture;

  if (process.env.UPDATE_GOLDEN) {
    // Rewrite a fixture only when a verdict actually changed.
    let changed = false;
    for (const r of fixture.replies) {
      const now = verdict(r);
      if (JSON.stringify(now) !== JSON.stringify(r.errors)) {
        r.errors = now;
        changed = true;
      }
    }
    if (changed) {
      fixture.rebaselinedAt = new Date().toISOString();
      fs.writeFileSync(url, JSON.stringify(fixture, null, 2) + "\n");
    }
  }

  it("has real replies in every target language", () => {
    expect(fixture.replies.length).toBeGreaterThan(0);
    expect(fixture.replies.every((r) => ["es", "fr", "de"].includes(r.language))).toBe(true);
  });

  it.each(fixture.replies.map((r, i) => [`#${i + 1} ${r.room}/${r.theme}/${r.language}/${r.level} attempt ${r.attempt}`, r] as const))(
    "%s: same verdict as recorded",
    (_name, r) => {
      expect(verdict(r)).toEqual(r.errors);
    },
  );

  it("every accepted real mission obeys the hard safety rules", () => {
    for (const r of fixture.replies.filter((x) => x.errors.length === 0)) {
      const d = repairDraft(JSON.parse(r.raw) as MissionDraft);
      const ids = new Set(r.inventory.map((o) => o.id));
      const furniture = new Set(r.inventory.filter((o) => o.movable === false).map((o) => o.id));
      for (const s of d.steps) {
        for (const o of s.objects) expect(ids.has(o)).toBe(true);
        // Furniture is never the thing being moved or held.
        if (["take", "lift", "show"].includes(s.verb)) for (const o of s.objects) expect(furniture.has(o)).toBe(false);
        expect(s.visual_check.trim().endsWith("?")).toBe(true);
      }
    }
  });
});
