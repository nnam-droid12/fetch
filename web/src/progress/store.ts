import { useSyncExternalStore } from "react";
import type { Outcome } from "../game/helpLadder";
import type { Language, Level } from "../mission/level";
import { localDay, review, type WordState } from "./srs";

/**
 * Local-first progress: everything is saved on the device first (works offline), then synced to
 * Firestore when signed in (progress/sync.ts). Proof frames are never stored here or synced.
 */
export interface Settings {
  onboarded: boolean;
  language: Language;
  level: Level;
  /** Playback speed for voice lines (0.8–1.1). */
  voiceRate: number;
  /** Keep proof frames on the scorecard (they never leave the device either way). */
  proofFrames: boolean;
  /** Ask "what did you do?" after some steps (speaking practice). On unless turned off. */
  speakBack?: boolean;
  /** Private camera mode: camera frames are only ever checked on this device (never in the cloud). */
  privateCamera?: boolean;
  /** Hands-free play: spoken commands (again, slower, words, English, skip), recognised on the device only. */
  handsFree?: boolean;
  /** Accessibility: text size, high contrast, captions from the start (no penalty), less motion. */
  textSize?: "normal" | "large" | "xlarge";
  highContrast?: boolean;
  captionsAlways?: boolean;
  reduceMotion?: boolean;
  /** Seated mode: missions only use things within arm's reach and seated gestures. */
  seated?: boolean;
  /** Record the next mission (camera video + model decisions) as a Replay-mode session. */
  recordNext?: boolean;
}

export interface MissionSummary {
  missionId: string;
  title: string;
  language: string;
  level: string;
  theme: string;
  finishedAt: number;
  seconds: number;
  points: number;
  proven: string[];
  shaky: string[];
  missed: string[];
  onDeviceChecks: number;
  cloudCalls: number;
}

export interface Progress {
  settings: Settings;
  vocab: Record<string, WordState>;
  playDays: string[];
  history: MissionSummary[];
  /** Last approved room inventory, so a follow-up mission can skip the photos. */
  lastInventory?: { id: string; name_en: string; name_target: string; movable?: boolean }[];
  /** Language the saved room's object names are in. */
  lastInventoryLanguage?: string;
}

const KEY = "fetch.progress.v1";
export const DEFAULT_SETTINGS: Settings = { onboarded: false, language: "es", level: "A1", voiceRate: 1, proofFrames: true };
const EMPTY: Progress = { settings: DEFAULT_SETTINGS, vocab: {}, playDays: [], history: [] };

export const wordId = (language: string, lemma: string) => `${language}_${lemma.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-")}`;

let state: Progress = load();
const listeners = new Set<() => void>();
const changeHooks = new Set<(p: Progress, changedWords: WordState[], mission?: MissionSummary) => void>();

function load(): Progress {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return EMPTY;
    const p = JSON.parse(raw) as Partial<Progress>;
    return { ...EMPTY, ...p, settings: { ...DEFAULT_SETTINGS, ...p.settings } };
  } catch {
    return EMPTY;
  }
}

function commit(next: Progress, changedWords: WordState[] = [], mission?: MissionSummary) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage full/blocked: progress lives for this session */
  }
  listeners.forEach((l) => l());
  changeHooks.forEach((h) => h(state, changedWords, mission));
}

export const getProgress = () => state;
export const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
/** Sync layer hook: called after every local change. */
export const onChange = (h: (p: Progress, changedWords: WordState[], mission?: MissionSummary) => void) => {
  changeHooks.add(h);
  return () => changeHooks.delete(h);
};
export const useProgress = () => useSyncExternalStore(subscribe, getProgress);

export function updateSettings(patch: Partial<Settings>) {
  commit({ ...state, settings: { ...state.settings, ...patch } });
}

export function rememberInventory(items: Progress["lastInventory"], language: string) {
  commit({ ...state, lastInventory: items, lastInventoryLanguage: language });
}

/** Record a finished mission: Leitner review per word, play day, history. */
export function recordMission(
  m: Omit<MissionSummary, "proven" | "shaky" | "missed" | "points">,
  words: { lemma: string; outcome: Outcome; gloss?: string }[],
  points: number,
  now = Date.now(),
) {
  const vocab = { ...state.vocab };
  const changed: WordState[] = [];
  for (const w of words) {
    const id = wordId(m.language, w.lemma);
    const next = review(vocab[id], w.lemma.toLowerCase(), m.language, w.outcome, now, w.gloss);
    vocab[id] = next;
    changed.push(next);
  }
  const by = (o: Outcome) => words.filter((w) => w.outcome === o).map((w) => w.lemma);
  const summary: MissionSummary = { ...m, points, proven: by("proven"), shaky: by("shaky"), missed: by("missed") };
  const today = localDay(new Date(now));
  const playDays = [...new Set([...state.playDays, today])].sort().slice(-60);
  commit({ ...state, vocab, playDays, history: [summary, ...state.history].slice(0, 50) }, changed, summary);
  return summary;
}

/** Record one word learned outside a mission (point and learn): a Leitner review and a play day. */
export function recordWord(language: string, lemma: string, outcome: Outcome, gloss?: string, now = Date.now()) {
  const id = wordId(language, lemma);
  const next = review(state.vocab[id], lemma.toLowerCase(), language, outcome, now, gloss);
  const playDays = [...new Set([...state.playDays, localDay(new Date(now))])].sort().slice(-60);
  commit({ ...state, vocab: { ...state.vocab, [id]: next }, playDays }, [next]);
}

/** Merge words pulled from the cloud: the most recently reviewed version wins. */
export function mergeRemoteWords(remote: WordState[]) {
  const vocab = { ...state.vocab };
  let changed = false;
  for (const w of remote) {
    const id = wordId(w.language, w.lemma);
    const local = vocab[id];
    if (!local || w.lastSeen > local.lastSeen) {
      vocab[id] = w;
      changed = true;
    }
  }
  if (changed) {
    state = { ...state, vocab };
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* ignore */
    }
    listeners.forEach((l) => l());
  }
}

export function resetProgress() {
  commit({ ...EMPTY, settings: { ...state.settings } });
}
