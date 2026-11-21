import { getGenerativeModel, InferenceMode, type GenerativeModel } from "firebase/ai";
import { ai } from "./models";
import { router, type CallLog } from "./router";
import { choose } from "./situation";
import { cfg } from "../config";
import safety from "../../../shared/safety.json";
import { englishIntrusions } from "../mission/validate";
import { fold, lexicon, offLevelWords, tokens, type Language, type Level } from "../mission/level";

/**
 * Coach's debrief on the scorecard (stage "debrief"). PREFER_IN_CLOUD: the writing quality matters more
 * than speed and the input is only a word list, so the cloud writes it, and Gemini Nano does when the
 * network is gone. Model proposes, code verifies: the practice sentence must be target-language, at
 * level and use one of the player's words; focus words must come from this mission.
 */
const LANGUAGE_NAME: Record<Language, string> = { es: "Spanish", fr: "French", de: "German" };

export interface DebriefInput {
  title: string;
  language: Language;
  level: Level;
  words: { lemma: string; outcome: "proven" | "shaky" | "missed"; gloss: string }[];
}

export interface Debrief {
  summary: string;
  /** One short target-language sentence that reuses a word to practise (verified), and its meaning. */
  practice?: { line: string; en: string };
  focus: string[];
}

export function debriefPrompt(o: DebriefInput): string {
  const list = (k: string) => o.words.filter((w) => w.outcome === k).map((w) => w.lemma).join(", ") || "none";
  return [
    `A ${LANGUAGE_NAME[o.language]} learner (CEFR ${o.level}) just finished a listening mission called "${o.title}", acting out spoken instructions.`,
    `Understood straight away: ${list("proven")}. Needed to read the words: ${list("shaky")}. Needed the English: ${list("missed")}.`,
    "Write a short, warm, specific debrief in English (at most 2 sentences) that mentions what went well and what to practise.",
    `Then one short ${LANGUAGE_NAME[o.language]} sentence (simple ${o.level} words) that uses one of the words to practise, with its English meaning.`,
    "Finally list up to 3 of the words above to focus on next time.",
    'Reply only with JSON: {"summary": "...", "practice": "...", "practice_en": "...", "focus": ["..."]}',
  ].join("\n");
}

export function parseDebrief(text: string, o: DebriefInput): Debrief | undefined {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (typeof raw !== "object" || raw === null) return undefined;
  const r = raw as Record<string, unknown>;
  if (typeof r.summary !== "string" || !r.summary.trim()) return undefined;
  const lemmas = o.words.map((w) => w.lemma);
  const focus = (Array.isArray(r.focus) ? r.focus : [])
    .filter((f): f is string => typeof f === "string")
    .map((f) => f.trim().toLowerCase())
    .filter((f) => lemmas.some((l) => fold(l) === fold(f)))
    .slice(0, 3);
  const debrief: Debrief = { summary: r.summary.trim().slice(0, 320), focus };
  const line = typeof r.practice === "string" ? r.practice.trim() : "";
  const en = typeof r.practice_en === "string" ? r.practice_en.trim().slice(0, 160) : "";
  if (line && en && practiceOk(line, o)) debrief.practice = { line, en };
  return debrief;
}

function practiceOk(line: string, o: DebriefInput): boolean {
  const words = tokens(line);
  const lim = safety.level_limits[o.level];
  if (!words.length || words.length > lim.max_words + 4) return false;
  const lex = lexicon(o.language);
  const exempt = o.words.map((w) => w.lemma);
  if (englishIntrusions(line, lex, exempt).length) return false;
  if (offLevelWords(line, lex, lim.lexicon_rank, exempt).length > lim.max_off_level + 1) return false;
  const folded = fold(line);
  return o.words.some((w) => folded.includes(fold(w.lemma).slice(0, Math.max(3, fold(w.lemma).length - 2))));
}

const SCHEMA = {
  type: "object",
  properties: { summary: { type: "string" }, practice: { type: "string" }, practice_en: { type: "string" }, focus: { type: "array", items: { type: "string" } } },
  required: ["summary", "practice", "practice_en", "focus"],
};

const cache = new Map<string, GenerativeModel>();
function model(lang: Language, mode: InferenceMode): GenerativeModel {
  const key = `${lang}|${mode}|${cfg("model_cloud_check")}`;
  let m = cache.get(key);
  if (!m) {
    m = getGenerativeModel(ai, {
      mode,
      onDeviceParams: {
        createOptions: { expectedInputs: [{ type: "text", languages: ["en"] }], expectedOutputs: [{ type: "text", languages: ["en", lang] }] },
        promptOptions: { responseConstraint: SCHEMA },
      },
      inCloudParams: { model: cfg("model_cloud_check"), generationConfig: { responseMimeType: "application/json", responseJsonSchema: SCHEMA } },
    });
    cache.set(key, m);
  }
  return m;
}

export async function writeDebrief(o: DebriefInput): Promise<{ debrief?: Debrief; log?: CallLog; skipped?: string }> {
  if (!o.words.length) return { skipped: "no words this mission" };
  const policy = choose("debrief");
  if (policy.mode === "skip" || policy.mode === "template") return { skipped: policy.reason };
  const mode = policy.mode;
  const { result, log } = await router.call("debrief", mode, 0, () => model(o.language, mode).generateContent(debriefPrompt(o)), policy.reason);
  const debrief = result ? parseDebrief(result.response.text(), o) : undefined;
  return debrief ? { debrief, log } : { log, skipped: log.error ?? "unusable debrief" };
}
