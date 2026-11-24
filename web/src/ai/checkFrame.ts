import { getTemplateGenerativeModel } from "firebase/ai";
import { ai, frameCheckModel } from "./models";
import { checkPrompt, checkPromptShort, parseStepCheck, type ParseResult } from "./frameCheck";
import { nanoMedianMs } from "./policy";
import { cfg } from "../config";
import { router, type CallLog } from "./router";
import type { InferenceMode } from "firebase/ai";

export interface Frame {
  base64: string;
  bytes: number;
}

/**
 * Short answers when the check may run on a device measured as slow (private mode, offline): the
 * seen/problem text cost ~9 s per check on our CPU-only laptop. Fast devices and the cloud keep the full
 * answer, which drives the hints.
 */
export const wantShortAnswer = (mode: InferenceMode, medianMs = nanoMedianMs(), slowMs = cfg("device_slow_ms")) =>
  mode !== "only_in_cloud" && (medianMs ?? 0) > slowMs;

/** One frame check through the router. Never throws: failures come back in the log. */
export async function checkFrame(
  stage: string,
  mode: InferenceMode,
  question: string,
  frame: Frame,
  reason?: string,
): Promise<{ log: CallLog; parsed?: ParseResult }> {
  // The cloud double-check runs through a server prompt template (prompt kept on the server, changeable
  // without a release); an empty template id in Remote Config falls back to the inline prompt.
  const templateId = cfg("tiebreak_template_id");
  if (stage === "tie_break" && mode === "only_in_cloud" && templateId) {
    const { result, log } = await router.call(stage, "template", frame.bytes, () =>
      getTemplateGenerativeModel(ai).generateContent({ templateId, templateVariables: { question, mimeType: "image/jpeg", imageData: frame.base64 } }),
      reason,
    );
    return { log, parsed: result ? parseStepCheck(result.response.text()) : undefined };
  }
  const short = wantShortAnswer(mode);
  const model = frameCheckModel(mode, short);
  const { result, log } = await router.call(stage, mode, frame.bytes, () =>
    model.generateContent([
      short ? checkPromptShort(question) : checkPrompt(question),
      { type: "inlineData", inlineData: { data: frame.base64, mimeType: "image/jpeg" } },
    ]),
    reason,
  );
  return { log, parsed: result ? parseStepCheck(result.response.text()) : undefined };
}
