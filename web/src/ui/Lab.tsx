import { useCallback, useEffect, useRef, useState } from "react";
import { InferenceSource } from "firebase/ai";
import { ensureSignedIn } from "../firebase";
import { InferenceMode, CLOUD_CHECK_MODEL } from "../ai/models";
import { checkFrame } from "../ai/checkFrame";
import type { ParseResult } from "../ai/frameCheck";
import { router, Router, type CallLog } from "../ai/router";
import { captureJpeg, openCamera } from "../camera";
import { deviceLabel, useDevice } from "./useDevice";

/** M0 feasibility lab (#/lab): one frame, one question, where it ran and how fast. Driven by eval/web-latency.mjs. */
const QUESTION = "Is there a cup in this image?";
const MODES = [
  { value: InferenceMode.PREFER_ON_DEVICE, label: "Prefer on-device" },
  { value: InferenceMode.ONLY_ON_DEVICE, label: "Only on-device" },
  { value: InferenceMode.ONLY_IN_CLOUD, label: "Only cloud" },
] as const;
type Mode = (typeof MODES)[number]["value"];

export function Lab() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const device = useDevice();
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState<string>();
  const [auth, setAuth] = useState("Signing in…");
  const [mode, setMode] = useState<Mode>(InferenceMode.PREFER_ON_DEVICE);
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<{ log: CallLog; parsed?: ParseResult }>();
  const [logs, setLogs] = useState<readonly CallLog[]>([]);

  useEffect(() => router.subscribe(setLogs), []);
  useEffect(() => {
    void ensureSignedIn().then(({ user, error }) =>
      setAuth(user ? `Anonymous user ${user.uid.slice(0, 6)}…` : `Not signed in (${error ?? "unknown"})`),
    );
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(undefined);
    try {
      if (videoRef.current) await openCamera(videoRef.current);
      setCameraOn(true);
    } catch (e) {
      setCameraError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  const check = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !cameraOn) return;
    setBusy(true);
    setLast(await checkFrame("lab_check", mode, QUESTION, captureJpeg(video)));
    setBusy(false);
  }, [cameraOn, mode]);

  const stats = Router.summarize(logs);
  const parsed = last?.parsed;

  return (
    <main className="lab">
      <header>
        <h1>
          Fetch <span className="tag">lab</span>
        </h1>
        <p className="sub">One frame. One question. Where did it run, and how fast?</p>
      </header>
      <section className="status">
        <div>
          <span className="k">Auth</span>
          <span>{auth}</span>
        </div>
        <div>
          <span className="k">On-device model</span>
          <span>{device.availability ? deviceLabel[device.availability] : "Checking…"}</span>
          {(device.availability === "downloadable" || device.availability === "downloading") && (
            <button className="ghost" onClick={() => void device.prepare()} disabled={device.progress !== undefined}>
              {device.progress !== undefined ? `Preparing ${Math.round(device.progress * 100)}%` : "Prepare"}
            </button>
          )}
        </div>
        <div>
          <span className="k">Cloud model</span>
          <span>{CLOUD_CHECK_MODEL}</span>
        </div>
      </section>
      <section className="stage">
        <div className={`camera ${busy ? "checking" : ""}`}>
          <video ref={videoRef} playsInline muted />
          {!cameraOn && (
            <div className="camera-empty">
              <button onClick={() => void startCamera()}>Start camera</button>
              {cameraError && <p className="err">Camera blocked: {cameraError}</p>}
            </div>
          )}
        </div>
        <div className="panel">
          <label className="k" htmlFor="mode">
            Inference mode
          </label>
          <select id="mode" value={mode} onChange={(e) => setMode(e.target.value as Mode)}>
            {MODES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
          <button className="primary" onClick={() => void check()} disabled={!cameraOn || busy}>
            {busy ? "Checking…" : "Is there a cup?"}
          </button>
          {last && (
            <div className="result">
              <div className="row">
                {last.log.ranOn === InferenceSource.ON_DEVICE ? (
                  <span className="badge device">ON-DEVICE</span>
                ) : last.log.ranOn === InferenceSource.IN_CLOUD ? (
                  <span className="badge cloud">CLOUD</span>
                ) : (
                  <span className="badge fail">FAILED</span>
                )}
                <span className="latency">{last.log.latencyMs} ms</span>
              </div>
              {parsed?.ok && (
                <>
                  <p className="verdict">{parsed.value.done ? "Yes, a cup." : "No cup."}</p>
                  <p className="meta">
                    confidence {parsed.value.confidence.toFixed(2)} · “{parsed.value.seen}”
                  </p>
                </>
              )}
              {parsed && !parsed.ok && <p className="err">Rejected model output: {parsed.error}</p>}
              {last.log.error && <p className="err">{last.log.error}</p>}
            </div>
          )}
        </div>
      </section>
      <section className="counters">
        <div>
          <b>{stats.onDevice}</b> on-device
        </div>
        <div>
          <b>{stats.cloud}</b> cloud
        </div>
        <div>
          avg on-device <b>{stats.avgOnDeviceMs ?? "–"}</b> ms
        </div>
        <div>
          avg cloud <b>{stats.avgCloudMs ?? "–"}</b> ms
        </div>
        <div>
          <b>{(stats.imageBytesToCloud / 1024).toFixed(1)}</b> KB images to cloud
        </div>
      </section>
      {logs.length > 0 && (
        <table className="log">
          <thead>
            <tr>
              <th>#</th>
              <th>mode</th>
              <th>ran on</th>
              <th>latency</th>
              <th>ok</th>
            </tr>
          </thead>
          <tbody>
            {logs.slice(0, 15).map((l) => (
              <tr key={l.id}>
                <td>{l.id}</td>
                <td>{l.mode}</td>
                <td>{l.ranOn}</td>
                <td>{l.latencyMs} ms</td>
                <td>{l.ok ? "✓" : "✗"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
