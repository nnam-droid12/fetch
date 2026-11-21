import { getGenerativeModel, InferenceMode, type GenerativeModel } from "firebase/ai";
import { ai } from "./models";
import { router, type CallLog } from "./router";
import { choose } from "./situation";
import { cfg } from "../config";
import safety from "../../../shared/safety.json";
import { englishIntrusions } from "../mission/validate";
import { fold, lexicon, offLevelWords, tokens, type Language, type Level } from "../mission/level";

/**
 * "Say what you did" (stage speak_back). After a step passes, the player says in the target language what
 * they just did. A text-only model judges whether it describes the action and suggests a natural version
 * (Gemini Nano where available, the cloud otherwise, a word match when neither is possible).
 * Model proposes, code verifies: the suggestion must be target-language, at level and short.
 */
const LANGUAGE_NAME: Record<Language, string> = { es: "Spanish", fr: "French", de: "German" };

/** The character's question, spoken by the device voice. */
export const ASK: Record<Language, string> = { es: "¿Qué has hecho?", fr: "Qu'est-ce que tu as fait ?", de: "Was hast du gemacht?" };

/** Which steps ask (every Nth step and the last one; 0 = never). */
export function asksAfter(stepIndex: number, total: number, every: number): boolean {
  if (every <= 0) return false;
  return stepIndex === total - 1 || (stepIndex + 1) % every === 0;
}

export interface SpeakBackVerdict {
  /** The sentence describes what the player did. */
  understood: boolean;
  /** A short, natural target-language version (verified in code), if the model gave a usable one. */
  better?: string;
  /** A short English tip. */
  tip?: string;
  /** Where the judgement came from. */
  by: "model" | "word match";
}

const STOP = new Set(["el", "la", "los", "las", "un", "una", "de", "del", "al", "le", "les", "du", "des", "der", "die", "das", "den", "dem", "ein", "eine", "y", "et", "und"]);
const contentWords = (s: string) => tokens(s).map(fold).filter((t) => t.length > 2 && !STOP.has(t));

/** Share of the instruction's content words (stem match) that appear in what the player said. */
export function wordMatch(instruction: string, heard: string): number {
  const want = contentWords(instruction);
  if (!want.length) return 0;
  const got = contentWords(heard);
  const stem = (w: string) => w.slice(0, Math.max(3, w.length - 3));
  return want.filter((w) => got.some((g) => stem(g) === stem(w) || g.startsWith(stem(w)))).length / want.length;
}

export function speakBackPrompt(o: { line: string; lineEn: string; heard: string; language: Language; level: Level }): string {
  return [
    `A ${LANGUAGE_NAME[o.language]} learner (CEFR ${o.level}) was told: "${o.line}" (meaning: "${o.lineEn}"). They did it.`,
    `Then they were asked what they did, and speech recognition heard them say: "${o.heard}".`,
    "Does what they said describe the action they did? Ignore small grammar mistakes and recognition errors.",
    `Give one short, natural ${LANGUAGE_NAME[o.language]} sentence (simple ${o.level} words, past tense, first person) saying what they did, and one short tip in English if their sentence could be better.`,
    'Reply only with JSON: {"understood": boolean, "better": "...", "tip": "..."}',
  ].join("\n");
}

const SCHEMA = {
  type: "object",
  properties: { understood: { type: "boolean" }, better: { type: "string" }, tip: { type: "string" } },
  required: ["understood", "better", "tip"],
};

/** Code verifies the model's suggestion; anything doubtful is dropped (the verdict still stands). */
export function verifyBetter(better: string, o: { language: Language; level: Level; exempt: string[] }): string | undefined {
  const t = better.trim();
  const words = tokens(t);
  if (!words.length || words.length > safety.level_limits[o.level].max_words + 4) return undefined;
  const lex = lexicon(o.language);
  if (englishIntrusions(t, lex, o.exempt).length) return undefined;
  if (offLevelWords(t, lex, safety.level_limits[o.level].lexicon_rank, o.exempt).length > safety.level_limits[o.level].max_off_level + 1) return undefined;
  return t;
}

export function parseSpeakBack(text: string, o: { language: Language; level: Level; exempt: string[] }): Omit<SpeakBackVerdict, "by"> | undefined {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (typeof raw !== "object" || raw === null) return undefined;
  const r = raw as Record<string, unknown>;
  if (typeof r.understood !== "boolean") return undefined;
  const better = typeof r.better === "string" ? verifyBetter(r.better, o) : undefined;
  const tip = typeof r.tip === "string" && r.tip.trim() ? r.tip.trim().slice(0, 140) : undefined;
  return { understood: r.understood, ...(better ? { better } : {}), ...(tip ? { tip } : {}) };
}

const cache = new Map<string, GenerativeModel>();
function model(lang: Language, mode: InferenceMode): GenerativeModel {
  const key = `${lang}|${mode}|${cfg("model_cloud_check")}`;
  let m = cache.get(key);
  if (!m) {
    m = getGenerativeModel(ai, {
      mode,
      onDeviceParams: {
        createOptions: { expectedInputs: [{ type: "text", languages: ["en", lang] }], expectedOutputs: [{ type: "text", languages: ["en", lang] }] },
        promptOptions: { responseConstraint: SCHEMA },
      },
      inCloudParams: { model: cfg("model_cloud_check"), generationConfig: { responseMimeType: "application/json", responseJsonSchema: SCHEMA } },
    });
    cache.set(key, m);
  }
  return m;
}

export async function judgeSpeakBack(o: {
  line: string;
  lineEn: string;
  heard: string;
  language: Language;
  level: Level;
  exempt: string[];
}): Promise<{ verdict: SpeakBackVerdict; log?: CallLog }> {
  const match = wordMatch(o.line, o.heard);
  const byWords: SpeakBackVerdict = { understood: match >= 0.5, by: "word match" };
  if (!o.heard.trim()) return { verdict: { understood: false, by: "word match" } };
  const policy = choose("speak_back");
  if (policy.mode === "skip" || policy.mode === "template") return { verdict: byWords };
  const { result, log } = await router.call("speak_back", policy.mode, 0, () => model(o.language, policy.mode as InferenceMode).generateContent(speakBackPrompt(o)), policy.reason);
  const parsed = result ? parseSpeakBack(result.response.text(), o) : undefined;
  if (!parsed) return { verdict: byWords, log };
  // A model can't call unrelated speech "understood": some of the instruction's words must be there.
  const understood = parsed.understood && match >= 0.25;
  return { verdict: { ...parsed, understood, by: "model" }, log };
}
