import { useEffect, useState } from "react";
import { InferenceSource } from "firebase/ai";
import { router, Router, type CallLog } from "../ai/router";
import { latestDecisions, onDecisions } from "../ai/situation";
import { nanoMedianMs } from "../ai/policy";
import { cfg } from "../config";
import { FEATURES, MODE_SHORT } from "../ai/features";
import { MODE_NAME } from "../ai/handoff";

const MODE_LABEL: Record<string, string> = {
  prefer_on_device: "on-device first",
  only_on_device: "on-device only",
  only_in_cloud: "cloud",
  prefer_in_cloud: "cloud first",
  template: "cloud template",
  skip: "paused",
};

/** Live "How Fetch works" panel: real counters from the router log, nothing simulated. */
export function HowItWorks({ onClose }: { onClose: () => void }) {
  const [logs, setLogs] = useState<readonly CallLog[]>([]);
  useEffect(() => router.subscribe(setLogs), []);
  const s = Router.summarize(logs);
  const [decisions, setDecisions] = useState(latestDecisions);
  useEffect(() => onDecisions(() => setDecisions(latestDecisions())), []);

  return (
    <aside className="how" aria-label="How Fetch works">
      <div className="how-head">
        <h2>How Fetch works</h2>
        <button className="icon" onClick={onClose} aria-label="Close panel">
          ✕
        </button>
      </div>
      {nanoMedianMs() !== undefined && (
        <p className="how-speed">
          Gemini Nano on this device: about {((nanoMedianMs() ?? 0) / 1000).toFixed(1)} s per call
          {(nanoMedianMs() ?? 0) > cfg("device_slow_ms") ? " — too slow for live play, so the cloud answers while you wait; hints stay on the device." : "."}
        </p>
      )}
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
      <details className="how-features">
        <summary>Every AI feature and where it runs</summary>
        <table>
          <tbody>
            {FEATURES.map((f) => (
              <tr key={f.name}>
                <td>
                  {f.name}
                  <span className="why">{f.why}</span>
                </td>
                <td className={`mode ${f.mode}`}>{MODE_SHORT[f.mode]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      <h3>Hybrid policy (live)</h3>
      <ul className="how-policy">
        {decisions.map(([stage, d]) => (
          <li key={stage}>
            <span className="feed-stage">{stage.replace("_", " ")}</span>
            <span className={`policy-mode ${d.mode}`}>{MODE_LABEL[d.mode] ?? d.mode}</span>
            <span className="policy-why">{d.reason}</span>
          </li>
        ))}
        {decisions.length === 0 && <li className="empty">Decided at the first check.</li>}
      </ul>
      <h3>Recent Firebase AI Logic calls</h3>
      <ol className="how-feed">
        {logs.slice(0, 8).map((l) => (
          <li key={l.id}>
            <span className={`dot ${l.ranOn === InferenceSource.ON_DEVICE ? "device" : l.ranOn === InferenceSource.IN_CLOUD ? "cloud" : "fail"}`} />
            <span className="feed-stage">
              {l.stage.replace("_", " ")} <small className="feed-mode">{MODE_NAME[l.mode] ?? l.mode}</small>
            </span>
            <span className="feed-where">{l.ranOn === "unknown" ? "failed" : l.ranOn.replace("_", "-")}</span>
            <span className="feed-ms">{l.latencyMs} ms</span>
          </li>
        ))}
        {logs.length === 0 && <li className="empty">No checks yet.</li>}
      </ol>
    </aside>
  );
}
