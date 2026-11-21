/**
 * The on-device benchmark: a person holds up everyday objects one at a time and confirms each one; that
 * confirmation is the ground truth. Every frame gets one question whose answer is "yes" and one whose
 * answer is "no", asked of Gemini Nano (ONLY_ON_DEVICE) and of Gemini in the cloud (ONLY_IN_CLOUD).
 * Only aggregated numbers are ever shared — never images or individual answers.
 */
export const OBJECTS = ["cup", "book", "shoe", "pen"] as const;
export type BenchObject = (typeof OBJECTS)[number];
export type Engine = "device" | "cloud";

export interface BenchCheck {
  engine: Engine;
  object: BenchObject;
  question: string;
  expected: boolean;
  /** undefined = the call failed or the answer was unusable (counted as "not done", and as a failure). */
  done?: boolean;
  latencyMs: number;
}

export interface EngineSummary {
  n: number;
  correct: number;
  /** Said "done" when the right answer was "no": the error that would let a player skip a step. */
  falseDone: number;
  failed: number;
  medianMs: number;
}

export const question = (o: BenchObject) => `Is the person holding up a ${o}?`;

/** The two questions for a frame where the person holds `held`: it (yes) and the next object (no). */
export function questionsFor(held: BenchObject): { question: string; expected: boolean }[] {
  const other = OBJECTS[(OBJECTS.indexOf(held) + 1) % OBJECTS.length] ?? OBJECTS[0];
  return [
    { question: question(held), expected: true },
    { question: question(other), expected: false },
  ];
}

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  const at = (i: number) => s[i] ?? 0;
  return Math.round(s.length % 2 ? at(m) : (at(m - 1) + at(m)) / 2);
};

export function summarize(checks: BenchCheck[], engine: Engine): EngineSummary {
  const mine = checks.filter((c) => c.engine === engine);
  const answered = mine.filter((c) => c.done !== undefined);
  return {
    n: mine.length,
    // An unusable answer counts as "not done", exactly like the game does.
    correct: mine.filter((c) => (c.done ?? false) === c.expected).length,
    falseDone: mine.filter((c) => c.done === true && !c.expected).length,
    failed: mine.length - answered.length,
    medianMs: median(answered.map((c) => c.latencyMs)),
  };
}

export const percent = (part: number, whole: number) => (whole ? Math.round((100 * part) / whole) : 0);
