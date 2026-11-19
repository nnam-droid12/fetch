import { useEffect, useState } from "react";
import { InferenceSource } from "firebase/ai";
import { router, Router, type CallLog } from "../ai/router";

/** Live "How Fetch works" panel: real counters from the router log, nothing simulated. */
export function HowItWorks({ onClose }: { onClose: () => void }) {
  const [logs, setLogs] = useState<readonly CallLog[]>([]);
  useEffect(() => router.subscribe(setLogs), []);
  const s = Router.summarize(logs);

  return (
    <aside className="how" aria-label="How Fetch works">
      <div className="how-head">
        <h2>How Fetch works</h2>
        <button className="icon" onClick={onClose} aria-label="Close panel">
          ✕
        </button>
      </div>
      <p className="how-lede">
        The mission was written and voiced once, in the cloud. Watching you happens frame by frame — on this device
        when it can.
      </p>
      <dl className="how-stats">
        <div>
          <dt>On-device checks</dt>
          <dd>{s.onDevice}</dd>
        </div>
        <div>
          <dt>Cloud calls</dt>
          <dd>{s.cloud}</dd>
        </div>
        <div>
          <dt>Avg on-device</dt>
          <dd>{s.avgOnDeviceMs ?? "–"} ms</dd>
        </div>
        <div>
          <dt>Avg cloud</dt>
          <dd>{s.avgCloudMs ?? "–"} ms</dd>
        </div>
        <div className="wide">
          <dt>Camera images sent to the cloud</dt>
          <dd>{(s.imageBytesToCloud / 1024).toFixed(1)} KB</dd>
        </div>
      </dl>
      <h3>Recent checks</h3>
      <ol className="how-feed">
        {logs.slice(0, 8).map((l) => (
          <li key={l.id}>
            <span className={`dot ${l.ranOn === InferenceSource.ON_DEVICE ? "device" : l.ranOn === InferenceSource.IN_CLOUD ? "cloud" : "fail"}`} />
            <span className="feed-stage">{l.stage.replace("_", " ")}</span>
            <span className="feed-where">{l.ranOn === "unknown" ? "failed" : l.ranOn.replace("_", "-")}</span>
            <span className="feed-ms">{l.latencyMs} ms</span>
          </li>
        ))}
        {logs.length === 0 && <li className="empty">No checks yet.</li>}
      </ol>
    </aside>
  );
}
