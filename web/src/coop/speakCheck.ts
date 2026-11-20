import { getGenerativeModel, InferenceMode, type GenerativeModel } from "firebase/ai";
import { ai } from "../ai/models";
import { router, type CallLog } from "../ai/router";
import { cfg } from "../config";
import { fold, tokens } from "../mission/level";
import { choose } from "../ai/situation";

/**
 * Co-op speaking check (stage table: "did the Handler say the right thing?"). Text only, so it runs
 * on-device wherever an on-device model exists — even text-only ones. Model proposes, code verifies.
 */

/** Little words that don't carry the instruction. */
const FILLER = new Set(["el", "la", "los", "las", "un", "una", "de", "del", "a", "al", "y", "le", "les", "du", "des", "et", "der", "die", "das", "den", "dem", "und", "ein", "eine", "por", "favor", "s", "il", "vous", "plait", "bitte", "ahora", "maintenant", "jetzt"]);

const content = (s: string) => tokens(s).map(fold).filter((t) => t.length > 1 && !FILLER.has(t));

/** Share (0..1) of the expected instruction's content words that were heard (prefix match tolerates inflection). */
export function phraseOverlap(expected: string, heard: string): number {
  const want = content(expected);
  if (want.length === 0) return 0;
  const got = content(heard);
  const hit = want.filter((w) => got.some((g) => g === w || (w.length > 4 && g.length > 4 && g.slice(0, w.length - 2) === w.slice(0, w.length - 2))));
  return hit.length / want.length;
}

export interface SpeakVerdict {
  pass: boolean;
  overlap: number;
  model?: { match: boolean; confidence: number; note: string };
  reason: string;
}

/**
 * Pass if almost every content word was said, or if the model judges it the same instruction AND enough
 * real words overlap (a confident model can't pass a sentence that shares nothing with the instruction).
 */
export function verdict(overlap: number, model: SpeakVerdict["model"] | undefined, threshold: number): SpeakVerdict {
  if (overlap >= 0.75) return { pass: true, overlap, model, reason: "said the key words" };
  if (model?.match && model.confidence >= threshold && overlap >= 0.35) return { pass: true, overlap, model, reason: "same instruction, different words" };
  return { pass: false, overlap, model, reason: model?.note || "missing key words" };
}

const SCHEMA = {
  type: "object",
  properties: { match: { type: "boolean" }, confidence: { type: "number" }, note: { type: "string" } },
  required: ["match", "confidence", "note"],
};

const cache = new Map<string, GenerativeModel>();
function speakModel(lang: string, mode: InferenceMode): GenerativeModel {
  const key = `${lang}|${mode}|${cfg("model_cloud_check")}`;
  let m = cache.get(key);
  if (!m) {
    m = getGenerativeModel(ai, {
      mode,
      onDeviceParams: {
        createOptions: { expectedInputs: [{ type: "text", languages: ["en", lang] }], expectedOutputs: [{ type: "text", languages: ["en"] }] },
        promptOptions: { responseConstraint: SCHEMA },
      },
      inCloudParams: { model: cfg("model_cloud_check"), generationConfig: { responseMimeType: "application/json", responseJsonSchema: SCHEMA } },
    });
    cache.set(key, m);
  }
  return m;
}

export function speakPrompt(expected: string, heard: string): string {
  return [
    "A language learner was asked to give their partner this instruction:",
    `"${expected}"`,
    "Speech recognition heard them say:",
    `"${heard}"`,
    "Would the partner understand the same instruction? Ignore small grammar mistakes, accents and recognition errors.",
    'Reply only with JSON: {"match": boolean, "confidence": number from 0 to 1, "note": if not a match, what was missing in a few English words, otherwise ""}.',
  ].join("\n");
}

export async function checkSpoken(expected: string, heard: string, lang: string): Promise<{ verdict: SpeakVerdict; log?: CallLog }> {
  const overlap = phraseOverlap(expected, heard);
  // Clear cases need no model call at all.
  if (overlap >= 0.75 || overlap === 0) return { verdict: verdict(overlap, undefined, cfg("check_confidence_threshold")) };
  // Hybrid policy: on-device if ready, else cloud, else decide on the word match alone.
  const policy = choose("speak_check");
  if (policy.mode === "skip" || policy.mode === "template") return { verdict: verdict(overlap, undefined, cfg("check_confidence_threshold")) };
  const model = speakModel(lang, policy.mode);
  const { result, log } = await router.call("speak_check", policy.mode, 0, () => model.generateContent(speakPrompt(expected, heard)), policy.reason);
  let parsed: SpeakVerdict["model"];
  try {
    const o = JSON.parse(result?.response.text() ?? "") as Record<string, unknown>;
    if (typeof o.match === "boolean" && typeof o.confidence === "number") {
      parsed = { match: o.match, confidence: Math.min(1, Math.max(0, o.confidence)), note: typeof o.note === "string" ? o.note.slice(0, 120) : "" };
    }
  } catch {
    /* invalid output: decide on overlap alone */
  }
  return { verdict: verdict(overlap, parsed, cfg("check_confidence_threshold")), log };
}
