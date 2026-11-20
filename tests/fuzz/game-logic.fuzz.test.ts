/**
 * The frame vote, help ladder and spaced repetition under random input sequences.
 */
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { StepVote, type Verdict } from "../../web/src/game/vote";
import { rungAt, stepOutcome, POINTS } from "../../web/src/game/helpLadder";
import { review, dueWords, wordsToReuse, type WordState } from "../../web/src/progress/srs";

const RUNS = { numRuns: 2000 };
const verdictArb: fc.Arbitrary<Verdict | null> = fc.option(fc.record({ done: fc.boolean(), confidence: fc.double({ min: 0, max: 1, noNaN: true }) }), { nil: null });

describe("StepVote (2 of the last 3)", () => {
  it("passes exactly when 2 of the last 3 checks are confident 'done'", () => {
    fc.assert(
      fc.property(fc.array(verdictArb, { minLength: 1, maxLength: 40 }), fc.double({ min: 0.05, max: 0.95, noNaN: true }), (seq, threshold) => {
        const vote = new StepVote(threshold);
        const yes: boolean[] = [];
        for (const v of seq) {
          const s = vote.push(v);
          yes.push(v !== null && v.done && v.confidence >= threshold);
          expect(s.passed).toBe(yes.slice(-3).filter(Boolean).length >= 2);
        }
      }),
      RUNS,
    );
  });

  it("one lucky frame never passes a step, and invalid output never counts", () => {
    const noise = fc.constantFrom<Verdict | null>(null, { done: false, confidence: 1 }, { done: true, confidence: 0.1 });
    fc.assert(
      fc.property(fc.array(noise, { maxLength: 30 }), fc.nat({ max: 30 }), (seq, at) => {
        const vote = new StepVote(0.6);
        const all = [...seq];
        all.splice(Math.min(at, all.length), 0, { done: true, confidence: 0.99 }); // a single confident yes
        expect(all.some((v) => vote.push(v).passed)).toBe(false);
      }),
      RUNS,
    );
  });

  it("flip-flopping (3+ flips) always asks for a cloud tie-break; the final step always does", () => {
    fc.assert(
      fc.property(fc.array(fc.boolean(), { minLength: 1, maxLength: 30 }), (bits) => {
        const vote = new StepVote(0.5);
        bits.forEach((b) => vote.push({ done: b, confidence: 1 }));
        const flips = bits.slice(1).filter((b, i) => b !== bits[i]).length;
        expect(vote.needsTieBreak(false)).toBe(flips >= 3);
        expect(vote.needsTieBreak(true)).toBe(true);
      }),
    );
  });
});

describe("help ladder", () => {
  const ladder = fc
    .tuple(fc.nat({ max: 60_000 }), fc.nat({ max: 60_000 }), fc.nat({ max: 60_000 }))
    .map((t) => [...t].sort((x, y) => x - y))
    .map(([slowMs = 0, transcriptMs = 0, translationMs = 0]) => ({ slowMs, transcriptMs, translationMs }));

  it("help only ever increases with time", () => {
    fc.assert(
      fc.property(ladder, fc.nat({ max: 120_000 }), fc.nat({ max: 120_000 }), (cfg, t1, t2) => {
        const [a, b] = t1 <= t2 ? [t1, t2] : [t2, t1];
        expect(rungAt(a, cfg)).toBeLessThanOrEqual(rungAt(b, cfg));
      }),
      RUNS,
    );
  });

  it("reading more help never earns more points", () => {
    const pts = (transcript: boolean, translation: boolean) => POINTS[stepOutcome({ transcript, translation })];
    expect(pts(false, false)).toBeGreaterThan(pts(true, false));
    expect(pts(true, false)).toBeGreaterThan(pts(true, true));
    expect(pts(false, true)).toBe(pts(true, true));
  });
});

describe("spaced repetition (Leitner)", () => {
  const outcome = fc.constantFrom("proven" as const, "shaky" as const, "missed" as const);

  it("boxes stay in 1..5, due dates never precede the review, and a miss always resets to box 1", () => {
    fc.assert(
      fc.property(fc.array(outcome, { minLength: 1, maxLength: 30 }), fc.integer({ min: 0, max: 2_000_000_000_000 }), (outcomes, start) => {
        let w: WordState | undefined;
        let now = start;
        for (const o of outcomes) {
          const prev: WordState | undefined = w;
          w = review(prev, "zapato", "es", o, now);
          expect(w.box).toBeGreaterThanOrEqual(1);
          expect(w.box).toBeLessThanOrEqual(5);
          expect(w.due).toBeGreaterThanOrEqual(now);
          if (o === "missed") expect(w.box).toBe(1);
          if (o === "proven" && prev) expect(w.box).toBe(Math.min(5, prev.box + 1));
          now += 3_600_000;
        }
        expect(w?.seen).toBe(outcomes.length);
      }),
      RUNS,
    );
  });

  it("missed words always come back first, and only words of the chosen language", () => {
    const word = fc.record({
      lemma: fc.string({ minLength: 1, maxLength: 8 }),
      language: fc.constantFrom("es", "fr"),
      box: fc.constantFrom(1 as const, 2 as const, 3 as const, 4 as const, 5 as const),
      status: outcome,
      seen: fc.nat(),
      lastSeen: fc.nat(),
      due: fc.nat({ max: 1000 }),
    });
    fc.assert(
      fc.property(fc.array(word, { maxLength: 20 }), fc.nat({ max: 1000 }), (words, now) => {
        const picked = wordsToReuse(words, now, "es", 4);
        expect(picked.length).toBeLessThanOrEqual(4);
        const missed = words.filter((w) => w.language === "es" && w.status === "missed").map((w) => w.lemma);
        expect(picked.slice(0, Math.min(4, missed.length))).toEqual(missed.slice(0, 4));
        for (const w of dueWords(words, now, "es")) {
          expect(w.due).toBeLessThanOrEqual(now);
          expect(w.language).toBe("es");
        }
      }),
      RUNS,
    );
  });
});
