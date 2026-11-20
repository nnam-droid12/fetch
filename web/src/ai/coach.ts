import { getGenerativeModel, InferenceMode, type GenerativeModel } from "firebase/ai";
import { ai } from "./models";
import { router, type CallLog } from "./router";
import { choose } from "./situation";
import safety from "../../../shared/safety.json";
import { englishIntrusions } from "../mission/validate";
import { lexicon, offLevelWords, tokens, fold, type Language, type Level } from "../mission/level";

/**
 * On-device feedback coach (stage table: "instant feedback text, hints"). When the camera says "not yet",
 * Gemini Nano writes one short hint in the target language at the learner's level — free, private, offline.
 * The hybrid policy only runs it on the device (never spends a cloud call on it); code verifies every hint.
 */
const LANGUAGE_NAME: Record<Language, string> = { es: "Spanish", fr: "French", de: "German" };
const MAX_WORDS = 10;

export function coachPrompt(o: { line: string; problem: string; seen: string; language: Language; level: Level }): string {
  return [
    `A ${LANGUAGE_NAME[o.language]} learner (CEFR ${o.level}) heard this instruction and is trying to do it on camera: "${o.line}".`,
    `The camera check says it isn't done yet: ${o.problem || "not done"}. It sees: ${o.seen || "unclear"}.`,
    `Write ONE short, warm hint in ${LANGUAGE_NAME[o.language]} only (at most ${MAX_WORDS} words, simple ${o.level} words) that helps them fix it.`,
    "Do not repeat the instruction word for word and do not use English.",
    'Reply only with JSON: {"hint": "..."}',
  ].join("\n");
}

const share = (a: string, b: string) => {
  const A = new Set(tokens(a).map(fold));
  const B = tokens(b).map(fold);
  return B.length ? B.filter((t) => A.has(t)).length / B.length : 0;
};

/** Code verifies the hint: short, in the target language, at level, and not the instruction itself. */
export function checkHint(hint: string, o: { line: string; language: Language; level: Level; exempt: string[] }): { ok: true } | { ok: false; why: string } {
  const words = tokens(hint);
  if (words.length === 0) return { ok: false, why: "empty" };
  if (words.length > MAX_WORDS + 2) return { ok: false, why: "too long" };
  const lex = lexicon(o.language);
  if (englishIntrusions(hint, lex, o.exempt).length) return { ok: false, why: "English mixed in" };
  const lim = safety.level_limits[o.level];
  if (offLevelWords(hint, lex, lim.lexicon_rank, o.exempt).length > lim.max_off_level + 1) return { ok: false, why: "above level" };
  if (share(o.line, hint) > 0.7 && words.length >= 3) return { ok: false, why: "gives the instruction away" };
  return { ok: true };
}

const SCHEMA = { type: "object", properties: { hint: { type: "string" } }, required: ["hint"] };
const cache = new Map<string, GenerativeModel>();
function coachModel(language: Language): GenerativeModel {
  let m = cache.get(language);
  if (!m) {
    m = getGenerativeModel(ai, {
      mode: InferenceMode.ONLY_ON_DEVICE,
      onDeviceParams: {
        createOptions: { expectedInputs: [{ type: "text", languages: ["en", language] }], expectedOutputs: [{ type: "text", languages: [language] }] },
        promptOptions: { responseConstraint: SCHEMA },
      },
    });
    cache.set(language, m);
  }
  return m;
}

export interface CoachResult {
  hint?: string;
  /** Why no hint was produced (policy skip, model error, failed code check). */
  skipped?: string;
  log?: CallLog;
}

export async function coach(o: { line: string; problem: string; seen: string; language: Language; level: Level; exempt: string[] }): Promise<CoachResult> {
  const policy = choose("feedback");
  if (policy.mode !== InferenceMode.ONLY_ON_DEVICE) return { skipped: policy.reason };
  const model = coachModel(o.language);
  const { result, log } = await router.call("feedback", InferenceMode.ONLY_ON_DEVICE, 0, () => model.generateContent(coachPrompt(o)));
  if (!result) return { skipped: log.error ?? "model unavailable", log };
  let hint: string;
  try {
    hint = String((JSON.parse(result.response.text()) as { hint?: unknown }).hint ?? "").trim();
  } catch {
    return { skipped: "invalid JSON", log };
  }
  const verdict = checkHint(hint, o);
  return verdict.ok ? { hint, log } : { skipped: `hint rejected: ${verdict.why}`, log };
}
