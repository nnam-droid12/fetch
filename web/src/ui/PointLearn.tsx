import { useEffect, useRef, useState } from "react";
import { InferenceSource } from "firebase/ai";
import { nameObject, type Named } from "../ai/nameObject";
import type { CallLog } from "../ai/router";
import { captureJpeg, openCamera } from "../camera";
import { chime, speakWithDevice } from "../audio/voice";
import { EngineBar } from "./EngineBar";
import type { Stage } from "../ai/policy";
import { useFrameChecker } from "../game/useFrameChecker";
import { cfg } from "../config";
import { getProgress, recordWord } from "../progress/store";
import { fold, tokens, type Language, type Level } from "../mission/level";

type Phase = "look" | "naming" | "named" | "doing" | "done";
const PRAISE: Record<Language, string> = { es: "¡Perfecto!", fr: "Parfait !", de: "Perfekt!" };
const ARTICLES = new Set(["el", "la", "los", "las", "un", "una", "le", "les", "un", "une", "des", "der", "die", "das", "ein", "eine"]);

/** "la taza" → "taza", "l'eau" → "eau": the word stored for review. */
export function lemmaOf(word: string): string {
  const t = tokens(word.replace(/^l['’]/i, "")).filter((w, i, all) => !(i === 0 && all.length > 1 && ARTICLES.has(fold(w))));
  return t.join(" ").toLowerCase();
}

/**
 * Point and learn: hold up anything everyday, hear its name in the language you're learning, then do a
 * one-line command with it. Naming and checking both run on the device when Gemini Nano is ready.
 */
const LEARN_STAGES: Stage[] = ["name_object", "frame_check"];

export function PointLearn({ onExit }: { onExit: () => void }) {
  const { language: lang, level } = getProgress().settings;
  const language = lang as Language;
  const videoRef = useRef<HTMLVideoElement>(null);
  const [cameraError, setCameraError] = useState<string>();
  const [phase, setPhase] = useState<Phase>("look");
  const [named, setNamed] = useState<Named>();
  const [message, setMessage] = useState<string>();
  const [log, setLog] = useState<CallLog>();
  const [learned, setLearned] = useState<string[]>([]);

  useEffect(() => {
    let stream: MediaStream | undefined;
    let cancelled = false;
    const video = videoRef.current;
    if (!video) return;
    openCamera(video)
      .then((s) => {
        stream = s;
        if (cancelled) s.getTracks().forEach((t) => t.stop());
      })
      .catch((e: unknown) => !cancelled && setCameraError(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  async function look() {
    const video = videoRef.current;
    if (!video?.videoWidth) return;
    setMessage(undefined);
    setPhase("naming");
    const { result, log: l } = await nameObject(captureJpeg(video), language, level as Level);
    setLog(l);
    if ("named" in result) {
      setNamed(result.named);
      setPhase("named");
      await speakWithDevice(result.named.word, language, 0.85).done;
      await speakWithDevice(result.named.command, language, 0.9).done;
      setPhase("doing");
    } else {
      setMessage("refused" in result ? result.refused : result.unsure);
      setPhase("look");
    }
  }

  const checker = useFrameChecker({
    videoRef,
    question: named?.visualCheck ?? "",
    stepKey: named?.command ?? "",
    active: phase === "doing",
    isFinalStep: false,
    threshold: cfg("check_confidence_threshold"),
    onPass: () => {
      if (!named) return;
      chime();
      const lemma = lemmaOf(named.word);
      recordWord(language, lemma, "proven", named.commandEn);
      setLearned((w) => [...new Set([...w, named.word])]);
      setPhase("done");
      speakWithDevice(PRAISE[language], language);
    },
  });

  const ran = log?.ranOn;
  return (
    <main className="play point-learn">
      <video ref={videoRef} className={`feed ${checker.inFlight || phase === "naming" ? "checking" : ""}`} playsInline muted />
      <header className="play-top">
        <button className="icon" onClick={onExit} aria-label="Leave point and learn">
          ←
        </button>
        <p className="eyebrow">Point and learn</p>
      </header>
      {!cameraError && <EngineBar stages={LEARN_STAGES} />}

      <div className="play-bottom">
        {cameraError && <p className="nudge">Camera unavailable: {cameraError}</p>}
        <section className="speaker-card learn-card" aria-live="polite">
          {(phase === "look" || phase === "naming") && (
            <>
              <h2>Hold up something everyday.</h2>
              <p className="small">A cup, a book, a pen, a shoe… I&apos;ll tell you its name, then you&apos;ll do something with it.</p>
              <button className="cta" onClick={() => void look()} disabled={phase === "naming" || !!cameraError}>
                {phase === "naming" ? "Looking…" : "What's this?"}
              </button>
            </>
          )}
          {named && (phase === "named" || phase === "doing") && (
            <>
              <p className="learn-word" lang={language}>
                {named.word}
              </p>
              <p className="learn-command" lang={language}>
                {named.command} <span className="small">({named.commandEn})</span>
              </p>
              {phase === "doing" && <p className="small">Do it — the camera is checking.</p>}
            </>
          )}
          {phase === "done" && named && (
            <>
              <p className="learn-word ok">✓ {PRAISE[language]}</p>
              <p className="small">
                <b lang={language}>{named.word}</b> is in your words now, with a review scheduled.
              </p>
              <button
                className="cta"
                onClick={() => {
                  setNamed(undefined);
                  setPhase("look");
                }}
              >
                Another one
              </button>
            </>
          )}
          {message && <p className="nudge">{message}</p>}
          {learned.length > 0 && <p className="small">Learned here: {learned.join(" · ")}</p>}
        </section>
        <div className="play-status">
          {ran && ran !== "unknown" && (
            <span className={`badge ${ran === InferenceSource.ON_DEVICE ? "device" : "cloud"}`}>
              {ran === InferenceSource.ON_DEVICE ? "ON-DEVICE" : "CLOUD"} · {log?.latencyMs} ms
            </span>
          )}
          {checker.paused && phase === "doing" && <span className="nudge">Paused: {checker.paused}.</span>}
        </div>
      </div>
    </main>
  );
}
