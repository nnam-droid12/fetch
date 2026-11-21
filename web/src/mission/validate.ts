import safety from "../../../shared/safety.json";
import { fold, offLevelWords, tokens, type Lexicon, type Level } from "./level";

/** One object the user approved from their room. */
export interface InventoryItem {
  id: string;
  name_en: string;
  name_target: string;
  location?: string;
  confidence?: number;
  /** false = furniture or fixed things: only a place (on/in/under/next to), never moved or lifted. */
  movable?: boolean;
}

/** Verbs that move or hold every object they name. */
const MOVES_ALL = new Set(["take", "lift", "show"]);
/** Verbs that move their first object to/relative to the others. */
const MOVES_FIRST = new Set(["place_inside", "place_on", "place_under", "place_next_to"]);

/** What the model writes (cast, ids and audio are added by code). */
export interface DraftStep {
  speaker: string;
  line: string;
  line_simple: string;
  line_en: string;
  visual_check: string;
  objects: string[];
  verb: string;
  new_words: string[];
}

export interface MissionDraft {
  title: string;
  steps: DraftStep[];
  praise: { speaker: string; line: string }[];
  finale: { speaker: string; line: string };
}

export interface ValidationContext {
  language: "es" | "fr" | "de";
  inventory: InventoryItem[];
  castIds: string[];
  level: Level;
  lexicon: Lexicon;
  /** Words the learner missed last time; the mission should reuse some of them. */
  missedWords?: string[];
  /** Seated mode: every step must be doable without getting up. */
  seated?: boolean;
}

export interface ValidationResult {
  ok: boolean;
  /** Each error is phrased so it can be sent back to the model on retry. */
  errors: string[];
  warnings: string[];
}

const SAFETY = safety;

/** Common English words a model may leak into a target-language line ("Mets ce coussin next to la table"). */
const ENGLISH = new Set(
  "the to and with next put take please now quickly quick gesture table chair cup book shoe shoes keys key pillow rug bottle here there under over inside of it your my this that show lift touch open close point head eyes very good great perfect well done hello".split(" "),
);

/** English words in a line that aren't also everyday words of the target language (e.g. German "Hand"). */
/**
 * English words that are also everyday words of a target language (French "table", "chair", "point").
 * Only these may pass on the strength of the frequency list: the lists come from film subtitles, which
 * contain English ("the" is rank 702 in Spanish), so a frequency rank alone can't prove a word isn't English.
 */
const ALSO_TARGET = new Set(["table", "chair", "point"]);

export function englishIntrusions(line: string, lexicon: Lexicon, exempt: Iterable<string>): string[] {
  const ex = new Set([...exempt].flatMap((e) => tokens(e)).map(fold));
  return tokens(line).filter((t) => {
    const f = fold(t);
    if (!ENGLISH.has(f) || ex.has(f)) return false;
    return !(ALSO_TARGET.has(f) && (lexicon.get(t) ?? Infinity) <= 2000);
  });
}
const word = (s: string) => new RegExp(`(^|[^\\p{L}])${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\p{L}]|$)`, "iu");

export function isDeniedObject(name: string): boolean {
  return SAFETY.denied_objects.some((d) => word(d).test(name));
}

export function forbiddenActions(text: string): string[] {
  return SAFETY.forbidden_actions.filter((a) => word(a).test(text));
}

/** Does the English check question mention this object (full name or its head noun)? */
function mentions(question: string, item: InventoryItem): boolean {
  const q = question.toLowerCase();
  const name = item.name_en.toLowerCase();
  const head = name.split(/\s+/).at(-1) ?? name;
  const singular = head.endsWith("s") ? head.slice(0, -1) : head;
  return q.includes(name) || word(head).test(q) || word(singular).test(q);
}

const isStr = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;

/**
 * Deterministic fixes for metadata the model often gets slightly wrong. Never changes what is spoken:
 * trims ids/whitespace, drops new_words that don't appear in the line, then caps the total at the maximum.
 */
const BODY_VERBS = new Set(["touch", "show", "point_at", "lift"]);

export function repairDraft(draft: MissionDraft): MissionDraft {
  const d: MissionDraft = structuredClone(draft);
  const max = SAFETY.mission.max_new_words;
  const seen = new Set<string>();
  for (const s of d.steps ?? []) {
    if (!Array.isArray(s.objects) || !Array.isArray(s.new_words)) continue;
    s.objects = s.objects.map((o) => String(o).trim().toLowerCase());
    s.verb = String(s.verb ?? "").trim().toLowerCase();
    // "Touch your head" / "show your hand": a body action with no object is a gesture. Metadata only;
    // every safety check still runs on the step.
    if (s.objects.length === 0 && BODY_VERBS.has(s.verb)) s.verb = "gesture";
    s.new_words = s.new_words
      .map((w) => String(w).trim().toLowerCase())
      .filter((w) => w && fold(s.line ?? "").includes(fold(w).slice(0, Math.max(3, fold(w).length - 2))))
      .filter((w) => !seen.has(fold(w)) && seen.add(fold(w)));
  }
  // Cap at the maximum, taking at most one word per step per round so every step keeps a word.
  let total = [...seen].length;
  while (total > max) {
    const longest = [...(d.steps ?? [])].filter((s) => s.new_words?.length > 1).sort((a, b) => b.new_words.length - a.new_words.length)[0];
    if (!longest) break;
    longest.new_words.pop();
    total--;
  }
  return d;
}

export function validateMission(draft: unknown, ctx: ValidationContext): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const d = draft as Partial<MissionDraft> | null;

  if (!d || typeof d !== "object") return { ok: false, errors: ["Output must be a JSON object."], warnings };
  if (!isStr(d.title)) errors.push("`title` must be a non-empty string.");
  if (!Array.isArray(d.steps)) return { ok: false, errors: [...errors, "`steps` must be an array."], warnings };

  const { min_steps, max_steps, min_new_words, max_new_words } = SAFETY.mission;
  if (d.steps.length < min_steps || d.steps.length > max_steps) {
    errors.push(`Write between ${min_steps} and ${max_steps} steps (you wrote ${d.steps.length}).`);
  }

  const limits = SAFETY.level_limits[ctx.level];
  const inv = new Map(ctx.inventory.map((i) => [i.id, i]));
  const exemptBase = [...ctx.inventory.map((i) => i.name_target), ...(ctx.missedWords ?? [])];
  const allNew = new Set<string>();
  let prevCheck = "";

  d.steps.forEach((s: Partial<DraftStep>, i) => {
    const n = `Step ${i + 1}`;
    for (const f of ["line", "line_simple", "line_en", "visual_check", "verb", "speaker"] as const) {
      if (!isStr(s[f])) errors.push(`${n}: \`${f}\` must be a non-empty string.`);
    }
    if (!Array.isArray(s.objects) || !Array.isArray(s.new_words)) {
      errors.push(`${n}: \`objects\` and \`new_words\` must be arrays.`);
      return;
    }
    if (isStr(s.speaker) && !ctx.castIds.includes(s.speaker)) {
      errors.push(`${n}: speaker "${s.speaker}" is not in the cast (${ctx.castIds.join(", ")}).`);
    }
    if (isStr(s.verb) && !SAFETY.allowed_verbs.includes(s.verb)) {
      errors.push(`${n}: verb "${s.verb}" is not allowed. Use one of: ${SAFETY.allowed_verbs.join(", ")}.`);
    }
    if (s.objects.length === 0 && s.verb !== "gesture") errors.push(`${n}: needs at least one object (or verb "gesture").`);
    for (const id of s.objects) {
      const item = inv.get(id);
      if (!item) errors.push(`${n}: object id "${id}" is not in the approved inventory.`);
      else if (isDeniedObject(item.name_en)) errors.push(`${n}: "${item.name_en}" is not a safe object.`);
      else if (isStr(s.visual_check) && !mentions(s.visual_check, item)) {
        errors.push(`${n}: visual_check must mention the ${item.name_en}.`);
      }
    }
    // Safety: never ask the player to move or lift furniture / fixed objects.
    const moved = MOVES_ALL.has(s.verb ?? "") ? s.objects : MOVES_FIRST.has(s.verb ?? "") ? s.objects.slice(0, 1) : [];
    for (const id of moved) {
      const item = inv.get(id);
      if (item && item.movable === false) {
        errors.push(`${n}: the ${item.name_en} is furniture; it can only be a place (on, under, inside, next to), never moved or held.`);
      }
    }
    if (isStr(s.visual_check)) {
      const ids = s.objects.filter((id) => id.includes("-") && s.visual_check?.toLowerCase().includes(id));
      if (ids.length) errors.push(`${n}: visual_check uses ids (${ids.join(", ")}); describe objects in plain English instead.`);
      if (!s.visual_check.trim().endsWith("?")) errors.push(`${n}: visual_check must be a yes/no question ending with "?".`);
      if (fold(s.visual_check) === prevCheck) errors.push(`${n}: visual_check repeats the previous step; each step must change the scene.`);
      prevCheck = fold(s.visual_check);
    }
    const unsafe = forbiddenActions(`${s.line_en ?? ""} ${s.visual_check ?? ""}`);
    if (unsafe.length) errors.push(`${n}: forbidden action (${unsafe.join(", ")}). Keep the player in place with safe objects.`);
    if (ctx.seated) {
      const standing = SAFETY.seated_forbidden_actions.filter((a) => word(a).test(`${s.line_en ?? ""} ${s.visual_check ?? ""}`));
      if (standing.length) errors.push(`${n}: the player is seated; "${standing.join(", ")}" needs them to get up. Use only things within arm's reach.`);
    }

    if (isStr(s.line)) {
      const count = tokens(s.line).length;
      if (count > limits.max_words) errors.push(`${n}: line has ${count} words; ${ctx.level} allows at most ${limits.max_words}.`);
      if (isStr(s.line_simple) && tokens(s.line_simple).length > count) {
        errors.push(`${n}: line_simple must not be longer than line.`);
      }
      const english = englishIntrusions(s.line, ctx.lexicon, ctx.inventory.map((i) => i.name_target));
      if (english.length) errors.push(`${n}: the line mixes in English (${english.join(", ")}); write the whole line in the target language.`);
      const avoid = (SAFETY.avoid_words[ctx.language] ?? []).map(fold);
      const regional = tokens(s.line).filter((t) => avoid.includes(fold(t)));
      if (regional.length) errors.push(`${n}: avoid "${regional.join(", ")}" (vulgar or confusing in some regions); use a neutral word.`);
      const off = offLevelWords(s.line, ctx.lexicon, limits.lexicon_rank, [...exemptBase, ...s.new_words]);
      if (off.length > limits.max_off_level) {
        errors.push(`${n}: too many words above ${ctx.level} (${off.join(", ")}). Use simpler words or list them in new_words.`);
      }
      for (const w of s.new_words) {
        if (!fold(s.line).includes(fold(w).slice(0, Math.max(3, fold(w).length - 2)))) {
          warnings.push(`${n}: new word "${w}" does not appear in the line.`);
        }
      }
    }
    s.new_words.forEach((w) => allNew.add(fold(w)));
  });

  if (allNew.size < min_new_words || allNew.size > max_new_words) {
    errors.push(`Introduce between ${min_new_words} and ${max_new_words} new words in total (you listed ${allNew.size}).`);
  }
  const missed = ctx.missedWords ?? [];
  if (missed.length) {
    const lines = fold(d.steps.map((s) => s.line ?? "").join(" "));
    const reused = missed.filter((w) => lines.includes(fold(w)));
    const need = Math.min(2, missed.length);
    if (reused.length < need) errors.push(`Reuse at least ${need} of the missed words: ${missed.join(", ")}.`);
  }
  if (!Array.isArray(d.praise) || d.praise.length === 0 || !d.praise.every((p) => isStr(p?.line) && ctx.castIds.includes(p.speaker))) {
    errors.push("`praise` must be a non-empty array of {speaker, line} from the cast.");
  }
  if (!d.finale || !isStr(d.finale.line) || !ctx.castIds.includes(d.finale.speaker)) {
    errors.push("`finale` must be {speaker, line} from the cast.");
  }
  return { ok: errors.length === 0, errors, warnings };
}
