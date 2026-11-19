import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, type GenerativeModel } from "firebase/ai";
import { app } from "../firebase";
import { STEP_CHECK_JSON_SCHEMA } from "./frameCheck";

// Constant until Remote Config lands (M3: `model_cloud_check`).
// gemini-3.5-flash-lite: stable, image input, documented default cloud model for JS SDK v13+.
export const CLOUD_CHECK_MODEL = "gemini-3.5-flash-lite";

// Limited-use App Check tokens: generative models enforce replay protection (403 without them).
export const ai = getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true });

const cache = new Map<InferenceMode, GenerativeModel>();

/** Frame-check model for one inference mode. Config is fixed per instance, so we keep one per mode. */
export function frameCheckModel(mode: InferenceMode): GenerativeModel {
  const existing = cache.get(mode);
  if (existing) return existing;
  const model = getGenerativeModel(ai, {
    mode,
    onDeviceParams: {
      createOptions: {
        expectedInputs: [{ type: "text", languages: ["en"] }, { type: "image" }],
        expectedOutputs: [{ type: "text", languages: ["en"] }],
      },
      promptOptions: { responseConstraint: STEP_CHECK_JSON_SCHEMA },
    },
    inCloudParams: {
      model: CLOUD_CHECK_MODEL,
      generationConfig: {
        responseMimeType: "application/json",
        responseJsonSchema: STEP_CHECK_JSON_SCHEMA,
      },
    },
  });
  cache.set(mode, model);
  return model;
}

export { InferenceMode };
