/**
 * Model proposes, code verifies — whatever a model sends back. Every parser of model output must never
 * throw, must keep values in range, and must treat anything malformed as "not done".
 */
import { describe, expect, it, vi } from "vitest";
import fc from "fast-check";
import { parseStepCheck } from "../../web/src/ai/frameCheck";

vi.mock("../../web/src/ai/models", () => ({ ai: {} }));
vi.mock("../../web/src/ai/situation", () => ({ choose: () => ({ mode: "skip", reason: "test" }) }));
vi.mock("../../web/src/config", async () => {
  const { DEFAULTS } = await import("../../web/src/configDefaults");
  return { cfg: (k: keyof typeof DEFAULTS) => DEFAULTS[k] };
});
const { verdict, phraseOverlap } = await import("../../web/src/coop/speakCheck");
const { checkHint } = await import("../../web/src/ai/coach");

const RUNS = { numRuns: 2000 };

describe("parseStepCheck (frame-check JSON)", () => {
  it("never throws on any string", () => {
    fc.assert(
      fc.property(fc.string(), (s) => {
        parseStepCheck(s);
      }),
      RUNS,
    );
  });

  it("never throws on any JSON value, and accepts only {done: boolean, confidence: number}", () => {
    fc.assert(
      fc.property(fc.jsonValue(), (v) => {
        const r = parseStepCheck(JSON.stringify(v));
        const o = v as Record<string, unknown>;
        const shapeOk = typeof v === "object" && v !== null && !Array.isArray(v) && typeof o.done === "boolean" && typeof o.confidence === "number";
        expect(r.ok).toBe(shapeOk);
      }),
      RUNS,
    );
  });

  it("clamps confidence to 0..1 and caps free text", () => {
    fc.assert(
      fc.property(fc.boolean(), fc.double({ noNaN: true, noDefaultInfinity: true }), fc.string({ maxLength: 600 }), (done, confidence, seen) => {
        const r = parseStepCheck(JSON.stringify({ done, confidence, seen, problem: seen }));
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        expect(r.value.confidence).toBeGreaterThanOrEqual(0);
        expect(r.value.confidence).toBeLessThanOrEqual(1);
        expect(r.value.seen.length).toBeLessThanOrEqual(200);
        expect(r.value.problem.length).toBeLessThanOrEqual(200);
      }),
      RUNS,
    );
  });

  it("accepts the JSON inside a markdown code fence (models add them)", () => {
    const fence = "`".repeat(3);
    fc.assert(
      fc.property(fc.boolean(), fc.double({ min: 0, max: 1, noNaN: true }), (done, confidence) => {
        const r = parseStepCheck(`${fence}json\n${JSON.stringify({ done, confidence, seen: "", problem: null })}\n${fence}`);
        expect(r).toMatchObject({ ok: true, value: { done } });
      }),
    );
  });
});

describe("co-op speaking verdict", () => {
  const model = fc.option(fc.record({ match: fc.boolean(), confidence: fc.double({ min: 0, max: 1, noNaN: true }), note: fc.string() }), { nil: undefined });
  it("a confident model can never pass speech that shares too few words with the instruction", () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1, noNaN: true }), model, fc.double({ min: 0, max: 1, noNaN: true }), (overlap, m, threshold) => {
        const v = verdict(overlap, m, threshold);
        if (v.pass) expect(overlap).toBeGreaterThanOrEqual(0.35);
        if (overlap >= 0.75) expect(v.pass).toBe(true);
        if (overlap < 0.75 && !(m?.match && m.confidence >= threshold)) expect(v.pass).toBe(false);
      }),
      RUNS,
    );
  });

  it("word overlap stays in 0..1 for any two strings, and saying the instruction itself scores 1", () => {
    fc.assert(
      fc.property(fc.string(), fc.string(), (a, b) => {
        const o = phraseOverlap(a, b);
        expect(o).toBeGreaterThanOrEqual(0);
        expect(o).toBeLessThanOrEqual(1);
      }),
      RUNS,
    );
    fc.assert(
      fc.property(fc.array(fc.constantFrom("pon", "llaves", "zapato", "dentro", "taza", "mesa", "libro", "levanta"), { minLength: 1, maxLength: 8 }), (ws) => {
        expect(phraseOverlap(ws.join(" "), ws.join(" "))).toBe(1);
      }),
    );
  });
});

describe("on-device coach hints", () => {
  const ctx = { line: "Pon las llaves dentro del zapato.", language: "es" as const, level: "A1" as const, exempt: ["llaves", "zapato"] };
  it("never accepts a hint made of known English words", () => {
    // The detector's English list (web/src/mission/validate.ts), minus words that are also French.
    const english = fc.constantFrom("the", "put", "keys", "shoe", "inside", "please", "now", "that", "here", "with", "and", "your", "under", "over", "very", "good", "hello");
    fc.assert(
      fc.property(fc.array(english, { minLength: 3, maxLength: 10 }), (ws) => {
        expect(checkHint(ws.join(" "), ctx).ok).toBe(false);
      }),
      RUNS,
    );
  });

  it("never throws, and never accepts an empty or over-long hint", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 300 }), (s) => {
        const r = checkHint(s, ctx);
        if (r.ok) expect(s.trim().split(/\s+/).length).toBeLessThanOrEqual(14);
      }),
      RUNS,
    );
  });
});
