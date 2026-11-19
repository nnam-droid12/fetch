import { useEffect, useState } from "react";
import { router, Router, type CallLog } from "../ai/router";
import type { Mission } from "../mission/types";
import type { MissionResult } from "./Play";

export function Complete({ mission, result, onAgain, onHome }: { mission: Mission; result: MissionResult; onAgain: () => void; onHome: () => void }) {
  const [logs, setLogs] = useState<readonly CallLog[]>([]);
  useEffect(() => router.subscribe(setLogs), []);
  const s = Router.summarize(logs);
  const m = Math.floor(result.seconds / 60);

  return (
    <main className="complete">
      <p className="eyebrow">Mission complete</p>
      <h1>
        <mark>Misión cumplida.</mark>
      </h1>
      <p className="lede">
        {mission.title} · {m > 0 ? `${m} min ` : ""}
        {result.seconds % 60} s
      </p>

      <section aria-label="Words proven">
        <h2>Words you proved by doing</h2>
        <ul className="words">
          {result.provenWords.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      </section>

      <section aria-label="Proof frames">
        <h2>Proof frames</h2>
        <p className="small">The moment each step was verified. Kept on this device only.</p>
        <ul className="proof">
          {result.proofFrames.map((f) => (
            <li key={f.stepId}>
              <img src={`data:image/jpeg;base64,${f.jpeg}`} alt={`Proof for step ${f.stepId}`} />
            </li>
          ))}
        </ul>
      </section>

      <dl className="how-stats">
        <div>
          <dt>On-device checks</dt>
          <dd>{s.onDevice}</dd>
        </div>
        <div>
          <dt>Cloud calls</dt>
          <dd>{s.cloud}</dd>
        </div>
        <div className="wide">
          <dt>Camera images sent to the cloud</dt>
          <dd>{(s.imageBytesToCloud / 1024).toFixed(1)} KB</dd>
        </div>
      </dl>

      <div className="row-buttons">
        <button className="cta" onClick={onAgain}>
          Play again
        </button>
        <button className="ghost" onClick={onHome}>
          Home
        </button>
      </div>
    </main>
  );
}
