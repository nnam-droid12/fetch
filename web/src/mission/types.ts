import demoHeistEs from "../../../shared/missions/demo-heist-es.json";
import visaA1De from "../../../shared/missions/visa-a1-de.json";

export interface CastMember {
  id: string;
  name: string;
  role: string;
  personality: string;
  voice: string;
  director_notes: string;
  tts_tag: string;
}

export interface Step {
  id: string;
  speaker: string;
  line: string;
  line_simple: string;
  line_en: string;
  visual_check: string;
  objects: string[];
  verb: string;
  new_words: string[];
  cefr: string;
}

export interface Line {
  id: string;
  speaker: string;
  line: string;
}

export interface Mission {
  id: string;
  version: number;
  title: string;
  theme: string;
  language: string;
  level: string;
  cast: CastMember[];
  steps: Step[];
  praise: Line[];
  finale: Line;
  /** Where this mission's voice clips live. Built-in missions: /missions/<id>/; generated: an offline pack. */
  audio?: { base: string; ext: string };
}

export const DEMO_MISSION: Mission = demoHeistEs;

/**
 * Exam Ready: German A1. The listening part of the A1 exams used for Germany's family-reunion visa, practised
 * by doing: short spoken instructions with everyday objects (numbers, things at home, the body).
 */
export const VISA_MISSION: Mission = visaA1De;

/** What the exam mission needs on the table (shown on its card; also the validator's inventory). */
export const VISA_INVENTORY = [
  { id: "hand", name_en: "hand", name_target: "Hand" },
  { id: "coins", name_en: "coins", name_target: "Münzen" },
  { id: "table", name_en: "table", name_target: "Tisch", movable: false },
  { id: "pen", name_en: "pen", name_target: "Stift" },
  { id: "book", name_en: "book", name_target: "Buch" },
  { id: "cup", name_en: "cup", name_target: "Tasse" },
  { id: "keys", name_en: "keys", name_target: "Schlüssel" },
];

export const clipUrl = (m: Pick<Mission, "id" | "audio">, clipId: string) =>
  `${m.audio?.base ?? `/missions/${m.id}/`}${clipId}${m.audio?.ext ?? ".mp3"}`;

/** "Mission complete" in the mission's language (the scorecard heading). */
export const MISSION_DONE: Record<string, string> = { es: "Misión cumplida.", fr: "Mission accomplie.", de: "Mission erfüllt." };
export const missionDone = (language: string) => MISSION_DONE[language] ?? MISSION_DONE.es;

export const castById = (m: Mission, id: string): CastMember => {
  const c = m.cast.find((x) => x.id === id);
  if (!c) throw new Error(`Unknown speaker ${id}`);
  return c;
};
