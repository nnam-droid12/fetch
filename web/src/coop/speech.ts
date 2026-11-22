/**
 * Speech to text for the co-op Handler, via the browser's Web Speech API (Chrome desktop and Android).
 * Where Chrome supports it, recognition runs on the device (processLocally, after a one-time language
 * pack install). Otherwise the answer is recorded and Gemini transcribes it through Firebase AI Logic
 * (hear() below), never a third-party speech service. Only the transcript is used.
 *
 * Android Chrome quirks handled here: it stops at the first short pause (we keep listening until the
 * player taps "done", restarting the recognizer when it ends early), and its results can be cumulative
 * ("saluda", "saluda con", "saluda con la mano") instead of separate pieces — see mergeTranscript.
 */
interface RecognitionAlternative {
  transcript: string;
}
interface RecognitionResult {
  0: RecognitionAlternative;
  isFinal: boolean;
  length: number;
}
interface RecognitionEvent {
  resultIndex: number;
  results: ArrayLike<RecognitionResult>;
}
interface Recognition {
  lang: string;
  /** Chrome on-device recognition (language pack installed via SpeechRecognition.install). */
  processLocally?: boolean;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}
type LocalOptions = { langs: string[]; processLocally: boolean };
type RecognitionCtor = (new () => Recognition) & {
  available?: (o: LocalOptions) => Promise<string>;
  install?: (o: LocalOptions) => Promise<boolean>;
};

const BCP47: Record<string, string> = { es: "es-ES", fr: "fr-FR", de: "de-DE" };
/** Stop listening on our own after this long, even if the player never taps "done". */
export const MAX_LISTEN_MS = 15_000;

function ctor(): RecognitionCtor | undefined {
  const g = globalThis as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return g.SpeechRecognition ?? g.webkitSpeechRecognition;
}

export const canListen = () => ctor() !== undefined;

/** Where speech would be turned into text: Chrome's on-device recognizer, or Gemini via Firebase AI Logic. */
export type SpeechWhere = "on-device" | "downloadable" | "gemini" | "none";

const canRecord = () => typeof MediaRecorder !== "undefined" && typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
/** Can this browser take a spoken answer at all? */
export const canHear = () => canListen() || canRecord();

export async function speechWhere(lang: string): Promise<SpeechWhere> {
  const C = ctor();
  const fallback: SpeechWhere = canRecord() ? "gemini" : "none";
  if (!C?.available) return fallback;
  // Under automation, Playwright's Chromium crashes the tab on the native on-device check (no speech
  // component); real Chrome answers normally. Automated browsers report "cloud" instead of probing.
  if (navigator.webdriver && /\[native code\]/.test(Function.prototype.toString.call(C.available))) return fallback;
  try {
    const a = await C.available({ langs: [BCP47[lang] ?? lang], processLocally: true });
    if (a === "available") return "on-device";
    if (a === "downloadable" || a === "downloading") return "downloadable";
  } catch {
    /* older Chrome: no on-device recognition */
  }
  return fallback;
}

/** Download the on-device language pack (call from a user gesture). Resolves true when installed. */
export async function installOnDeviceSpeech(lang: string): Promise<boolean> {
  const C = ctor();
  if (!C?.install) return false;
  try {
    return await C.install({ langs: [BCP47[lang] ?? lang], processLocally: true });
  } catch {
    return false;
  }
}

/** Every recognition session, for the privacy receipt (speech isn't a model call, so not in the router). */
const uses: { at: number; local: boolean }[] = [];
export const speechUsesSince = (t: number) => uses.filter((u) => u.at >= t);

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Add one finished piece of speech to what we have so far, whether the recognizer reports separate
 * pieces ("saluda", "con la mano") or growing cumulative ones ("saluda", "saluda con la mano").
 */
export function mergeTranscript(sofar: string, piece: string): string {
  const a = norm(sofar);
  const b = norm(piece);
  if (!b) return sofar.trim();
  if (!a) return piece.trim();
  if (b.startsWith(a)) return piece.trim(); // cumulative: the new piece already contains everything
  if (a.endsWith(b) || a.includes(b)) return sofar.trim(); // repeated piece
  return `${sofar.trim()} ${piece.trim()}`;
}

export interface Listening {
  /** Resolves with the final transcript ("" if nothing was heard). */
  result: Promise<string>;
  /** Player tapped "done": finish with what we have. */
  stop: () => void;
}

export function listen(lang: string, onPartial?: (text: string) => void, now: () => number = () => Date.now(), opts: { local?: boolean } = {}): Listening {
  const Ctor = ctor();
  if (!Ctor) return { result: Promise.reject(new Error("Speech recognition isn't available in this browser")), stop: () => {} };
  uses.push({ at: Date.now(), local: !!opts.local });
  const started = now();
  let finalText = "";
  let interim = "";
  let stopped = false;
  let rec: Recognition;
  let resolveFn: (t: string) => void = () => {};
  const result = new Promise<string>((resolve) => (resolveFn = resolve));
  const finish = () => resolveFn(mergeTranscript(finalText, interim));
  const timer = setTimeout(() => stop(), MAX_LISTEN_MS);

  const begin = () => {
    rec = new Ctor();
    rec.lang = BCP47[lang] ?? lang;
    if (opts.local) rec.processLocally = true;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (!r) continue;
        if (r.isFinal) finalText = mergeTranscript(finalText, r[0].transcript);
        else interim = mergeTranscript(interim, r[0].transcript);
      }
      onPartial?.(mergeTranscript(finalText, interim));
    };
    // "no-speech"/"aborted" on Android just mean a pause: carry on until the player taps done.
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        stopped = true;
        clearTimeout(timer);
        resolveFn("");
      }
    };
    rec.onend = () => {
      finalText = mergeTranscript(finalText, interim);
      interim = "";
      if (!stopped && now() - started < MAX_LISTEN_MS) {
        try {
          begin(); // Android ended at a pause: keep listening
          return;
        } catch {
          /* fall through and finish */
        }
      }
      clearTimeout(timer);
      finish();
    };
    rec.start();
  };

  function stop() {
    if (stopped) return;
    stopped = true;
    try {
      rec.stop(); // onend fires and finishes
    } catch {
      clearTimeout(timer);
      finish();
    }
  }

  begin();
  return { result, stop };
}

/**
 * Record from the microphone until stop() (or MAX_LISTEN_MS), then have Gemini transcribe it through
 * Firebase AI Logic. Used when Chrome has no on-device speech pack for the language.
 */
export function recordAndTranscribe(lang: string): Listening {
  let stopRequested = false;
  let stopRec = () => {};
  const result = (async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const rec = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    const ended = new Promise<void>((r) => (rec.onstop = () => r()));
    stopRec = () => {
      if (rec.state === "recording") rec.stop();
    };
    rec.start();
    const timer = setTimeout(stopRec, MAX_LISTEN_MS);
    if (stopRequested) stopRec();
    await ended;
    clearTimeout(timer);
    stream.getTracks().forEach((t) => t.stop());
    const { recordingToWav, toBase64 } = await import("../audio/wav");
    const wav = await recordingToWav(new Blob(chunks, { type: rec.mimeType }));
    const { transcribe } = await import("../ai/transcribe");
    return (await transcribe(toBase64(wav), wav.length, lang)).text;
  })();
  return {
    result,
    stop: () => {
      stopRequested = true;
      stopRec();
    },
  };
}

/** Chrome's on-device recognizer where it has the language pack; otherwise a recording Gemini transcribes. */
export function hear(lang: string, where: SpeechWhere | undefined, onPartial?: (text: string) => void): Listening {
  return where === "on-device" ? listen(lang, onPartial, undefined, { local: true }) : recordAndTranscribe(lang);
}

/**
 * Hands-free commands: a continuous listener that ONLY runs on the device (processLocally). It hands each
 * finished phrase to `onPhrase` and keeps listening until stopped. Returns undefined when this browser
 * can't recognise speech on the device, so voice commands never stream audio to any server.
 */
export async function onDeviceCommandListener(lang: string, onPhrase: (text: string) => void): Promise<(() => void) | undefined> {
  const Ctor = ctor();
  if (!Ctor || (await speechWhere(lang)) !== "on-device") return undefined;
  let stopped = false;
  let rec: Recognition | undefined;
  const begin = () => {
    rec = new Ctor();
    rec.lang = BCP47[lang] ?? lang;
    rec.processLocally = true;
    rec.continuous = true;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r?.isFinal) onPhrase(r[0].transcript);
      }
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") stopped = true;
    };
    rec.onend = () => {
      if (!stopped) {
        try {
          begin();
        } catch {
          stopped = true;
        }
      }
    };
    rec.start();
  };
  begin();
  uses.push({ at: Date.now(), local: true });
  return () => {
    stopped = true;
    try {
      rec?.stop();
    } catch {
      /* already stopped */
    }
  };
}
