import { describe, expect, it } from "vitest";
import { dueWords, review, streak, wordsToReuse, type WordState } from "./srs";
import { rungAt, stepOutcome } from "../game/helpLadder";

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 10, 20, 12);

describe("Leitner review", () => {
  it("a first proven word goes to box 2 (due tomorrow)", () => {
    const w = review(undefined, "taza", "es", "proven", T0);
    expect(w).toMatchObject({ box: 2, seen: 1, due: T0 + DAY });
  });

  it("proven moves up to box 5 at most; missed drops to box 1 and is due now", () => {
    let w = review(undefined, "taza", "es", "proven", T0);
    for (let i = 0; i < 6; i++) w = review(w, "taza", "es", "proven", T0);
    expect(w.box).toBe(5);
    w = review(w, "taza", "es", "missed", T0);
    expect(w).toMatchObject({ box: 1, status: "missed", due: T0 });
  });

  it("shaky keeps the box", () => {
    const w = review(review(undefined, "mesa", "es", "proven", T0), "mesa", "es", "shaky", T0);
    expect(w.box).toBe(2);
  });

  it("lists due words weakest first and picks words to reuse, missed first", () => {
    const words: WordState[] = [
      review(undefined, "a", "es", "proven", T0 - 2 * DAY),
      review(undefined, "b", "es", "missed", T0),
      review(undefined, "c", "fr", "missed", T0),
      review(undefined, "d", "es", "shaky", T0 - DAY),
    ];
    expect(dueWords(words, T0, "es").map((w) => w.lemma)).toEqual(["d", "b", "a"]);
    expect(wordsToReuse(words, T0, "es")).toEqual(["b", "d", "a"]);
  });
});

describe("streak", () => {
  it("counts consecutive days ending today or yesterday", () => {
    expect(streak(["2026-11-18", "2026-11-19", "2026-11-20"], "2026-11-20")).toBe(3);
    expect(streak(["2026-11-18", "2026-11-19"], "2026-11-20")).toBe(2);
    expect(streak(["2026-11-17"], "2026-11-20")).toBe(0);
    expect(streak([], "2026-11-20")).toBe(0);
  });
});

describe("help ladder", () => {
  it("climbs at 12 s, 25 s and 40 s", () => {
    expect([0, 11_999, 12_000, 25_000, 39_999, 40_000].map((t) => rungAt(t))).toEqual([0, 0, 1, 2, 2, 3]);
  });

  it("scores by the help actually used", () => {
    expect(stepOutcome({ transcript: false, translation: false })).toBe("proven");
    expect(stepOutcome({ transcript: true, translation: false })).toBe("shaky");
    expect(stepOutcome({ transcript: true, translation: true })).toBe("missed");
  });
});
