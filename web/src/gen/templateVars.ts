import safety from "../../../shared/safety.json";
import type { Language, Level } from "../mission/level";
import type { InventoryItem } from "../mission/validate";
import type { CastMember } from "../mission/types";

const LANGUAGE_NAME: Record<Language, string> = { es: "Spanish", fr: "French", de: "German" };

export interface TemplateTheme {
  title: string;
  scene: string;
  cast: CastMember[];
}

/**
 * The exact inputs the mission template receives. Pure (no Firebase), so the app and the eval scripts
 * (eval/validator-stats) send identical requests.
 */
export function templateVars(o: { inventory: InventoryItem[]; theme: TemplateTheme; language: Language; level: Level; missedWords?: string[]; seated?: boolean }) {
  return {
    language_name: LANGUAGE_NAME[o.language],
    level: o.level,
    max_words: safety.level_limits[o.level].max_words,
    min_steps: safety.mission.min_steps,
    max_steps: safety.mission.max_steps,
    theme_title: o.theme.title,
    theme_scene: o.theme.scene,
    cast: o.theme.cast.map(({ id, name, role, personality }) => ({ id, name, role, personality })),
    inventory: o.inventory.map(({ id, name_en, name_target, movable }) => ({
      id,
      name_en,
      name_target,
      kind: movable === false ? "furniture: only a place, never move it" : "movable",
    })),
    allowed_verbs: safety.allowed_verbs,
    ...(o.missedWords?.length ? { missed_words: o.missedWords } : {}),
    ...(o.seated ? { seated: true } : {}),
  };
}
