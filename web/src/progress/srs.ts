import type { Outcome } from "../game/helpLadder";

/**
 * Leitner spaced repetition (brief §4.4.8): 5 boxes. Proven → up a box, shaky → stays (at least box 1),
 * missed → back to box 1. A word is due again after its box's interval.
 */
export const BOX_DAYS = [0, 1, 3, 7, 14] as const;
const DAY = 86_400_000;

export interface WordState {
  lemma: string;
  language: string;
  box: 1 | 2 | 3 | 4 | 5;
  status: Outcome;
  seen: number;
  lastSeen: number;
  due: number;
  /** English meaning, when known (from the mission line it appeared in). */
  gloss?: string;
}

export function review(prev: WordState | undefined, lemma: string, language: string, outcome: Outcome, now: number, gloss?: string): WordState {
  const box = (() => {
    const b = prev?.box ?? 1;
    if (outcome === "proven") return Math.min(5, prev ? b + 1 : 2);
    if (outcome === "shaky") return Math.max(1, b);
    return 1;
  })() as WordState["box"];
  return {
    lemma,
    language,
    box,
    status: outcome,
    seen: (prev?.seen ?? 0) + 1,
    lastSeen: now,
    due: now + (BOX_DAYS[box - 1] ?? 0) * DAY,
    gloss: gloss ?? prev?.gloss,
  };
}

/** Words due for review, most overdue and weakest first. */
export function dueWords(words: WordState[], now: number, language?: string): WordState[] {
  return words
    .filter((w) => w.due <= now && (!language || w.language === language))
    .sort((a, b) => a.box - b.box || a.due - b.due);
}

/** Words to bring back in the next mission: missed first, then shaky/due ones. */
export function wordsToReuse(words: WordState[], now: number, language: string, max = 4): string[] {
  const missed = words.filter((w) => w.language === language && w.status === "missed");
  const due = dueWords(words, now, language).filter((w) => w.status !== "missed");
  return [...missed, ...due].slice(0, max).map((w) => w.lemma);
}

/** Calendar-day streak: consecutive local days with at least one finished mission, ending today or yesterday. */
export function streak(playDays: string[], today: string): number {
  const days = new Set(playDays);
  const d = new Date(`${today}T12:00:00`);
  if (!days.has(today)) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days.has(localDay(d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

export function localDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
