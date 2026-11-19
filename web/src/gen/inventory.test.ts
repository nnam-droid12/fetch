import { describe, expect, it, vi } from "vitest";

vi.mock("../ai/models", () => ({ ai: {} }));
vi.mock("../config", async () => {
  const { DEFAULTS } = await import("../configDefaults");
  return { cfg: (k: keyof typeof DEFAULTS) => DEFAULTS[k] };
});
vi.mock("firebase/ai", async (orig) => ({ ...(await orig<typeof import("firebase/ai")>()), getGenerativeModel: () => ({}) }));

const { cleanInventory } = await import("./inventory");

describe("cleanInventory", () => {
  it("keeps safe, confident, unique objects with slug ids", () => {
    const items = cleanInventory({
      objects: [
        { id: "Blue Cup", name_en: "blue cup", name_target: "taza azul", confidence: 0.9 },
        { id: "blue-cup", name_en: "blue cup", name_target: "taza", confidence: 0.8 },
        { id: "kettle", name_en: "electric kettle", name_target: "hervidor", confidence: 0.95 },
        { id: "ghost", name_en: "vase", name_target: "jarrón", confidence: 0.2 },
        { id: "", name_en: "Shoe", name_target: "zapato", confidence: 0.7 },
        { name_en: 42 },
      ],
    });
    expect(items.map((i) => i.id)).toEqual(["blue-cup", "shoe"]);
    expect(items.every((i) => i.movable === false)).toBe(true); // mobility not stated → treated as furniture
  });

  it("caps the list and rejects a malformed reply", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ id: `o${i}`, name_en: `object ${i}`, name_target: `objeto ${i}`, confidence: 1 }));
    expect(cleanInventory({ objects: many })).toHaveLength(20);
    expect(() => cleanInventory({ items: [] })).toThrow("Inventory reply had no objects list");
  });
});
