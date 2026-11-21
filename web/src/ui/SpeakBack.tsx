import { useEffect, useRef, useState } from "react";
import { ASK, judgeSpeakBack, type SpeakBackVerdict } from "../ai/speakBack";
import { hear, installOnDeviceSpeech, speechWhere, type Listening, type SpeechWhere } from "../coop/speech";
import { speakWithDevice } from "../audio/voice";
import { tokens, type Language, type Level } from "../mission/level";
import type { Step as MissionStep } from "../mission/types";

export interface SpeakBackResult {
  understood: boolean;
  skipped: boolean;
}

type Stage = "ask" | "listening" | "judging" | "verdict";

/**
 * "Say what you did": after the step passes, the character asks what you did; you answer out loud in the
 * target language. Speech becomes text on the device where Chrome supports it; a text model judges it.
 */
export function SpeakBack({
  step,
  language,
  level,
  speaker,
  onDone,
}: {
  step: MissionStep;
  language: Language;
  level: Level;
  speaker: string;
  onDone: (r: SpeakBackResult) => void;
}) {
  const [stage, setStage] = useState<Stage>("ask");
  const [where, setWhere] = useState<SpeechWhere>();
  const [installing, setInstalling] = useState(false);
  const [heard, setHeard] = useState("");
  const [verdict, setVerdict] = useState<SpeakBackVerdict>();
  const [tries, setTries] = useState(0);
  const listening = useRef<Listening>(null);

  useEffect(() => {
    void speechWhere(language).then(setWhere);
    const p = speakWithDevice(ASK[language], language);
    return () => {
      p.stop();
      listening.current?.stop();
    };
  }, [language]);

  async function start() {
    setHeard("");
    setStage("listening");
    const l = hear(language, where, setHeard);
    listening.current = l;
    const text = await l.result.catch(() => "");
    listening.current = null;
    setHeard(text);
    setStage("judging");
    const { verdict: v } = await judgeSpeakBack({ line: step.line, lineEn: step.line_en, heard: text, language, level, exempt: [...step.new_words, ...tokens(step.line)] });
    setVerdict(v);
    setTries((t) => t + 1);
    setStage("verdict");
    if (v.better) speakWithDevice(v.better, language, 0.9);
  }

  async function keepSpeechOnDevice() {
    setInstalling(true);
    const ok = await installOnDeviceSpeech(language);
    setInstalling(false);
    setWhere(ok ? "on-device" : await speechWhere(language));
  }

  return (
    <section className="speakback" role="dialog" aria-label="Say what you did">
      <p className="eyebrow">{speaker} asks</p>
      <h2 lang={language}>{ASK[language]}</h2>
      <p className="small">Say what you just did, out loud, in the language you&apos;re learning.</p>

      {where && where !== "none" && (
        <p className="speech-where">
          <span className={`badge ${where === "on-device" ? "device" : "cloud"}`}>
            {where === "on-device" ? "SPEECH: ON THIS DEVICE" : "SPEECH: GEMINI, CLOUD"}
          </span>
          {where === "downloadable" && (
            <button className="link" disabled={installing} onClick={() => void keepSpeechOnDevice()}>
              {installing ? "Downloading the speech pack…" : "Keep my voice on this device (one-time download)"}
            </button>
          )}
        </p>
      )}

      {stage === "ask" && (
        <div className="row-buttons">
          <button className="cta" onClick={() => void start()}>
            🎤 Answer
          </button>
          <button className="ghost" onClick={() => onDone({ understood: false, skipped: true })}>
            Skip
          </button>
        </div>
      )}

      {stage === "listening" && (
        <>
          <p className="heard" lang={language} aria-live="polite">
            {heard || (where === "on-device" ? "Listening…" : "Recording… tap Done when you've finished")}
          </p>
          <button className="cta" onClick={() => listening.current?.stop()}>
            Done
          </button>
        </>
      )}

      {stage === "judging" && <p className="heard">{where === "on-device" ? "Checking what you said…" : "Gemini is listening to your recording…"}</p>}

      {stage === "verdict" && verdict && (
        <>
          <p className="heard" lang={language}>
            “{heard || "…"}”
          </p>
          <p className={`verdict ${verdict.understood ? "ok" : "no"}`}>
            {verdict.understood ? "✓ That's what you did!" : heard ? "Not quite what you did." : "I didn't hear anything."}
          </p>
          {verdict.better && (
            <p className="better">
              Say it like this: <b lang={language}>{verdict.better}</b>
            </p>
          )}
          {verdict.tip && <p className="small">{verdict.tip}</p>}
          <div className="row-buttons">
            {!verdict.understood && tries < 2 && (
              <button className="ghost" onClick={() => void start()}>
                Try again
              </button>
            )}
            <button className="cta" onClick={() => onDone({ understood: verdict.understood, skipped: false })}>
              Continue
            </button>
          </div>
        </>
      )}
    </section>
  );
}
