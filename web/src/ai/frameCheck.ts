/** Structured result the checker asks the model for. Validated in code: model proposes, code verifies. */
export interface CupCheck {
  cup: boolean;
  confidence: number;
  seen: string;
}

/** JSON schema shared by the on-device responseConstraint and the cloud response schema. */
export const CUP_CHECK_JSON_SCHEMA = {
  type: "object",
  properties: {
    cup: { type: "boolean" },
    confidence: { type: "number" },
    seen: { type: "string" },
  },
  required: ["cup", "confidence", "seen"],
};

export const CUP_PROMPT =
  'Is there a cup in this image? Reply only with JSON: {"cup": boolean, "confidence": number from 0 to 1, "seen": short description of what you see}.';

export type ParseResult = { ok: true; value: CupCheck } | { ok: false; error: string };

const FENCE = /^`{3}(?:json)?\s*|\s*`{3}$/gi;

/** Parse model text into a CupCheck. Invalid output is an error, never a silent "yes". */
export function parseCupCheck(text: string): ParseResult {
  const trimmed = text.trim().replace(FENCE, "");
  let raw: unknown;
  try {
    raw = JSON.parse(trimmed);
  } catch {
    return { ok: false, error: "Model output was not valid JSON" };
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { ok: false, error: "Expected a JSON object" };
  }
  const o = raw as Record<string, unknown>;
  if (typeof o.cup !== "boolean") return { ok: false, error: "`cup` must be a boolean" };
  if (typeof o.confidence !== "number" || Number.isNaN(o.confidence)) {
    return { ok: false, error: "`confidence` must be a number" };
  }
  const confidence = Math.min(1, Math.max(0, o.confidence));
  const seen = typeof o.seen === "string" ? o.seen.slice(0, 200) : "";
  return { ok: true, value: { cup: o.cup, confidence, seen } };
}
