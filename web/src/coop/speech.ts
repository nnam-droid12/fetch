/**
 * Speech to text for the co-op Handler, via the browser's Web Speech API (Chrome desktop and Android).
 * Note: Chrome's recognizer may use Google's speech service; only the transcript is used, never audio.
 */
interface RecognitionResult {
  0: { transcript: string };
  isFinal: boolean;
}
interface RecognitionEvent {
  results: ArrayLike<RecognitionResult>;
}
interface Recognition {
  lang: string;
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

function ctor(): RecognitionCtor | undefined {
  const g = globalThis as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return g.SpeechRecognition ?? g.webkitSpeechRecognition;
}

export const canListen = () => ctor() !== undefined;

export interface Listening {
  /** Resolves with the final transcript ("" if nothing was heard). */
  result: Promise<string>;
  stop: () => void;
  /** Live partial transcript. */
  onPartial?: (text: string) => void;
}

export function listen(lang: string, onPartial?: (text: string) => void): Listening {
  const Ctor = ctor();
  if (!Ctor) return { result: Promise.reject(new Error("Speech recognition isn't available in this browser")), stop: () => {} };
  const rec = new Ctor();
  rec.lang = BCP47[lang] ?? lang;
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  let text = "";
  const result = new Promise<string>((resolve, reject) => {
    rec.onresult = (e) => {
      text = Array.from(e.results)
        .map((r) => r[0].transcript)
        .join(" ")
        .trim();
      onPartial?.(text);
    };
    rec.onerror = (e) => (e.error === "no-speech" ? resolve("") : reject(new Error(`Speech recognition: ${e.error}`)));
    rec.onend = () => resolve(text);
  });
  rec.start();
  return { result, stop: () => rec.stop(), onPartial };
}
