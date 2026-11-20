/**
 * Speech to text for the co-op Handler, via the browser's Web Speech API (Chrome desktop and Android).
 * Note: Chrome's recognizer may use Google's speech service; only the transcript is used, never audio.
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
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}
type RecognitionCtor = new () => Recognition;

const BCP47: Record<string, string> = { es: "es-ES", fr: "fr-FR", de: "de-DE" };
/** Stop listening on our own after this long, even if the player never taps "done". */
export const MAX_LISTEN_MS = 15_000;

function ctor(): RecognitionCtor | undefined {
  const g = globalThis as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return g.SpeechRecognition ?? g.webkitSpeechRecognition;
}

export const canListen = () => ctor() !== undefined;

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

export function listen(lang: string, onPartial?: (text: string) => void, now: () => number = () => Date.now()): Listening {
  const Ctor = ctor();
  if (!Ctor) return { result: Promise.reject(new Error("Speech recognition isn't available in this browser")), stop: () => {} };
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
