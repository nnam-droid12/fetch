import fs from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("../ai/models", () => ({ ai: {} }));
vi.mock("../ai/situation", () => ({ choose: () => ({ mode: "skip", reason: "" }) }));
vi.mock("../config", async () => {
  const { DEFAULTS } = await import("../configDefaults");
  return { cfg: (k: keyof typeof DEFAULTS) => DEFAULTS[k] };
});
const { BUILT_IN_CLIPS, VOICE_CACHE } = await import("./precache");

describe("offline voices for built-in missions", () => {
  it("lists every built-in clip, and each one exists in the build", () => {
    const clips = BUILT_IN_CLIPS();
    expect(clips).toContain("/missions/visa-a1-de/s4.mp3");
    expect(clips).toContain("/missions/visa-a1-de/s4-simple.mp3");
    expect(clips).toContain("/interview/interview-a1-de/name.mp3");
    for (const c of clips) expect(fs.existsSync(new URL(`../../public${c}`, import.meta.url)), c).toBe(true);
  });

  it("uses the service worker's cache, and the service worker caches those folders", () => {
    const sw = fs.readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8");
    expect(sw).toContain(`const VERSION = "${VOICE_CACHE}"`);
    expect(sw).toMatch(/missions\|interview/);
  });
});
