import { useCallback, useEffect, useRef, useState } from "react";
import { InferenceSource } from "firebase/ai";
import { ensureSignedIn } from "./firebase";
import { frameCheckModel, InferenceMode, CLOUD_CHECK_MODEL } from "./ai/models";
import { CUP_PROMPT, parseCupCheck, type ParseResult } from "./ai/frameCheck";
import { router, Router, type CallLog } from "./ai/router";
import { deviceModelAvailability, type DeviceAvailability } from "./ai/availability";
import { captureJpeg } from "./camera";

const MODES = [
  { value: InferenceMode.PREFER_ON_DEVICE, label: "Prefer on-device" },
  { value: InferenceMode.ONLY_ON_DEVICE, label: "Only on-device" },
  { value: InferenceMode.ONLY_IN_CLOUD, label: "Only cloud" },
] as const;

type Mode = (typeof MODES)[number]["value"];

const AVAILABILITY_TEXT: Record<DeviceAvailability, string> = {
  available: "Ready on this device",
  downloadable: "Downloadable — press Prepare",
  downloading: "Downloading…",
  unavailable: "Not supported on this device",
  "no-api": "This browser has no on-device model (cloud only)",
};

function SourceBadge({ log }: { log: CallLog }) {
  if (log.ranOn === InferenceSource.ON_DEVICE) return <span className="badge device">ON-DEVICE</span>;
  if (log.ranOn === InferenceSource.IN_CLOUD) return <span className="badge cloud">CLOUD</span>;
  return <span className="badge fail">FAILED</span>;
}

export function App() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState<string>();
  const [auth, setAuth] = useState<string>("Signing in…");
  const [avail, setAvail] = useState<DeviceAvailability>();
  const [progress, setProgress] = useState<number>();
  const [mode, setMode] = useState<Mode>(InferenceMode.PREFER_ON_DEVICE);
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<{ log: CallLog; parsed?: ParseResult }>();
  const [logs, setLogs] = useState<readonly CallLog[]>([]);

  useEffect(() => router.subscribe(setLogs), []);

  useEffect(() => {
    void ensureSignedIn().then(({ user, error }) =>
      setAuth(user ? `Anonymous user ${user.uid.slice(0, 6)}…` : `Not signed in (${error ?? "unknown"})`),
    );
    void deviceModelAvailability().then(setAvail);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(undefined);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, facingMode: "environment" },
        audio: false,
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraOn(true);
    } catch (e) {
      setCameraError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  // Must run from a click: Chrome only downloads the model after user activation.
  const prepareDevice = useCallback(async () => {
    setProgress(0);
    try {
      await frameCheckModel(InferenceMode.PREFER_ON_DEVICE).initializeDeviceModel((p) => setProgress(p));
    } catch (e) {
      console.warn("initializeDeviceModel failed", e);
    }
    setProgress(undefined);
    setAvail(await deviceModelAvailability());
  }, []);

  const checkFrame = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !cameraOn) return;
    setBusy(true);
    const frame = captureJpeg(video);
    const model = frameCheckModel(mode);
    const { result, log } = await router.call("frame_check", mode, frame.bytes, () =>
      model.generateContent([CUP_PROMPT, { type: "inlineData", inlineData: { data: frame.base64, mimeType: "image/jpeg" } }]),
    );
    setLast({ log, parsed: result ? parseCupCheck(result.response.text()) : undefined });
    setBusy(false);
  }, [cameraOn, mode]);

  const stats = Router.summarize(logs);
  const parsed = last?.parsed;

  return (
    <main className="shell">
      <header>
        <h1>
          Fetch <span className="tag">M0 · feasibility</span>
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
          <span>{avail ? AVAILABILITY_TEXT[avail] : "Checking…"}</span>
          {(avail === "downloadable" || avail === "downloading" || avail === "available") && (
            <button className="ghost" onClick={prepareDevice} disabled={progress !== undefined}>
              {progress !== undefined ? `Preparing ${Math.round(progress * 100)}%` : "Prepare"}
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
              <button onClick={startCamera}>Start camera</button>
              {cameraError && <p className="err">Camera blocked: {cameraError}</p>}
              <p className="hint">Frames stay on this device unless a check runs in the cloud.</p>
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
          <button className="primary" onClick={checkFrame} disabled={!cameraOn || busy}>
            {busy ? "Checking…" : "Is there a cup?"}
          </button>

          {last && (
            <div className="result">
              <div className="row">
                <SourceBadge log={last.log} />
                <span className="latency">{last.log.latencyMs} ms</span>
              </div>
              {parsed?.ok && (
                <>
                  <p className="verdict">{parsed.value.cup ? "Yes, a cup." : "No cup."}</p>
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
          <b>{stats.onDevice}</b> on-device checks
        </div>
        <div>
          <b>{stats.cloud}</b> cloud calls
        </div>
        <div>
          avg on-device <b>{stats.avgOnDeviceMs ?? "–"}</b> ms
        </div>
        <div>
          avg cloud <b>{stats.avgCloudMs ?? "–"}</b> ms
        </div>
        <div>
          <b>{(stats.imageBytesToCloud / 1024).toFixed(1)}</b> KB of images sent to cloud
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
