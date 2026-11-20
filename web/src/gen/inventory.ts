import { getGenerativeModel, InferenceMode } from "firebase/ai";
import { ai } from "../ai/models";
import { router } from "../ai/router";
import { isDeniedObject, type InventoryItem } from "../mission/validate";
import type { Language } from "../mission/level";
import inventoryPrompt from "../../../prompts/inventory-v1.md?raw";
import { cfg } from "../config";

const LANGUAGE_NAME: Record<Language, string> = { es: "Spanish", fr: "French", de: "German" };


const SCHEMA = {
  type: "object",
  properties: {
    objects: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          name_en: { type: "string" },
          name_target: { type: "string" },
          location: { type: "string" },
          confidence: { type: "number" },
          movable: { type: "boolean" },
        },
        required: ["id", "name_en", "name_target", "confidence", "movable"],
      },
    },
  },
  required: ["objects"],
};

/**
 * Room inventory: needs multi-image understanding and runs once, so ONLY_IN_CLOUD (hybrid SDK).
 * Code then filters what the model proposed: unsafe objects, low confidence and duplicates are dropped.
 */
const inventoryModel = () =>
  getGenerativeModel(ai, {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: {
      model: cfg("model_inventory"),
      generationConfig: { responseMimeType: "application/json", responseJsonSchema: SCHEMA, temperature: 0.2 },
    },
  });

export interface Photo {
  base64: string;
  bytes: number;
}

export function cleanInventory(raw: unknown, max = 20): InventoryItem[] {
  const list = (raw as { objects?: unknown })?.objects;
  if (!Array.isArray(list)) throw new Error("Inventory reply had no objects list");
  const seen = new Set<string>();
  const out: InventoryItem[] = [];
  for (const o of list as Partial<InventoryItem>[]) {
    if (typeof o?.name_en !== "string" || typeof o.name_target !== "string") continue;
    const id = (o.id || o.name_en).toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if (!id || seen.has(id) || isDeniedObject(o.name_en) || (o.confidence ?? 1) < 0.4) continue;
    seen.add(id);
    // Unknown mobility is treated as furniture: code never asks the player to move it.
    const movable = o.movable === true;
    out.push({ id, name_en: o.name_en.trim(), name_target: o.name_target.trim(), location: o.location, confidence: o.confidence, movable });
    if (out.length >= max) break;
  }
  return out;
}

export async function scanRoom(photos: Photo[], language: Language): Promise<InventoryItem[]> {
  const prompt = inventoryPrompt.replaceAll("{{LANGUAGE}}", LANGUAGE_NAME[language]);
  const bytes = photos.reduce((s, p) => s + p.bytes, 0);
  const model = inventoryModel();
  const { result, log } = await router.call("room_inventory", InferenceMode.ONLY_IN_CLOUD, bytes, () =>
    model.generateContent([
      prompt,
      ...photos.map((p) => ({ type: "inlineData" as const, inlineData: { data: p.base64, mimeType: "image/jpeg" } })),
    ]),
    "your room photos, once, to list objects (you choose which to keep)",
  );
  if (!result) throw new Error(log.error ?? "Inventory call failed");
  return cleanInventory(JSON.parse(result.response.text()));
}
