import { frameCheckModel } from "./models";
import { checkPrompt, parseStepCheck, type ParseResult } from "./frameCheck";
import { router, type CallLog } from "./router";
import type { InferenceMode } from "firebase/ai";

export interface Frame {
  base64: string;
  bytes: number;
}

/** One frame check through the router. Never throws: failures come back in the log. */
export async function checkFrame(
  stage: string,
  mode: InferenceMode,
  question: string,
  frame: Frame,
  reason?: string,
): Promise<{ log: CallLog; parsed?: ParseResult }> {
  const model = frameCheckModel(mode);
  const { result, log } = await router.call(stage, mode, frame.bytes, () =>
    model.generateContent([
      checkPrompt(question),
      { type: "inlineData", inlineData: { data: frame.base64, mimeType: "image/jpeg" } },
    ]),
    reason,
  );
  return { log, parsed: result ? parseStepCheck(result.response.text()) : undefined };
}
