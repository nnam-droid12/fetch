import type { Mission } from "../mission/types";
import { PACK_CACHE, packBase } from "./voice";

/**
 * Offline mission packs: the mission JSON in localStorage, its audio in Cache Storage.
 * Once saved, a mission plays with no network (frame checks on-device where supported).
 */
const KEY = "fetch.packs.v1";

export interface SavedMission {
  mission: Mission;
  savedAt: number;
  voiced: boolean;
  usedFallback: boolean;
}

function read(): SavedMission[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as SavedMission[]) : [];
  } catch {
    return [];
  }
}

export function listPacks(): SavedMission[] {
  return read().sort((a, b) => b.savedAt - a.savedAt);
}

export function savePack(mission: Mission, opts: { voiced: boolean; usedFallback: boolean }): Mission {
  const m: Mission = opts.voiced ? { ...mission, audio: { base: packBase(mission.id), ext: ".wav" } } : mission;
  const rest = read().filter((p) => p.mission.id !== m.id);
  try {
    localStorage.setItem(KEY, JSON.stringify([{ mission: m, savedAt: Date.now(), ...opts }, ...rest].slice(0, 20)));
  } catch {
    /* storage full or blocked: the mission still plays this session */
  }
  return m;
}

export async function removePack(id: string): Promise<void> {
  localStorage.setItem(KEY, JSON.stringify(read().filter((p) => p.mission.id !== id)));
  try {
    const cache = await caches.open(PACK_CACHE);
    for (const req of await cache.keys()) if (new URL(req.url).pathname.startsWith(packBase(id))) await cache.delete(req);
  } catch {
    /* Cache Storage unavailable */
  }
}
