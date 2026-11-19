import { describe, expect, it } from "vitest";
import { encodeWav, parseWav, splitOnSilence, type Pcm } from "./split";

const RATE = 24000;

/** Build PCM from [kind, seconds] pieces: "tone" = speech-like signal, "gap" = silence. */
function pcm(pieces: ["tone" | "gap", number][]): Pcm {
  const out: number[] = [];
  for (const [kind, sec] of pieces) {
    for (let i = 0; i < Math.round(sec * RATE); i++) out.push(kind === "tone" ? Math.round(8000 * Math.sin(i / 7)) : 0);
  }
  return { rate: RATE, samples: Int16Array.from(out) };
}

describe("splitOnSilence", () => {
  it("cuts at the longest pauses, ignoring short pauses inside a line", () => {
    const take = pcm([["gap", 0.3], ["tone", 1.0], ["gap", 0.6], ["tone", 0.5], ["gap", 0.2], ["tone", 0.5], ["gap", 0.6], ["tone", 1.2], ["gap", 0.3]]);
    const r = splitOnSilence(take, [10, 10, 12]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const secs = r.segments.map(([a, b]) => Number(((b - a) / RATE).toFixed(1)));
    expect(secs).toHaveLength(3);
    expect(secs[0]).toBeCloseTo(1.1, 0);
    expect(secs[1]).toBeGreaterThan(1.1); // includes the short internal pause
    expect(secs[2]).toBeCloseTo(1.3, 0);
  });

  it("rejects takes without enough pauses", () => {
    const r = splitOnSilence(pcm([["tone", 2], ["gap", 0.5], ["tone", 2]]), [1, 1, 1]);
    expect(r).toEqual({ ok: false, reason: "found 1 pauses, need 2" });
  });

  it("rejects cuts whose lengths don't match the text", () => {
    const r = splitOnSilence(pcm([["tone", 0.3], ["gap", 0.5], ["tone", 4]]), [40, 2]);
    expect(r.ok).toBe(false);
  });

  it("rejects silence", () => {
    expect(splitOnSilence(pcm([["gap", 1]]), [1])).toEqual({ ok: false, reason: "silent audio" });
  });
});

describe("WAV round trip", () => {
  it("encodes and parses 16-bit mono PCM", () => {
    const samples = Int16Array.from([0, 100, -100, 32767, -32768]);
    const back = parseWav(encodeWav(samples, RATE));
    expect(back.rate).toBe(RATE);
    expect(Array.from(back.samples)).toEqual(Array.from(samples));
  });

  it("rejects non-WAV data", () => {
    expect(() => parseWav(new ArrayBuffer(64))).toThrow("Not a WAV file");
  });
});
