import demoHeistEs from "../../../shared/missions/demo-heist-es.json";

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

export const clipUrl = (m: Pick<Mission, "id" | "audio">, clipId: string) =>
  `${m.audio?.base ?? `/missions/${m.id}/`}${clipId}${m.audio?.ext ?? ".mp3"}`;

export const castById = (m: Mission, id: string): CastMember => {
  const c = m.cast.find((x) => x.id === id);
  if (!c) throw new Error(`Unknown speaker ${id}`);
  return c;
};
