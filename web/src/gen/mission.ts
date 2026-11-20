import { getTemplateGenerativeModel, InferenceMode } from "firebase/ai";
import { ai } from "../ai/models";
import { router } from "../ai/router";
import fallback from "../../../shared/missions/fallback-gestures.json";
import themes from "../../../shared/themes.json";
import { lexicon, type Language, type Level } from "../mission/level";
import { repairDraft, validateMission, type InventoryItem, type MissionDraft, type ValidationResult } from "../mission/validate";
import type { CastMember, Mission } from "../mission/types";
import { cfg } from "../config";
import { templateVars } from "./templateVars";
import { onDeviceMissionModel, onDeviceMissionPrompt } from "./onDeviceWriter";
import { choose } from "../ai/situation";

export const MAX_ATTEMPTS = 3; // first try + 2 retries with the validator's errors

export interface Theme {
  id: string;
  title: string;
  tagline: string;
  color: string;
  scene: string;
  cast: CastMember[];
}
export const THEMES: Theme[] = themes;

export type Writer = "cloud template" | "on-device";

export interface GenerationReport {
  attempts: { errors: string[]; warnings: string[]; ms: number; writer?: Writer }[];
  /** Who wrote the mission that was played (absent when the safe drill was used). */
  writtenBy?: Writer;
  usedFallback: boolean;
  reason?: string;
}

/** Errors worth one more try after a short wait. */
export const isTransient = (error = "") => /\[(500|502|503|504)\b|high demand|UNAVAILABLE|overloaded|deadline/i.test(error);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let retryDelayMs = 4000;
/** Tests shorten the wait. */
export const setRetryDelay = (ms: number) => {
  retryDelayMs = ms;
};

export type Progress = { stage: "writing"; attempt: number; writer: Writer } | { stage: "checking"; attempt: number; errors: number };

/** Draft (model output) + theme → a playable Mission with ids, cast and clip ids. */
export function assembleMission(draft: MissionDraft, theme: Theme, language: Language, level: Level, id: string): Mission {
  return {
    id,
    version: 1,
    title: draft.title,
    theme: theme.id,
    language,
    level,
    cast: theme.cast,
    steps: draft.steps.map((s, i) => ({ ...s, id: `s${i + 1}`, cefr: level })),
    praise: draft.praise.slice(0, 3).map((p, i) => ({ id: `p${i + 1}`, speaker: p.speaker, line: p.line })),
    finale: { id: "fin", speaker: draft.finale.speaker, line: draft.finale.line },
  };
}

/** Gesture-only safe mission in the chosen language, voiced by the theme's cast. */
export function fallbackMission(theme: Theme, language: Language, level: Level, id: string): Mission {
  const f = (fallback as unknown as Record<Language, MissionDraft>)[language];
  const castId = (s: string) => (s === "a" ? theme.cast[0]?.id : theme.cast[1]?.id) ?? theme.cast[0]?.id ?? "a";
  const draft: MissionDraft = {
    ...f,
    steps: f.steps.map((s) => ({ ...s, speaker: castId(s.speaker) })),
    praise: f.praise.map((p) => ({ ...p, speaker: castId(p.speaker) })),
    finale: { ...f.finale, speaker: castId(f.finale.speaker) },
  };
  return assembleMission(draft, theme, language, level, id);
}

/**
 * Which writer to use for this attempt. Hybrid policy: the cloud template when it's reachable (and not
 * paused by the kill switch); otherwise Gemini Nano on the device with the same prompt; otherwise none.
 */
export function pickWriter(cloudAllowed: boolean): { writer?: Writer; reason: string } {
  const d = choose("mission_write");
  if (d.mode === "template" && cloudAllowed) return { writer: "cloud template", reason: d.reason };
  if (d.mode === InferenceMode.ONLY_ON_DEVICE) return { writer: "on-device", reason: d.reason };
  if (d.mode === "template") {
    // Kill switch: cloud writing is paused, but the device may still write.
    return choose("feedback").mode === InferenceMode.ONLY_ON_DEVICE
      ? { writer: "on-device", reason: "cloud writing paused; writing on this device" }
      : { reason: "Mission writing is paused right now (kill switch)." };
  }
  return { reason: d.reason };
}

/**
 * Model proposes, code verifies: write with the server prompt template (or, offline, Gemini Nano with the
 * same prompt), repair metadata in code, validate, and send the validator's errors back for up to two
 * retries. Then fall back to a safe mission.
 */
export async function generateMission(o: {
  inventory: InventoryItem[];
  theme: Theme;
  language: Language;
  level: Level;
  missedWords?: string[];
  /** Seated mode: the prompt asks for it and the validator enforces it. */
  seated?: boolean;
  onProgress?: (p: Progress) => void;
}): Promise<{ mission: Mission; report: GenerationReport }> {
  const template = getTemplateGenerativeModel(ai);
  const id = `gen-${Date.now().toString(36)}`;
  const report: GenerationReport = { attempts: [], usedFallback: false };
  const vars = templateVars(o);
  let feedback: string[] = [];
  const cloudAllowed = cfg("cloud_generation_enabled");
  const templateId = cfg("mission_template_id");

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const pick = pickWriter(cloudAllowed);
    if (!pick.writer) {
      report.reason ??= pick.reason;
      break;
    }
    const writer = pick.writer;
    o.onProgress?.({ stage: "writing", attempt, writer });
    const t0 = performance.now();
    const input = feedback.length ? { ...vars, feedback } : vars;
    const { result, log } =
      writer === "cloud template"
        ? await router.call("mission_write", "template", 0, () => template.generateContent({ templateId, templateVariables: input }), "writing the mission happens once, in the cloud")
        : await router.call("mission_write", InferenceMode.ONLY_ON_DEVICE, 0, () => onDeviceMissionModel(o.language).generateContent(onDeviceMissionPrompt(input)), pick.reason);
    const ms = Math.round(performance.now() - t0);
    if (!result) {
      report.attempts.push({ errors: [`Call failed: ${log.error}`], warnings: [], ms, writer });
      report.reason = log.error;
      // Temporary overload ("high demand", 500/503): wait and try again.
      if (isTransient(log.error) && attempt < MAX_ATTEMPTS) {
        await sleep(retryDelayMs * attempt);
        continue;
      }
      // Quota (429) marks the cloud as exhausted, so the policy may now pick the device: try it.
      if (writer === "cloud template" && attempt < MAX_ATTEMPTS && pickWriter(cloudAllowed).writer === "on-device") continue;
      break;
    }
    let check: ValidationResult;
    let draft: MissionDraft | undefined;
    try {
      draft = repairDraft(JSON.parse(result.response.text()) as MissionDraft);
      check = validateMission(draft, {
        language: o.language,
        inventory: o.inventory,
        castIds: o.theme.cast.map((c) => c.id),
        level: o.level,
        lexicon: lexicon(o.language),
        missedWords: o.missedWords,
        seated: o.seated,
      });
    } catch (e) {
      check = { ok: false, errors: [`Output was not valid JSON (${e instanceof Error ? e.message : e}).`], warnings: [] };
    }
    report.attempts.push({ errors: check.errors, warnings: check.warnings, ms, writer });
    o.onProgress?.({ stage: "checking", attempt, errors: check.errors.length });
    if (check.ok && draft) return { mission: assembleMission(draft, o.theme, o.language, o.level, id), report: { ...report, writtenBy: writer } };
    feedback = check.errors.slice(0, 12);
  }
  report.usedFallback = true;
  report.reason ??= "The written mission didn't pass the safety and level checks.";
  return { mission: fallbackMission(o.theme, o.language, o.level, id), report };
}
