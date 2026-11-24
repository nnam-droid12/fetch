import { getGenerativeModel, getTemplateGenerativeModel, InferenceMode, type GenerativeModel } from "firebase/ai";
import { ai } from "./models";
import { router, type CallLog } from "./router";
import { choose } from "./situation";
import { cfg } from "../config";

/**
 * Speech to text when this device has no on-device recognizer for the language (stage "transcribe").
 * On-device models in Firebase AI Logic don't take audio yet, so this is ONLY_IN_CLOUD: the short
 * recording goes to Gemini through Firebase AI Logic, never to a third-party speech service.
 */
const LANGUAGE_NAME: Record<string, string> = { es: "Spanish", fr: "French", de: "German" };
const SCHEMA = { type: "object", properties: { text: { type: "string" } }, required: ["text"] };

let model: GenerativeModel | undefined;
let modelFor = "";
function cloudModel(): GenerativeModel {
  const name = cfg("model_cloud_check");
  if (!model || modelFor !== name) {
    model = getGenerativeModel(ai, {
      mode: InferenceMode.ONLY_IN_CLOUD,
      inCloudParams: { model: name, generationConfig: { responseMimeType: "application/json", responseJsonSchema: SCHEMA } },
    });
    modelFor = name;
  }
  return model;
}

export const transcribePrompt = (lang: string) =>
  `Transcribe exactly what the speaker says in this ${LANGUAGE_NAME[lang] ?? lang} recording. Do not translate or correct it. If nothing is said, use "". Reply only with JSON: {"text": "..."}`;

export function parseTranscript(text: string): string | undefined {
  try {
    const o = JSON.parse(text) as { text?: unknown };
    return typeof o.text === "string" ? o.text.trim().slice(0, 400) : undefined;
  } catch {
    return undefined;
  }
}

export async function transcribe(wavBase64: string, bytes: number, lang: string): Promise<{ text: string; log?: CallLog; skipped?: string }> {
  const policy = choose("transcribe");
  if (policy.mode !== InferenceMode.ONLY_IN_CLOUD) return { text: "", skipped: policy.reason };
  // Through the server prompt template when Remote Config names one; the inline prompt otherwise.
  const templateId = cfg("transcribe_template_id");
  const { result, log } = templateId
    ? await router.call(
        "transcribe",
        "template",
        bytes,
        () => getTemplateGenerativeModel(ai).generateContent({ templateId, templateVariables: { language_name: LANGUAGE_NAME[lang] ?? lang, mimeType: "audio/wav", audioData: wavBase64 } }),
        policy.reason,
      )
    : await router.call(
        "transcribe",
        InferenceMode.ONLY_IN_CLOUD,
        bytes,
        () => cloudModel().generateContent([transcribePrompt(lang), { type: "inlineData", inlineData: { data: wavBase64, mimeType: "audio/wav" } }]),
        policy.reason,
      );
  return { text: (result && parseTranscript(result.response.text())) ?? "", log };
}
