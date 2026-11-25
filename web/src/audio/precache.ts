import { clipUrl, DEMO_MISSION, VISA_MISSION, type Mission } from "../mission/types";
import { clipUrl as interviewClip, LINES } from "../ai/interview";

/** Same cache the service worker serves from (public/sw.js VERSION). */
export const VOICE_CACHE = "fetch-v2";

/** Every recorded clip of a built-in mission: each line, its slow version, the praise and the finale. */
export function missionClips(m: Mission): string[] {
  return [...m.steps.flatMap((s) => [clipUrl(m, s.id), clipUrl(m, `${s.id}-simple`)]), ...m.praise.map((p) => clipUrl(m, p.id)), clipUrl(m, m.finale.id)];
}

export const BUILT_IN_CLIPS = (): string[] => [...missionClips(VISA_MISSION), ...missionClips(DEMO_MISSION), ...LINES.map((l) => interviewClip(l.id))];

/**
 * Save every built-in voice clip for offline play on the first visit, so the German A1 practice, the Spanish
 * demo and the speaking practice work in airplane mode without having been played online first. Quietly
 * skipped offline, without Cache Storage, or when a clip is already saved.
 */
export async function precacheBuiltInVoices(): Promise<number> {
  if (typeof caches === "undefined" || (typeof navigator !== "undefined" && navigator.onLine === false)) return 0;
  const cache = await caches.open(VOICE_CACHE);
  let added = 0;
  for (const url of BUILT_IN_CLIPS()) {
    try {
      if (await cache.match(url)) continue;
      const res = await fetch(url);
      if (res.ok) {
        await cache.put(url, res);
        added++;
      }
    } catch {
      /* one missing clip falls back to the device voice at play time */
    }
  }
  return added;
}
