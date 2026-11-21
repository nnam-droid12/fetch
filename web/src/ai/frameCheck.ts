/**
 * The frame check: one camera frame + one yes/no visual question → structured JSON.
 * Validated in code: model proposes, code verifies. Invalid output is never treated as "done".
 */
export interface StepCheck {
  done: boolean;
  confidence: number;
  /** What the model says it sees (short). */
  seen: string;
  /** If not done: what differs from the request, else "". Drives gentle feedback. */
  problem: string;
}

/** JSON schema shared by the on-device responseConstraint and the cloud response schema. */
export const STEP_CHECK_JSON_SCHEMA = {
  type: "object",
  properties: {
    done: { type: "boolean" },
    confidence: { type: "number" },
    seen: { type: "string" },
    problem: { type: "string" },
  },
  required: ["done", "confidence", "seen", "problem"],
};

/**
 * The short form: just the verdict. Measured on a CPU-only laptop it cut an on-device check from 31.6 s to
 * 22.7 s (eval/results/speedlab-2026-11-21.json), so devices measured as slow ask for this.
 */
export const STEP_CHECK_SHORT_SCHEMA = {
  type: "object",
  properties: { done: { type: "boolean" }, confidence: { type: "number" } },
  required: ["done", "confidence"],
};

export function checkPromptShort(question: string): string {
  return [
    "You are checking one camera frame for a language-learning game.",
    `Question: ${question}`,
    'Answer "done": true only if the answer is clearly yes in this image.',
    'Reply only with JSON: {"done": boolean, "confidence": number from 0 to 1}.',
  ].join("\n");
}

export function checkPrompt(question: string): string {
  return [
    "You are checking one camera frame for a language-learning game.",
    `Question: ${question}`,
    'Answer "done": true only if the answer is clearly yes in this image.',
    'Reply only with JSON: {"done": boolean, "confidence": number from 0 to 1, "seen": what you see in a few words, "problem": if not done, what is different from the question in a few words, otherwise ""}.',
  ].join("\n");
}

export type ParseResult = { ok: true; value: StepCheck } | { ok: false; error: string };

const FENCE = /^`{3}(?:json)?\s*|\s*`{3}$/gi;

export function parseStepCheck(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text.trim().replace(FENCE, ""));
  } catch {
    return { ok: false, error: "Model output was not valid JSON" };
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { ok: false, error: "Expected a JSON object" };
  }
  const o = raw as Record<string, unknown>;
  if (typeof o.done !== "boolean") return { ok: false, error: "`done` must be a boolean" };
  if (typeof o.confidence !== "number" || Number.isNaN(o.confidence)) {
    return { ok: false, error: "`confidence` must be a number" };
  }
  return {
    ok: true,
    value: {
      done: o.done,
      confidence: Math.min(1, Math.max(0, o.confidence)),
      seen: typeof o.seen === "string" ? o.seen.slice(0, 200) : "",
      problem: typeof o.problem === "string" ? o.problem.slice(0, 200) : "",
    },
  };
}
