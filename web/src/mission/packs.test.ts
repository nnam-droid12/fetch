import { describe, expect, it } from "vitest";
import visa from "../../../shared/missions/visa-a1-de.json";
import demo from "../../../shared/missions/demo-heist-es.json";
import themes from "../../../shared/themes.json";
import { validateMission, type InventoryItem, type MissionDraft } from "./validate";
import { lexicon } from "./level";
import { VISA_INVENTORY } from "./types";

/** Hand-written missions get the same safety and level checks as generated ones. */
const draft = (m: { title: string; steps: unknown[]; praise: unknown[]; finale: unknown }) =>
  structuredClone({ title: m.title, steps: m.steps, praise: m.praise, finale: m.finale }) as MissionDraft;

describe("built-in mission packs", () => {
  it("the German A1 exam mission passes every safety and level check", () => {
    const r = validateMission(draft(visa), {
      language: "de",
      inventory: VISA_INVENTORY as InventoryItem[],
      castIds: visa.cast.map((c) => c.id),
      level: "A1",
      lexicon: lexicon("de"),
    });
    expect(r.errors).toEqual([]);
  });

  it("uses only everyday objects listed on its card, and its theme exists", () => {
    const ids = new Set(VISA_INVENTORY.map((o) => o.id));
    for (const s of visa.steps) for (const o of s.objects) expect(ids.has(o)).toBe(true);
    expect(themes.some((t) => t.id === visa.theme)).toBe(true);
    expect(themes.find((t) => t.id === visa.theme)?.cast.map((c) => c.id)).toEqual(visa.cast.map((c) => c.id));
  });

  it("every line has an id unique across steps, praise and the finale (one voice clip each)", () => {
    for (const m of [visa, demo]) {
      const ids = [...m.steps.map((s) => s.id), ...m.praise.map((p) => p.id), m.finale.id];
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it("every line of the exam mission has a verified recorded clip, normal and slow", async () => {
    const fs = await import("node:fs");
    const dir = new URL("../../public/missions/visa-a1-de/", import.meta.url);
    const manifest = (JSON.parse(fs.readFileSync(new URL("manifest.json", dir), "utf8")) as { clips: Record<string, { verified_score?: number }> }).clips;
    const clips = [...visa.steps.flatMap((s) => [s.id, `${s.id}-simple`]), ...visa.praise.map((p) => p.id), visa.finale.id];
    for (const c of clips) {
      expect(fs.existsSync(new URL(`${c}.mp3`, dir)), c).toBe(true);
      expect(manifest[c]?.verified_score ?? 0, c).toBeGreaterThanOrEqual(0.75);
    }
  });
});

