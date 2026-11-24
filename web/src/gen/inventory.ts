import { getGenerativeModel, InferenceMode } from "firebase/ai";
import { ai } from "../ai/models";
import { router } from "../ai/router";
import { choose } from "../ai/situation";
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
 * Room inventory (stage "room_inventory"). The hybrid policy picks the mode: online it's PREFER_IN_CLOUD
 * (several photos at once read by the bigger model, with Gemini Nano as the SDK's fallback if the network
 * drops); offline, or in private camera mode, it's ONLY_ON_DEVICE: Gemini Nano reads the photos one at a
 * time (it takes a single image) and code merges the lists. Code then filters what any model proposed:
 * unsafe objects, low confidence and duplicates are dropped.
 */
const inventoryModel = (mode: InferenceMode) =>
  getGenerativeModel(ai, {
    mode,
    inCloudParams: {
      model: cfg("model_inventory"),
      generationConfig: { responseMimeType: "application/json", responseJsonSchema: SCHEMA, temperature: 0.2 },
    },
    onDeviceParams: {
      createOptions: { expectedInputs: [{ type: "image" }] },
      promptOptions: { responseConstraint: SCHEMA },
    },
  });

/** On the device: one photo per call, at most this many photos, and a shorter list per photo. */
export const DEVICE_MAX_PHOTOS = 3;
const DEVICE_NOTE = "\nThis is one photo. List at most 8 objects.";

/** Why a room couldn't be read; Create shows the message and offers the last room. */
export class ScanUnavailableError extends Error {}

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

const image = (p: Photo) => ({ type: "inlineData" as const, inlineData: { data: p.base64, mimeType: "image/jpeg" } });

/** Merge per-photo lists (the device reads one photo per call) into one, keeping the first of each id. */
export function mergeLists(lists: unknown[]): { objects: unknown[] } {
  return { objects: lists.flatMap((l) => ((l as { objects?: unknown[] })?.objects ?? [])) };
}

export async function scanRoom(photos: Photo[], language: Language): Promise<{ items: InventoryItem[]; where: "cloud" | "device" }> {
  const prompt = inventoryPrompt.replaceAll("{{LANGUAGE}}", LANGUAGE_NAME[language]);
  const decision = choose("room_inventory");
  if (decision.mode === "skip" || decision.mode === "template") throw new ScanUnavailableError(decision.reason);

  if (decision.mode !== InferenceMode.ONLY_ON_DEVICE) {
    const bytes = photos.reduce((s, p) => s + p.bytes, 0);
    // With one photo the SDK's own fallback can run it on the device; with several, a network failure
    // falls through to the per-photo device path below.
    const { result, log } = await router.call("room_inventory", decision.mode, bytes, () => inventoryModel(decision.mode as InferenceMode).generateContent([prompt, ...photos.map(image)]), decision.reason);
    if (result) return { items: cleanInventory(JSON.parse(result.response.text())), where: result.response.inferenceSource === "on_device" ? "device" : "cloud" };
    if (choose("room_inventory").mode !== InferenceMode.ONLY_ON_DEVICE) throw new Error(log.error ?? "Inventory call failed");
  }

  // On the device: Gemini Nano takes one image per prompt, so read each photo and merge in code.
  const model = inventoryModel(InferenceMode.ONLY_ON_DEVICE);
  const lists: unknown[] = [];
  let lastError: string | undefined;
  for (const p of photos.slice(0, DEVICE_MAX_PHOTOS)) {
    const { result, log } = await router.call("room_inventory", InferenceMode.ONLY_ON_DEVICE, p.bytes, () => model.generateContent([prompt + DEVICE_NOTE, image(p)]), choose("room_inventory").reason);
    if (!result) {
      lastError = log.error;
      continue;
    }
    try {
      lists.push(JSON.parse(result.response.text()));
    } catch {
      lastError = "Gemini Nano's list wasn't valid JSON";
    }
  }
  if (!lists.length) throw new Error(lastError ?? "Gemini Nano couldn't read the photos");
  return { items: cleanInventory(mergeLists(lists)), where: "device" };
}
