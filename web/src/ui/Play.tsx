import { useCallback, useEffect, useRef, useState } from "react";
import { InferenceSource } from "firebase/ai";
import { castById, clipUrl, type Mission } from "../mission/types";
import { openCamera } from "../camera";
import { chime, playLine, preload, type Playing } from "../audio/voice";
import { useFrameChecker } from "../game/useFrameChecker";
import { POINTS, rungAt, stepOutcome, type Outcome } from "../game/helpLadder";
import { Portrait } from "./Portrait";
import { EngineBar } from "./EngineBar";
import type { Stage } from "../ai/policy";
import { HowItWorks } from "./HowItWorks";
import { cfg } from "../config";
import { getProgress } from "../progress/store";
import { useReplayChecker } from "../replay/useReplayChecker";
import { coach } from "../ai/coach";
import { asksAfter } from "../ai/speakBack";
import { canHear } from "../coop/speech";
import { SpeakBack, type SpeakBackResult } from "./SpeakBack";
import { useVoiceCommands } from "../game/useVoiceCommands";
import { COMMAND_HINT, type VoiceCommand } from "../game/voiceCommands";
import { installOnDeviceSpeech } from "../coop/speech";
import { tokens, type Language, type Level } from "../mission/level";
import type { ReplayBundle, ReplayEvent } from "../replay/replay";
import themes from "../../../shared/themes.json";

const THEME_COLOR: Record<string, string> = Object.fromEntries(themes.map((t) => [t.id, t.color]));

export interface WordResult {
  lemma: string;
  outcome: Outcome;
  gloss: string;
}

export interface MissionResult {
  proofFrames: { stepId: string; jpeg: string }[];
  words: WordResult[];
  points: number;
  maxPoints: number;
  seconds: number;
  /** "Say what you did": how many times it was asked, and how many answers described the action. */
  spoken: { asked: number; understood: number };
  /** A recorded session played back: the scorecard makes no model calls either. */
  replay?: boolean;
  /** Wall-clock start (Date.now()), so the receipt counts only this mission's model calls. */
  startedAt: number;
  /** Present when this session was recorded for Replay mode. */
  recording?: { video: Blob; bundle: ReplayBundle };
}

/** Replay a recorded session (no camera, no model calls) instead of playing live. */
export interface ReplaySource {
  bundle: ReplayBundle;
  videoUrl: string;
}

type Phase = "camera" | "speaking" | "acting" | "success" | "speakback" | "finale";
interface Help {
  slowPlayed: boolean;
  transcript: boolean;
  translation: boolean;
}
const NO_HELP: Help = { slowPlayed: false, transcript: false, translation: false };

const CAMERA_CHECKS: Stage[] = ["frame_check", "tie_break"];

export function Play({
  mission,
  onDone,
  onExit,
  replay,
  record = false,
}: {
  mission: Mission;
  onDone: (r: MissionResult) => void;
  onExit: () => void;
  replay?: ReplaySource;
  record?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [cameraError, setCameraError] = useState<string>();
  const [phase, setPhase] = useState<Phase>("camera");
  const [stepIndex, setStepIndex] = useState(0);
  const [plays, setPlays] = useState(1);
  const [level, setLevel] = useState(0);
  const [showHow, setShowHow] = useState(false);
  const [toast, setToast] = useState<string>();
  const [help, setHelp] = useState<Help>(NO_HELP);
  const [elapsed, setElapsed] = useState(0);
  const playing = useRef<Playing | null>(null);
  const proof = useRef<MissionResult["proofFrames"]>([]);
  const words = useRef<WordResult[]>([]);
  const points = useRef(0);
  const started = useRef(0);
  const startedAt = useRef(0);
  const spoken = useRef({ asked: 0, understood: 0 });
  const speakBackDone = useRef<(r: SpeakBackResult) => void>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const recordStart = useRef(0);
  const recorded = useRef<ReplayEvent[]>([]);
  const { voiceRate, proofFrames, speakBack: speakBackSetting, handsFree, captionsAlways } = getProgress().settings;
  const speakBackOn = speakBackSetting !== false;

  const step = mission.steps[stepIndex];
  const speaker = step ? castById(mission, step.speaker) : mission.cast[0];
  const isFinal = stepIndex === mission.steps.length - 1;
  const ladder = { slowMs: cfg("help_slow_ms"), transcriptMs: cfg("help_transcript_ms"), translationMs: cfg("help_translation_ms") };
  const rung = phase === "acting" ? rungAt(elapsed, ladder) : 0;


  // Camera on mount; release on unmount.
  useEffect(() => {
    let stream: MediaStream | undefined;
    started.current = performance.now();
    startedAt.current = Date.now();
    const video = videoRef.current;
    if (!video) return;
    // A superseded attempt (unmount, or React StrictMode's double mount) must not report an error
    // or keep its camera stream.
    let cancelled = false;
    if (replay) {
      // Replay: the recorded session video stands in for the camera. Muted: the game's own voices play.
      video.srcObject = null;
      video.src = replay.videoUrl;
      video.muted = true;
      void video.play().then(() => !cancelled && setPhase("speaking"), (e: unknown) => setCameraError(String(e)));
    } else
    openCamera(video)
      .then((s) => {
        stream = s;
        if (cancelled) s.getTracks().forEach((t) => t.stop());
        else {
          if (record && typeof MediaRecorder !== "undefined") {
            const rec = new MediaRecorder(s, { mimeType: MediaRecorder.isTypeSupported("video/webm;codecs=vp9") ? "video/webm;codecs=vp9" : "video/webm", videoBitsPerSecond: 900_000 });
            rec.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
            rec.start(1000);
            recorder.current = rec;
            recordStart.current = performance.now();
          }
          setPhase("speaking");
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) setCameraError(e instanceof Error ? e.message : String(e));
      });
    void preload([
      ...mission.steps.flatMap((s) => [clipUrl(mission, s.id), clipUrl(mission, `${s.id}-simple`)]),
      ...mission.praise.map((p) => clipUrl(mission, p.id)),
      clipUrl(mission, mission.finale.id),
    ]);
    return () => {
      cancelled = true;
      if (recorder.current?.state === "recording") recorder.current.stop();
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [mission, replay, record]);

  const speak = useCallback(
    async (clipId: string, text: string, rate = voiceRate) => {
      playing.current?.stop();
      try {
        const p = await playLine(clipUrl(mission, clipId), text, mission.language, rate);
        playing.current = p;
        let raf = 0;
        const loop = () => {
          setLevel(p.level());
          raf = requestAnimationFrame(loop);
        };
        loop();
        await p.done;
        cancelAnimationFrame(raf);
      } catch (e) {
        setToast(`Couldn't play the voice line (${e instanceof Error ? e.message : e}).`);
      }
      setLevel(0);
    },
    [mission, voiceRate],
  );

  // Each new step: the character speaks, then you act.
  useEffect(() => {
    if (phase !== "speaking" || !step) return;
    let cancelled = false;
    // A short beat before the character speaks (also keeps state updates out of the effect body).
    const t = window.setTimeout(() => {
      void speak(step.id, step.line).then(() => {
        if (!cancelled) setPhase("acting");
      });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [phase, step, speak]);

  // Help ladder clock: runs only while the player is acting on the current step.
  useEffect(() => {
    if (phase !== "acting") return;
    const t0 = performance.now();
    const id = window.setInterval(() => setElapsed(performance.now() - t0), 500);
    return () => window.clearInterval(id);
  }, [phase, stepIndex]);

  // Rung 1: play the slower, simpler version once.
  useEffect(() => {
    if (rung < 1 || help.slowPlayed || !step) return;
    const t = window.setTimeout(() => {
      setHelp((h) => ({ ...h, slowPlayed: true }));
      void speak(`${step.id}-simple`, step.line_simple, Math.min(voiceRate, 0.9));
    }, 0);
    return () => window.clearTimeout(t);
  }, [rung, help.slowPlayed, step, speak, voiceRate]);

  /** Stop recording (if any) and package the video + decisions as a Replay bundle. */
  const finishRecording = useCallback(async (): Promise<MissionResult["recording"]> => {
    const rec = recorder.current;
    if (!rec) return undefined;
    const video = await new Promise<Blob>((resolve) => {
      rec.onstop = () => resolve(new Blob(chunks.current, { type: "video/webm" }));
      if (rec.state === "recording") rec.stop();
      else resolve(new Blob(chunks.current, { type: "video/webm" }));
    });
    recorder.current = null;
    return {
      video,
      bundle: { version: 1, missionId: mission.id, recordedAt: new Date().toISOString(), device: navigator.userAgent, video: "session.webm", events: recorded.current },
    };
  }, [mission.id]);

  const onPass = useCallback(
    (jpeg: string, selfReported = false) => {
      if (!step) return;
      if (proofFrames && jpeg) proof.current.push({ stepId: step.id, jpeg });
      // A step nobody could check counts as "shaky" at best: it was never proven by the camera.
      const outcome = selfReported ? (stepOutcome(help) === "missed" ? "missed" : "shaky") : stepOutcome(help);
      points.current += POINTS[outcome];
      words.current.push(...step.new_words.map((lemma) => ({ lemma, outcome, gloss: step.line_en })));
      setPhase("success");
      chime();
      const praise = mission.praise[stepIndex % mission.praise.length];
      void (async () => {
        if (praise) await speak(praise.id, praise.line);
        await new Promise((r) => setTimeout(r, 500));
        if (!replay && speakBackOn && canHear() && asksAfter(stepIndex, mission.steps.length, cfg("speak_back_every"))) {
          setPhase("speakback");
          const r = await new Promise<SpeakBackResult>((resolve) => (speakBackDone.current = resolve));
          if (!r.skipped) {
            spoken.current.asked++;
            if (r.understood) {
              spoken.current.understood++;
              points.current += 1;
            }
          }
        }
        if (isFinal) {
          setPhase("finale");
          await speak(mission.finale.id, mission.finale.line);
          onDone({
            proofFrames: proof.current,
            words: words.current,
            points: points.current,
            maxPoints: mission.steps.length * POINTS.proven,
            seconds: Math.round((performance.now() - started.current) / 1000),
            startedAt: startedAt.current,
            spoken: spoken.current,
            replay: !!replay,
            recording: await finishRecording(),
          });
        } else {
          setStepIndex((i) => i + 1);
          setPlays(1);
          setHelp(NO_HELP);
          setElapsed(0);
          setPhase("speaking");
        }
      })();
    },
    [step, stepIndex, isFinal, mission, speak, onDone, help, proofFrames, finishRecording, replay, speakBackOn],
  );

  const liveChecker = useFrameChecker({
    videoRef,
    question: step?.visual_check ?? "",
    stepKey: step?.id ?? "",
    active: phase === "acting" && !replay,
    isFinalStep: isFinal,
    threshold: cfg("check_confidence_threshold"),
    onPass,
    onCheck: record
      ? ({ stage, log, check }) =>
          recorded.current.push({
            t: Math.round(performance.now() - recordStart.current),
            step: stepIndex,
            stage,
            ranOn: log.ranOn,
            latencyMs: log.latencyMs,
            check,
          })
      : undefined,
  });
  const replayChecker = useReplayChecker({
    videoRef,
    events: replay?.bundle.events ?? [],
    step: stepIndex,
    active: phase === "acting" && !!replay,
    threshold: cfg("check_confidence_threshold"),
    onPass,
  });
  const checker = replay ? replayChecker : liveChecker;

  // On-device coach: when the camera says "not yet", Gemini Nano writes a short hint in the target language.
  const [hint, setHint] = useState<{ stepId: string; text: string }>();
  const lastCoach = useRef(0);
  const problem = phase === "acting" && !replay && checker.lastCheck && !checker.lastCheck.done ? checker.lastCheck.problem : undefined;
  useEffect(() => {
    if (!problem || !step || performance.now() - lastCoach.current < 8000) return;
    lastCoach.current = performance.now();
    const stepId = step.id;
    void coach({
      line: step.line,
      problem,
      seen: checker.lastCheck?.seen ?? "",
      language: mission.language as Language,
      level: (mission.level as Level) ?? "A1",
      exempt: [...step.new_words, ...tokens(step.line)],
    }).then((r) => r.hint && setHint({ stepId, text: r.hint }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [problem, step?.id]);

  const replayLine = async () => {
    if (!step || phase !== "acting") return;
    setPlays((n) => n + 1);
    await speak(step.id, step.line);
  };

  const ranOn = checker.lastLog?.ranOn;
  const cloud = ranOn === InferenceSource.IN_CLOUD;
  const status = checker.confirming
    ? "Double-checking in the cloud…"
    : checker.inFlight
      ? cloud
        ? "Checking in the cloud… (about 10 s)"
        : "Watching…"
      : phase === "acting"
        ? "Your move"
        : "";
  const canShowWords = phase === "acting" && !help.transcript && (plays >= 3 || rung >= 2);
  // A step that needs an object the player doesn't own can be skipped (counted as not checked).
  const canSkip = phase === "acting" && rung >= 1 && (step?.objects.length ?? 0) > 0 && !replay;
  const canTranslate = phase === "acting" && !help.translation && rung >= 3;

  // Hands-free: the same actions as the buttons, by voice, only when the button would be available.
  const [heardCommand, setHeardCommand] = useState<string>();
  const onVoice = (c: VoiceCommand) => {
    if (!step) return;
    const say = (m: string) => setHeardCommand(m);
    if (c === "again") {
      say("Heard: again");
      void replayLine();
    } else if (c === "slower") {
      say("Heard: slower");
      setHelp((h) => ({ ...h, slowPlayed: true }));
      void speak(`${step.id}-simple`, step.line_simple, Math.min(voiceRate, 0.9));
    } else if (c === "words") {
      if (canShowWords || captionsAlways) setHelp((h) => ({ ...h, transcript: true }));
      say(canShowWords || captionsAlways ? "Heard: words" : "Words unlock after three listens");
    } else if (c === "english") {
      if (canTranslate) setHelp((h) => ({ ...h, transcript: true, translation: true }));
      say(canTranslate ? "Heard: English" : "English unlocks a little later");
    } else if (c === "skip") {
      if (canSkip) onPass("", true);
      say(canSkip ? "Heard: skip" : "Skip unlocks after a few seconds");
    }
  };
  const handsFreeState = useVoiceCommands({ enabled: !!handsFree && !replay, active: phase === "acting", lang: mission.language, onCommand: onVoice });

  return (
    <main className={`play phase-${phase}`}>
      <video ref={videoRef} className={`feed ${checker.inFlight ? "checking" : ""}`} playsInline muted />

      {replay && (
        <p className="replay-banner" role="note">
          REPLAY — a recorded session ({new Date(replay.bundle.recordedAt).toLocaleDateString()}) played through the real game logic. Not live.
        </p>
      )}
      <header className="play-top">
        <button className="icon" onClick={onExit} aria-label="Leave mission">
          ←
        </button>
        <ol className="progress" aria-label={`Step ${stepIndex + 1} of ${mission.steps.length}`}>
          {mission.steps.map((s, i) => (
            <li key={s.id} className={i < stepIndex || (i === stepIndex && phase === "success") ? "done" : i === stepIndex ? "now" : ""} />
          ))}
        </ol>
        <button className="pill" onClick={() => setShowHow((v) => !v)} aria-expanded={showHow}>
          How it works
        </button>
      </header>

      {!replay && !cameraError && <EngineBar stages={CAMERA_CHECKS} />}

      {cameraError && (
        <div className="overlay-msg" role="alert">
          <h2>Fetch needs your camera</h2>
          <p>
            The camera shows the AI what you did. Allow camera access in your browser's address bar, then try again.
          </p>
          <p className="small">({cameraError})</p>
          <button className="cta" onClick={() => location.reload()}>
            Try again
          </button>
        </div>
      )}

      {phase === "speakback" && step && (
        <SpeakBack
          key={step.id}
          step={step}
          language={mission.language as Language}
          level={(mission.level as Level) ?? "A1"}
          speaker={speaker?.name ?? ""}
          onDone={(r) => speakBackDone.current?.(r)}
        />
      )}

      {phase === "success" && (
        <div className="success" aria-live="assertive">
          <div className="tick">✓</div>
          <p>{mission.praise[stepIndex % mission.praise.length]?.line}</p>
        </div>
      )}

      <div className="play-bottom">
      {step && !cameraError && (
        <section style={{ ["--theme" as string]: THEME_COLOR[mission.theme] ?? "var(--amber)" }} className={`speaker-card ${level > 0.02 ? "talking" : ""}`} key={step.id}>
          <Portrait id={speaker?.id ?? "lola"} talking={level > 0.05} />
          <div className="speaker-body">
            <p className="speaker-name">
              {speaker?.name} <span>· {speaker?.role}</span>
            </p>
            <div className="wave" aria-hidden="true">
              {Array.from({ length: 18 }, (_, i) => (
                <span key={i} style={{ transform: `scaleY(${0.15 + level * (0.6 + 0.4 * Math.sin(i * 1.7 + level * 9))})` }} />
              ))}
            </div>
            {(help.transcript || captionsAlways) && <p className="transcript">“{step.line}”</p>}
            {help.translation && <p className="translation">{step.line_en}</p>}
            {!help.transcript && !captionsAlways && (
              <p className="hint">
                {help.slowPlayed ? "That was the slow version. Listen again with ↻." : "Listening game — no subtitles yet."}
              </p>
            )}
            {(canShowWords || canTranslate || canSkip) && (
              <div className="help-buttons">
                {canShowWords && (
                  <button className="ghost" onClick={() => setHelp((h) => ({ ...h, transcript: true }))}>
                    Show words <span className="cost">−2 pts</span>
                  </button>
                )}
                {canTranslate && (
                  <button className="ghost" onClick={() => setHelp((h) => ({ ...h, transcript: true, translation: true }))}>
                    Show English <span className="cost">word marked missed</span>
                  </button>
                )}
                {canSkip && (
                  <button className="ghost" onClick={() => onPass("", true)}>
                    I don&apos;t have this — skip <span className="cost">not checked</span>
                  </button>
                )}
              </div>
            )}
          </div>
          <button className="replay" onClick={() => void replayLine()} disabled={phase !== "acting"} aria-label="Replay line">
            ↻
          </button>
        </section>
      )}

      <footer className="play-status" aria-live="polite">
        {status && <span className="status-text">{status}</span>}
        {handsFreeState === "listening" && phase === "acting" && (
          <span className="handsfree" title="Recognised on this device; your voice isn't sent anywhere">
            🎙 Hands-free · {COMMAND_HINT}
          </span>
        )}
        {handsFreeState === "needs-pack" && (
          <button className="link" onClick={() => void installOnDeviceSpeech(mission.language)}>
            Hands-free needs Chrome&apos;s on-device speech pack — download it
          </button>
        )}
        {handsFreeState === "unavailable" && <span className="nudge">Hands-free needs on-device speech recognition, which this browser doesn&apos;t have.</span>}
        {heardCommand && phase === "acting" && <span className="status-text">{heardCommand}</span>}
        {checker.lastLog && replay && (
          <span className="badge replay" title="Recorded decision, played back — not a live check">
            REPLAY · recorded {ranOn === InferenceSource.ON_DEVICE ? "on-device" : "in cloud"} · {checker.lastLog.latencyMs} ms
          </span>
        )}
        {checker.lastLog && !replay && (
          <span className={`badge ${ranOn === InferenceSource.ON_DEVICE ? "device" : cloud ? "cloud" : "fail"}`}>
            {ranOn === InferenceSource.ON_DEVICE ? "ON-DEVICE" : cloud ? "CLOUD" : "CHECK FAILED"} · {checker.lastLog.latencyMs} ms
          </span>
        )}
        {record && !replay && <span className="badge rec">● REC</span>}
        {phase === "acting" && checker.lastCheck && !checker.lastCheck.done && checker.lastCheck.problem && (
          <span className="nudge">Not yet — {checker.lastCheck.problem}</span>
        )}
        {phase === "acting" && hint && hint.stepId === step?.id && (
          <span className="nudge coach" lang={mission.language}>
            <span className="badge device">ON-DEVICE COACH</span> {hint.text}
          </span>
        )}
        {checker.deviceDistrusted && <span className="nudge">On-device AI gave unusable answers — checking in the cloud instead.</span>}
        {checker.paused && phase === "acting" && (
          <span className="nudge">
            Paused: {checker.paused}.{" "}
            <button className="link" onClick={() => onPass("", true)}>
              I did it (not checked)
            </button>
          </span>
        )}
        {checker.lastLog?.error && /app.?check/i.test(checker.lastLog.error) && (
          <span className="nudge">
            This browser couldn't be verified (App Check), so cloud checks are paused. Try reloading, or another browser.
          </span>
        )}
        {checker.lastLog?.error && /quota|429|RESOURCE_EXHAUSTED/i.test(checker.lastLog.error) && (
          <span className="nudge">The free cloud quota is used up for now. Checks resume later; on-device checks aren't affected.</span>
        )}
        <span className="votes" aria-label={`${checker.vote.yes} of 3 checks agree`}>
          {[0, 1, 2].map((i) => (
            <i key={i} className={checker.vote.recent[i] === undefined ? "" : checker.vote.recent[i] ? "yes" : "no"} />
          ))}
        </span>
      </footer>
      </div>

      {toast && (
        <div className="toast" role="status" onClick={() => setToast(undefined)}>
          {toast}
        </div>
      )}
      {showHow && <HowItWorks onClose={() => setShowHow(false)} />}
    </main>
  );
}
