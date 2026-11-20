import { getGenerativeModel, InferenceMode, type GenerativeModel } from "firebase/ai";
import { ai } from "../ai/models";
import missionPrompt from "../../../prompts/fetch-mission-v1-1-0.prompt?raw";
import { renderPrompt } from "./dotprompt";
import type { templateVars } from "./templateVars";

/**
 * Offline mission writer: the same prompt file and variables as the cloud server template, run by Gemini
 * Nano on the device (ONLY_ON_DEVICE). Its output goes through the same repair + validator + retries.
 */
export const MISSION_DRAFT_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    steps: {
      type: "array",
      items: {
        type: "object",
        properties: {
          speaker: { type: "string" },
          line: { type: "string" },
          line_simple: { type: "string" },
          line_en: { type: "string" },
          visual_check: { type: "string" },
          objects: { type: "array", items: { type: "string" } },
          verb: { type: "string" },
          new_words: { type: "array", items: { type: "string" } },
        },
        required: ["speaker", "line", "line_simple", "line_en", "visual_check", "objects", "verb", "new_words"],
      },
    },
    praise: {
      type: "array",
      items: { type: "object", properties: { speaker: { type: "string" }, line: { type: "string" } }, required: ["speaker", "line"] },
    },
    finale: { type: "object", properties: { speaker: { type: "string" }, line: { type: "string" } }, required: ["speaker", "line"] },
  },
  required: ["title", "steps", "praise", "finale"],
};

type Vars = ReturnType<typeof templateVars> & { feedback?: string[] };

/**
 * One text prompt for the device (no multi-turn on-device). The device's context is small (~9K tokens), so
 * it is asked for the minimum number of steps.
 */
export function onDeviceMissionPrompt(vars: Vars): string {
  const { system, user } = renderPrompt(missionPrompt, { ...vars, max_steps: vars.min_steps });
  return `${system}\n\n${user}\n\nReply only with the mission as JSON.`;
}

const models = new Map<string, GenerativeModel>();
export function onDeviceMissionModel(language: string): GenerativeModel {
  const cached = models.get(language);
  if (cached) return cached;
  const model = getGenerativeModel(ai, {
    mode: InferenceMode.ONLY_ON_DEVICE,
    onDeviceParams: {
      createOptions: { expectedInputs: [{ type: "text", languages: ["en", language] }], expectedOutputs: [{ type: "text", languages: ["en", language] }] },
      promptOptions: { responseConstraint: MISSION_DRAFT_SCHEMA },
    },
  });
  models.set(language, model);
  return model;
}
