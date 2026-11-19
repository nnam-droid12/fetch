import { useCallback, useEffect, useRef, useState } from "react";
import { InferenceSource } from "firebase/ai";
import { castById, clipUrl, type Mission } from "../mission/types";
import { openCamera } from "../camera";
import { chime, playLine, preload, type Playing } from "../audio/voice";
import { useFrameChecker } from "../game/useFrameChecker";
import { Portrait } from "./Portrait";
import { HowItWorks } from "./HowItWorks";

export interface MissionResult {
  proofFrames: { stepId: string; jpeg: string }[];
  provenWords: string[];
  seconds: number;
}

type Phase = "camera" | "speaking" | "acting" | "success" | "finale";

const CONFIDENCE_THRESHOLD = 0.6; // Remote Config in M3

export function Play({ mission, onDone, onExit }: { mission: Mission; onDone: (r: MissionResult) => void; onExit: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [cameraError, setCameraError] = useState<string>();
  const [phase, setPhase] = useState<Phase>("camera");
  const [stepIndex, setStepIndex] = useState(0);
  const [plays, setPlays] = useState(1);
  const [level, setLevel] = useState(0);
  const [showHow, setShowHow] = useState(false);
  const [toast, setToast] = useState<string>();
  const playing = useRef<Playing | null>(null);
  const proof = useRef<MissionResult["proofFrames"]>([]);
  const started = useRef(0);

  const step = mission.steps[stepIndex];
  const speaker = step ? castById(mission, step.speaker) : mission.cast[0];
  const isFinal = stepIndex === mission.steps.length - 1;

  // Camera on mount; release on unmount.
  useEffect(() => {
    let stream: MediaStream | undefined;
    started.current = performance.now();
    const video = videoRef.current;
    if (!video) return;
    // A superseded attempt (unmount, or React StrictMode's double mount) must not report an error
    // or keep its camera stream.
    let cancelled = false;
    openCamera(video)
      .then((s) => {
        stream = s;
        if (cancelled) s.getTracks().forEach((t) => t.stop());
        else setPhase("speaking");
      })
      .catch((e: unknown) => {
        if (!cancelled) setCameraError(e instanceof Error ? e.message : String(e));
      });
    void preload([
      ...mission.steps.map((s) => clipUrl(mission, s.id)),
      ...mission.praise.map((p) => clipUrl(mission, p.id)),
      clipUrl(mission, mission.finale.id),
    ]);
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [mission]);

  const speak = useCallback(async (clipId: string, text: string) => {
    playing.current?.stop();
    try {
      const p = await playLine(clipUrl(mission, clipId), text, mission.language);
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
  }, [mission]);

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

  const onPass = useCallback(
    (jpeg: string) => {
      if (!step) return;
      proof.current.push({ stepId: step.id, jpeg });
      setPhase("success");
      chime();
      const praise = mission.praise[stepIndex % mission.praise.length];
      void (async () => {
        if (praise) await speak(praise.id, praise.line);
        await new Promise((r) => setTimeout(r, 500));
        if (isFinal) {
          setPhase("finale");
          await speak(mission.finale.id, mission.finale.line);
          onDone({
            proofFrames: proof.current,
            provenWords: mission.steps.flatMap((s) => s.new_words),
            seconds: Math.round((performance.now() - started.current) / 1000),
          });
        } else {
          setStepIndex((i) => i + 1);
          setPlays(1);
          setPhase("speaking");
        }
      })();
    },
    [step, stepIndex, isFinal, mission, speak, onDone],
  );

  const checker = useFrameChecker({
    videoRef,
    question: step?.visual_check ?? "",
    stepKey: step?.id ?? "",
    active: phase === "acting",
    isFinalStep: isFinal,
    threshold: CONFIDENCE_THRESHOLD,
    onPass,
  });

  const replay = async () => {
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

  return (
    <main className={`play phase-${phase}`}>
      <video ref={videoRef} className={`feed ${checker.inFlight ? "checking" : ""}`} playsInline muted />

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

      {phase === "success" && (
        <div className="success" aria-live="assertive">
          <div className="tick">✓</div>
          <p>{mission.praise[stepIndex % mission.praise.length]?.line}</p>
        </div>
      )}

      {step && !cameraError && (
        <section className={`speaker-card ${level > 0.02 ? "talking" : ""}`} key={step.id}>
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
            {plays >= 3 ? (
              <p className="transcript">“{step.line}”</p>
            ) : (
              <p className="hint">Listening game: words appear after 2 replays.</p>
            )}
          </div>
          <button className="replay" onClick={() => void replay()} disabled={phase !== "acting"} aria-label="Replay line">
            ↻
          </button>
        </section>
      )}

      <footer className="play-status" aria-live="polite">
        {status && <span className="status-text">{status}</span>}
        {checker.lastLog && (
          <span className={`badge ${ranOn === InferenceSource.ON_DEVICE ? "device" : cloud ? "cloud" : "fail"}`}>
            {ranOn === InferenceSource.ON_DEVICE ? "ON-DEVICE" : cloud ? "CLOUD" : "CHECK FAILED"} · {checker.lastLog.latencyMs} ms
          </span>
        )}
        {phase === "acting" && checker.lastCheck && !checker.lastCheck.done && checker.lastCheck.problem && (
          <span className="nudge">Not yet — {checker.lastCheck.problem}</span>
        )}
        {checker.deviceDistrusted && <span className="nudge">On-device AI gave unusable answers — checking in the cloud instead.</span>}
        <span className="votes" aria-label={`${checker.vote.yes} of 3 checks agree`}>
          {[0, 1, 2].map((i) => (
            <i key={i} className={checker.vote.recent[i] === undefined ? "" : checker.vote.recent[i] ? "yes" : "no"} />
          ))}
        </span>
      </footer>

      {toast && (
        <div className="toast" role="status" onClick={() => setToast(undefined)}>
          {toast}
        </div>
      )}
      {showHow && <HowItWorks onClose={() => setShowHow(false)} />}
    </main>
  );
}
