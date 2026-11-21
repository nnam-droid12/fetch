import { getGenerativeModel, InferenceMode, InferenceSource, type GenerativeModel } from "firebase/ai";
import { ai } from "./models";
import { router, type CallLog } from "./router";
import { choose } from "./situation";
import { cfg } from "../config";
import safety from "../../../shared/safety.json";
import { englishIntrusions, forbiddenActions, isDeniedObject } from "../mission/validate";
import { lexicon, tokens, type Language, type Level } from "../mission/level";
import type { Frame } from "./checkFrame";

/**
 * Point and learn (stage "name_object"): hold up any everyday object; a model names it in the target
 * language and writes one short command with it, which the camera checker then verifies. A camera stage:
 * PREFER_ON_DEVICE (Gemini Nano), the cloud when Nano can't, ONLY_ON_DEVICE in private camera mode.
 * Model proposes, code verifies: unsafe objects are refused, and the name, command and check are checked.
 */
const LANGUAGE_NAME: Record<Language, string> = { es: "Spanish", fr: "French", de: "German" };

export interface Named {
  objectEn: string;
  /** The word to learn, with its article ("la taza"). */
  word: string;
  command: string;
  commandEn: string;
  visualCheck: string;
}

export type NameResult = { named: Named } | { refused: string } | { unsure: string };

export function nameObjectPrompt(language: Language, level: Level): string {
  return [
    "The person in this photo is holding up or pointing at one everyday object.",
    `Name that object for a ${LANGUAGE_NAME[language]} learner (CEFR ${level}).`,
    `Then write one short, simple ${LANGUAGE_NAME[language]} command that uses it (lift it, show it to the camera, touch it, or put it down), its English meaning, and an English yes/no question a camera could answer once the command is done.`,
    "If you can't tell which object it is, use confidence below 0.5.",
    'Reply only with JSON: {"object_en": "cup", "word": "la taza", "command": "Levanta la taza.", "command_en": "Lift the cup.", "visual_check": "Is the person lifting a cup?", "confidence": 0.9}',
  ].join("\n");
}

export function parseNamed(text: string, language: Language, level: Level): NameResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { unsure: "I couldn't read the answer. Try again." };
  }
  const r = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const str = (k: string) => (typeof r[k] === "string" ? (r[k] as string).trim() : "");
  const n: Named = { objectEn: str("object_en").toLowerCase(), word: str("word"), command: str("command"), commandEn: str("command_en"), visualCheck: str("visual_check") };
  const confidence = typeof r.confidence === "number" ? r.confidence : 0;
  if (!n.objectEn || !n.word) return { unsure: "I can't tell what that is. Hold it closer, in good light." };
  if (isDeniedObject(n.objectEn) || isDeniedObject(n.commandEn)) return { refused: `That's not something we play with (${n.objectEn}). Try something everyday, like a cup or a book.` };
  if (confidence < 0.5) return { unsure: "I'm not sure what that is. Hold it closer, in good light." };
  const lex = lexicon(language);
  const exempt = tokens(n.word);
  if (tokens(n.word).length > 4 || englishIntrusions(n.word, lex, []).length) return { unsure: "That name didn't look right. Try again." };
  if (!n.command || tokens(n.command).length > safety.level_limits[level].max_words || englishIntrusions(n.command, lex, exempt).length)
    return { unsure: "That command didn't look right. Try again." };
  if (forbiddenActions(`${n.commandEn} ${n.visualCheck}`).length) return { refused: "Let's pick a calmer action. Try again." };
  const head = n.objectEn.split(/\s+/).at(-1) ?? n.objectEn;
  if (!n.visualCheck.endsWith("?") || !n.visualCheck.toLowerCase().includes(head)) return { unsure: "I couldn't make a check for that. Try again." };
  return { named: n };
}

const SCHEMA = {
  type: "object",
  properties: {
    object_en: { type: "string" },
    word: { type: "string" },
    command: { type: "string" },
    command_en: { type: "string" },
    visual_check: { type: "string" },
    confidence: { type: "number" },
  },
  required: ["object_en", "word", "command", "command_en", "visual_check", "confidence"],
};

const cache = new Map<string, GenerativeModel>();
function model(lang: Language, mode: InferenceMode): GenerativeModel {
  const key = `${lang}|${mode}|${cfg("model_cloud_check")}`;
  let m = cache.get(key);
  if (!m) {
    m = getGenerativeModel(ai, {
      mode,
      onDeviceParams: {
        createOptions: { expectedInputs: [{ type: "text", languages: ["en"] }, { type: "image" }], expectedOutputs: [{ type: "text", languages: ["en", lang] }] },
        promptOptions: { responseConstraint: SCHEMA },
      },
      inCloudParams: { model: cfg("model_cloud_check"), generationConfig: { responseMimeType: "application/json", responseJsonSchema: SCHEMA } },
    });
    cache.set(key, m);
  }
  return m;
}

export async function nameObject(frame: Frame, language: Language, level: Level): Promise<{ result: NameResult; log?: CallLog }> {
  const policy = choose("name_object");
  if (policy.mode === "skip" || policy.mode === "template") return { result: { unsure: `Can't look right now: ${policy.reason}.` } };
  const ask = (mode: InferenceMode, reason: string) =>
    router.call(
      "name_object",
      mode,
      frame.bytes,
      () => model(language, mode).generateContent([nameObjectPrompt(language, level), { type: "inlineData", inlineData: { data: frame.base64, mimeType: "image/jpeg" } }]),
      reason,
    );
  let { result, log } = await ask(policy.mode, policy.reason);
  let named = result ? parseNamed(result.response.text(), language, level) : undefined;
  // Unusable on-device output: ask the cloud once, unless the player chose on-device only.
  const unusable = !result || (named !== undefined && "unsure" in named && log.ranOn === InferenceSource.ON_DEVICE);
  if (unusable && policy.mode === InferenceMode.PREFER_ON_DEVICE) {
    ({ result, log } = await ask(InferenceMode.ONLY_IN_CLOUD, "the on-device answer was unusable: asked the cloud once"));
    named = result ? parseNamed(result.response.text(), language, level) : undefined;
  }
  return { result: named ?? { unsure: "The AI didn't answer. Try again." }, log };
}
