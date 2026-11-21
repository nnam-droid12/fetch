import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, type GenerativeModel } from "firebase/ai";
import { app } from "../firebase";
import { STEP_CHECK_JSON_SCHEMA, STEP_CHECK_SHORT_SCHEMA } from "./frameCheck";
import { cfg } from "../config";

/** Cloud model for frame checks (Remote Config `model_cloud_check`; default gemini-3.5-flash-lite). */
export const cloudCheckModel = () => cfg("model_cloud_check");

// Limited-use App Check tokens: generative models enforce replay protection (403 without them).
export const ai = getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true });

const cache = new Map<string, GenerativeModel>();

/**
 * Frame-check model for one inference mode (and answer form). Config is fixed per instance, so we keep one
 * per configuration. `short` asks only for the verdict (faster on slow on-device hardware).
 */
export function frameCheckModel(mode: InferenceMode, short = false): GenerativeModel {
  const cloudModel = cloudCheckModel();
  const schema = short ? STEP_CHECK_SHORT_SCHEMA : STEP_CHECK_JSON_SCHEMA;
  const key = `${mode}|${cloudModel}|${short ? "short" : "full"}`;
  const existing = cache.get(key);
  if (existing) return existing;
  const model = getGenerativeModel(ai, {
    mode,
    onDeviceParams: {
      createOptions: {
        expectedInputs: [{ type: "text", languages: ["en"] }, { type: "image" }],
        expectedOutputs: [{ type: "text", languages: ["en"] }],
      },
      promptOptions: { responseConstraint: schema },
    },
    inCloudParams: {
      model: cloudModel,
      generationConfig: {
        responseMimeType: "application/json",
        responseJsonSchema: schema,
      },
    },
  });
  cache.set(key, model);
  return model;
}

export { InferenceMode };
