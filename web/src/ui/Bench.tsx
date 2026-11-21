import { useEffect, useRef, useState } from "react";
import { doc, collection, serverTimestamp, setDoc } from "firebase/firestore";
import { InferenceMode } from "firebase/ai";
import { checkFrame } from "../ai/checkFrame";
import { captureJpeg, openCamera } from "../camera";
import { deviceModelAvailability, type DeviceAvailability } from "../ai/availability";
import { OBJECTS, percent, questionsFor, summarize, type BenchCheck, type Engine, type EngineSummary } from "../bench/bench";
import { auth, ensureSignedIn } from "../firebase";
import { firestore } from "../progress/sync";

/**
 * On-device benchmark: how well does Gemini Nano on THIS computer check the camera, compared with Gemini
 * in the cloud, on the same frames? The person confirms what they hold (the ground truth). Only the
 * aggregated numbers can be shared, and only if they choose to.
 */
export function Bench({ onExit }: { onExit: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [availability, setAvailability] = useState<DeviceAvailability>();
  const [cameraError, setCameraError] = useState<string>();
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [checks, setChecks] = useState<BenchCheck[]>([]);
  const [shared, setShared] = useState<"no" | "sending" | "yes" | "failed">("no");

  useEffect(() => {
    void deviceModelAvailability().then(setAvailability);
    let stream: MediaStream | undefined;
    let cancelled = false;
    const video = videoRef.current;
    if (video)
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

  const object = OBJECTS[index];
  const finished = index >= OBJECTS.length;
  const engines: Engine[] = availability === "available" ? ["device", "cloud"] : ["cloud"];

  async function ready(skip = false) {
    const video = videoRef.current;
    if (!object || !video?.videoWidth) return;
    if (!skip) {
      setBusy(true);
      const frame = captureJpeg(video);
      const out: BenchCheck[] = [];
      for (const { question, expected } of questionsFor(object)) {
        for (const engine of engines) {
          const mode = engine === "device" ? InferenceMode.ONLY_ON_DEVICE : InferenceMode.ONLY_IN_CLOUD;
          const { log, parsed } = await checkFrame("benchmark", mode, question, frame, `benchmark: ${engine === "device" ? "Gemini Nano on this device" : "Gemini in the cloud"}`);
          out.push({ engine, object, question, expected, done: parsed?.ok ? parsed.value.done : undefined, latencyMs: log.latencyMs });
        }
      }
      setChecks((c) => [...c, ...out]);
      setBusy(false);
    }
    setIndex((i) => i + 1);
  }

  const sums: Partial<Record<Engine, EngineSummary>> = Object.fromEntries(engines.map((e) => [e, summarize(checks, e)]));

  async function share() {
    setShared("sending");
    try {
      const { user } = await ensureSignedIn();
      if (!user) throw new Error("not signed in");
      const empty: EngineSummary = { n: 0, correct: 0, falseDone: 0, failed: 0, medianMs: 0 };
      await setDoc(doc(collection(firestore(), "benchmarks")), {
        uid: auth.currentUser?.uid,
        createdAt: serverTimestamp(),
        app: "web",
        chrome: Number(/Chrome\/(\d+)/.exec(navigator.userAgent)?.[1] ?? 0),
        availability: availability ?? "no-api",
        device: sums.device ?? empty,
        cloud: sums.cloud ?? empty,
      });
      setShared("yes");
    } catch {
      setShared("failed");
    }
  }

  return (
    <main className="play bench">
      <video ref={videoRef} className={`feed ${busy ? "checking" : ""}`} playsInline muted />
      <header className="play-top">
        <button className="icon" onClick={onExit} aria-label="Leave the benchmark">
          ←
        </button>
        <p className="eyebrow">On-device benchmark</p>
      </header>
      <div className="play-bottom">
        <section className="speaker-card learn-card" aria-live="polite">
          {availability !== "available" && (
            <p className="nudge">
              Gemini Nano isn&apos;t ready on this computer ({availability ?? "checking"}), so only the cloud is measured. See the Home screen to turn it on.
            </p>
          )}
          {cameraError && <p className="nudge">Camera unavailable: {cameraError}</p>}
          {!finished && object && (
            <>
              <p className="small">
                Object {index + 1} of {OBJECTS.length}. Each frame is checked by {engines.length === 2 ? "Gemini Nano on this device and by Gemini in the cloud" : "Gemini in the cloud"}.
              </p>
              <h2>Hold up a {object}, then tap Ready.</h2>
              <div className="row-buttons">
                <button className="cta" disabled={busy || !!cameraError} onClick={() => void ready()}>
                  {busy ? "Checking…" : `I'm holding a ${object} — Ready`}
                </button>
                <button className="ghost" disabled={busy} onClick={() => void ready(true)}>
                  I don&apos;t have one
                </button>
              </div>
            </>
          )}
          {finished && (
            <>
              <h2>Results on this computer</h2>
              <table className="bench-table">
                <thead>
                  <tr>
                    <th />
                    <th>Correct</th>
                    <th>False “done”</th>
                    <th>Median time</th>
                  </tr>
                </thead>
                <tbody>
                  {engines.map((e) => {
                    const s = sums[e] ?? summarize([], e);
                    return (
                      <tr key={e}>
                        <td>{e === "device" ? "Gemini Nano (on this device)" : "Gemini (cloud)"}</td>
                        <td>
                          {s.correct}/{s.n} ({percent(s.correct, s.n)}%)
                        </td>
                        <td>{s.falseDone}</td>
                        <td>{s.medianMs} ms</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="small">
                A “false done” would let a player pass a step they didn&apos;t do; in the game, 2 agreeing checks out of 3 are needed, which makes one
                wrong answer harmless.
              </p>
              {shared !== "yes" ? (
                <button className="cta" disabled={shared === "sending" || checks.length === 0} onClick={() => void share()}>
                  {shared === "sending" ? "Sharing…" : shared === "failed" ? "Couldn't share — try again" : "Share these numbers (no images, anonymous)"}
                </button>
              ) : (
                <p className="note">Thank you — shared. Only the numbers in this table were sent.</p>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  );
}
