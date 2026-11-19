import es from "../../../data/lexicon/es.txt?raw";
import fr from "../../../data/lexicon/fr.txt?raw";
import de from "../../../data/lexicon/de.txt?raw";

export type Language = "es" | "fr" | "de";
export type Level = "A1" | "A2" | "B1";

/** word → frequency rank (1 = most frequent), from data/lexicon (FrequencyWords, MIT). */
export type Lexicon = Map<string, number>;

const RAW: Record<Language, string> = { es, fr, de };
const cache = new Map<Language, Lexicon>();

export function lexicon(lang: Language): Lexicon {
  let lex = cache.get(lang);
  if (!lex) {
    lex = parseLexicon(RAW[lang]);
    cache.set(lang, lex);
  }
  return lex;
}

export function parseLexicon(text: string): Lexicon {
  const lex: Lexicon = new Map();
  text.split(/\r?\n/).forEach((w, i) => {
    const word = w.trim().toLowerCase();
    if (word && !lex.has(word)) lex.set(word, i + 1);
  });
  return lex;
}

/** Lowercase word tokens; splits French elisions (l'eau → l, eau); drops punctuation incl. ¿¡«». */
export function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’']/g, " ")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** Accent-insensitive form for matching words written slightly differently. */
export const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Words in `line` ranked beyond the level cutoff, ignoring exempt words (object names, new words). */
export function offLevelWords(line: string, lex: Lexicon, rankCutoff: number, exempt: Iterable<string>): string[] {
  const ex = new Set([...exempt].flatMap((e) => tokens(e)).map(fold));
  return tokens(line).filter((t) => {
    if (ex.has(fold(t)) || /^\d+$/.test(t)) return false;
    const rank = lex.get(t);
    return rank === undefined || rank > rankCutoff;
  });
}
