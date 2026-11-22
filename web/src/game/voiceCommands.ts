/**
 * Hands-free play: spoken commands while you act (your hands are busy holding the keys and the cup).
 * Commands are matched in code — no model call — in English or the language you're learning.
 */
export type VoiceCommand = "again" | "slower" | "words" | "english" | "skip";

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Phrases per command (folded: lower case, no accents). Longer phrases are matched first. */
const PHRASES: Record<VoiceCommand, string[]> = {
  again: ["again", "repeat", "say it again", "one more time", "otra vez", "repite", "repitelo", "de nuevo", "encore", "repete", "nochmal", "noch einmal", "wiederholen"],
  slower: ["slower", "slowly", "slow down", "mas despacio", "despacio", "mas lento", "plus lentement", "lentement", "langsamer", "langsam"],
  words: ["words", "show words", "subtitles", "captions", "palabras", "subtitulos", "les mots", "mots", "sous titres", "worter", "untertitel"],
  english: ["english", "translate", "translation", "ingles", "en ingles", "anglais", "en anglais", "englisch", "auf englisch"],
  skip: ["skip", "skip it", "next", "i don t have it", "saltar", "siguiente", "no lo tengo", "passer", "suivant", "je ne l ai pas", "uberspringen", "weiter", "hab ich nicht"],
};

const ORDERED = (Object.entries(PHRASES) as [VoiceCommand, string[]][])
  .flatMap(([cmd, ps]) => ps.map((p) => ({ cmd, p })))
  .sort((a, b) => b.p.length - a.p.length);

/**
 * The command in a short utterance, or null. Only short utterances count (at most 5 words), so a sentence
 * that merely contains "again" isn't taken as a command.
 */
export function parseVoiceCommand(transcript: string): VoiceCommand | null {
  const t = fold(transcript);
  if (!t || t.split(" ").length > 5) return null;
  const padded = ` ${t} `;
  return ORDERED.find(({ p }) => padded.includes(` ${p} `))?.cmd ?? null;
}

export const COMMAND_HINT = 'Say "again", "slower", "words", "English" or "skip"';
