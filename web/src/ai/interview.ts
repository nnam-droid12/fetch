import { getGenerativeModel, InferenceMode, type GenerativeModel } from "firebase/ai";
import { ai } from "./models";
import { router, type CallLog } from "./router";
import { choose } from "./situation";
import { verifyBetter } from "./speakBack";
import { cfg } from "../config";
import { fold, tokens } from "../mission/level";
import script from "../../../shared/interview/a1-de.json";

/**
 * Speaking practice on the web: Frau Weber's A1 self-introduction interview, one question at a time
 * (recorded voice), the learner answers out loud. Speech becomes text on the device where Chrome can
 * (otherwise Gemini transcribes it through a server prompt template), and a text-only model judges each
 * answer with the hybrid policy of "speak_back": Gemini Nano on the device when ready, the cloud otherwise,
 * a keyword check when neither is available. Model proposes, code verifies.
 *
 * (Android runs the same interview as a live conversation on the Gemini Live API; in the browser the
 * Live API's WebSocket can't carry the App Check token that this project enforces.)
 */
export const TOPICS = ["name", "age", "country", "home", "languages", "job", "hobby"] as const;
export type Topic = (typeof TOPICS)[number];
export const TOPIC_LABEL: Record<Topic, { de: string; en: string }> = {
  name: { de: "Name", en: "your name" },
  age: { de: "Alter", en: "your age" },
  country: { de: "Land", en: "where you're from" },
  home: { de: "Wohnort", en: "where you live" },
  languages: { de: "Sprachen", en: "languages you speak" },
  job: { de: "Beruf", en: "your job" },
  hobby: { de: "Hobby", en: "your hobby" },
};
export const LINES = script.lines;
export const line = (id: string) => LINES.find((l) => l.id === id) ?? { id, text: "", en: "" };
export const clipUrl = (id: string) => `/interview/${script.id}/${id}.mp3`;

/** Words that show an answer is on topic (folded; prefix match). */
const KEYWORDS: Record<Topic, string[]> = {
  name: ["heisse", "name", "bin"],
  age: ["jahre", "alt"],
  country: ["komme", "aus"],
  home: ["wohne", "lebe", "wohnort"],
  languages: ["spreche", "sprache", "deutsch", "englisch", "franzosisch", "spanisch", "arabisch", "turkisch"],
  job: ["bin", "arbeite", "beruf", "student", "lehrer", "arzt", "koch", "ingenieur"],
  hobby: ["hobby", "gern", "spiele", "lese", "mag", "hore", "koche", "schwimme", "tanze"],
};

/** The cheap check that works with no model at all: an on-topic word and at least two words. */
export function keywordAnswered(topic: Topic, heard: string): boolean {
  const ws = tokens(heard).map(fold);
  return ws.length >= 2 && ws.some((w) => KEYWORDS[topic].some((k) => w.startsWith(k)));
}

/** German words from a model's list: letters only, lower case, unique, at most 12. */
export function cleanWords(words: unknown): string[] {
  if (!Array.isArray(words)) return [];
  // Models sometimes send "Anna." or "Hobby ist Musik." as one item: split on spaces, strip punctuation.
  const parts = words.filter((w): w is string => typeof w === "string").flatMap((w) => w.split(/\s+/));
  const clean = parts.map((w) => w.replace(/^["“„«(]+|[.,!?;:"”»)]+$/gu, "").toLowerCase());
  return [...new Set(clean.filter((w) => /^[\p{L}][\p{L}'-]{0,23}$/u.test(w)))].slice(0, 12);
}

export interface InterviewVerdict {
  answered: boolean;
  fullSentence: boolean;
  words: string[];
  /** A short, correct A1 German answer (verified in code), if the model gave one. */
  better?: string;
  by: "model" | "keywords";
}

export function interviewPrompt(topic: Topic, heard: string): string {
  return [
    `A German learner (CEFR A1) was asked "${line(topic).text}" (${line(topic).en}). Speech recognition heard them answer: "${heard}".`,
    "Did they answer the question in German? Ignore small grammar mistakes and recognition errors.",
    "List the German words they said, say whether it was a full sentence, and give one short, correct A1 German sentence that answers the question with their own information (keep their name, numbers and places).",
    'Reply only with JSON: {"answered": boolean, "full_sentence": boolean, "words": ["..."], "better": "..."}',
  ].join("\n");
}

const SCHEMA = {
  type: "object",
  properties: { answered: { type: "boolean" }, full_sentence: { type: "boolean" }, words: { type: "array", items: { type: "string" } }, better: { type: "string" } },
  required: ["answered", "full_sentence", "words", "better"],
};

export function parseInterview(text: string, _topic: Topic, heard: string): Omit<InterviewVerdict, "by"> | undefined {
  let r: Record<string, unknown>;
  try {
    r = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return undefined;
  }
  if (typeof r !== "object" || r === null || typeof r.answered !== "boolean") return undefined;
  const better = typeof r.better === "string" ? verifyBetter(r.better, { language: "de", level: "A1", exempt: tokens(heard) }) : undefined;
  // The model can't call silence or unrelated speech an answer: some words must have been heard.
  const answered = r.answered && tokens(heard).length >= 2;
  return { answered, fullSentence: answered && r.full_sentence === true, words: cleanWords(r.words), ...(better ? { better } : {}) };
}

const cache = new Map<string, GenerativeModel>();
function model(mode: InferenceMode): GenerativeModel {
  const key = `${mode}|${cfg("model_cloud_check")}`;
  let m = cache.get(key);
  if (!m) {
    m = getGenerativeModel(ai, {
      mode,
      onDeviceParams: {
        createOptions: { expectedInputs: [{ type: "text", languages: ["en", "de"] }], expectedOutputs: [{ type: "text", languages: ["en", "de"] }] },
        promptOptions: { responseConstraint: SCHEMA },
      },
      inCloudParams: { model: cfg("model_cloud_check"), generationConfig: { responseMimeType: "application/json", responseJsonSchema: SCHEMA } },
    });
    cache.set(key, m);
  }
  return m;
}

export async function judgeAnswer(topic: Topic, heard: string): Promise<{ verdict: InterviewVerdict; log?: CallLog }> {
  const byKeywords: InterviewVerdict = { answered: keywordAnswered(topic, heard), fullSentence: tokens(heard).length >= 3, words: cleanWords(tokens(heard)), by: "keywords" };
  if (!heard.trim()) return { verdict: { answered: false, fullSentence: false, words: [], by: "keywords" } };
  const policy = choose("speak_back");
  if (policy.mode === "skip" || policy.mode === "template") return { verdict: byKeywords };
  const { result, log } = await router.call("interview", policy.mode, 0, () => model(policy.mode as InferenceMode).generateContent(interviewPrompt(topic, heard)), policy.reason);
  const parsed = result ? parseInterview(result.response.text(), topic, heard) : undefined;
  return { verdict: parsed ? { ...parsed, by: "model" } : byKeywords, log };
}
