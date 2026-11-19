import { getTemplateGenerativeModel } from "firebase/ai";
import { ai } from "../ai/models";
import { router } from "../ai/router";
import safety from "../../../shared/safety.json";
import fallback from "../../../shared/missions/fallback-gestures.json";
import themes from "../../../shared/themes.json";
import { lexicon, type Language, type Level } from "../mission/level";
import { repairDraft, validateMission, type InventoryItem, type MissionDraft, type ValidationResult } from "../mission/validate";
import type { CastMember, Mission } from "../mission/types";
import { cfg } from "../config";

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
const LANGUAGE_NAME: Record<Language, string> = { es: "Spanish", fr: "French", de: "German" };

export interface GenerationReport {
  attempts: { errors: string[]; warnings: string[]; ms: number }[];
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

export type Progress = { stage: "writing"; attempt: number } | { stage: "checking"; attempt: number; errors: number };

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
 * Model proposes, code verifies: write with the server prompt template, repair metadata in code,
 * validate, and send the validator's errors back for up to two retries. Then fall back to a safe mission.
 */
export async function generateMission(o: {
  inventory: InventoryItem[];
  theme: Theme;
  language: Language;
  level: Level;
  missedWords?: string[];
  onProgress?: (p: Progress) => void;
}): Promise<{ mission: Mission; report: GenerationReport }> {
  const model = getTemplateGenerativeModel(ai);
  const limits = safety.level_limits[o.level];
  const id = `gen-${Date.now().toString(36)}`;
  const report: GenerationReport = { attempts: [], usedFallback: false };
  const vars = {
    language_name: LANGUAGE_NAME[o.language],
    level: o.level,
    max_words: limits.max_words,
    min_steps: safety.mission.min_steps,
    max_steps: safety.mission.max_steps,
    theme_title: o.theme.title,
    theme_scene: o.theme.scene,
    cast: o.theme.cast.map(({ id: cid, name, role, personality }) => ({ id: cid, name, role, personality })),
    inventory: o.inventory.map(({ id: iid, name_en, name_target, movable }) => ({
      id: iid,
      name_en,
      name_target,
      kind: movable === false ? "furniture: only a place, never move it" : "movable",
    })),
    allowed_verbs: safety.allowed_verbs,
    ...(o.missedWords?.length ? { missed_words: o.missedWords } : {}),
  };
  let feedback: string[] = [];
  if (!cfg("cloud_generation_enabled")) {
    report.usedFallback = true;
    report.reason = "Mission writing is paused right now (kill switch).";
    return { mission: fallbackMission(o.theme, o.language, o.level, id), report };
  }
  const templateId = cfg("mission_template_id");

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    o.onProgress?.({ stage: "writing", attempt });
    const t0 = performance.now();
    const { result, log } = await router.call("mission_write", "template", 0, () =>
      model.generateContent({
        templateId,
        templateVariables: feedback.length ? { ...vars, feedback } : vars,
      }),
    );
    const ms = Math.round(performance.now() - t0);
    if (!result) {
      report.attempts.push({ errors: [`Call failed: ${log.error}`], warnings: [], ms });
      report.reason = log.error;
      // Temporary overload ("high demand", 500/503): wait and try again. Quota (429), App Check (403)
      // and other failures won't fix themselves in seconds, so fall back straight away.
      if (isTransient(log.error) && attempt < MAX_ATTEMPTS) {
        await sleep(retryDelayMs * attempt);
        continue;
      }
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
      });
    } catch (e) {
      check = { ok: false, errors: [`Output was not valid JSON (${e instanceof Error ? e.message : e}).`], warnings: [] };
    }
    report.attempts.push({ errors: check.errors, warnings: check.warnings, ms });
    o.onProgress?.({ stage: "checking", attempt, errors: check.errors.length });
    if (check.ok && draft) return { mission: assembleMission(draft, o.theme, o.language, o.level, id), report };
    feedback = check.errors.slice(0, 12);
  }
  report.usedFallback = true;
  report.reason ??= "The written mission didn't pass the safety and level checks.";
  return { mission: fallbackMission(o.theme, o.language, o.level, id), report };
}
