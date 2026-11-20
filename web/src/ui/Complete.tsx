import { useEffect, useState } from "react";
import { router, Router, type CallLog } from "../ai/router";
import type { Mission } from "../mission/types";
import type { MissionResult } from "./Play";
import { useProgress } from "../progress/store";
import { localDay, streak } from "../progress/srs";

export function Complete({
  mission,
  result,
  onAgain,
  onHome,
  onPractice,
}: {
  mission: Mission;
  result: MissionResult;
  onAgain: () => void;
  onHome: () => void;
  onPractice: (words: string[]) => void;
}) {
  const [logs, setLogs] = useState<readonly CallLog[]>([]);
  useEffect(() => router.subscribe(setLogs), []);
  const progress = useProgress();
  const s = Router.summarize(logs);
  const m = Math.floor(result.seconds / 60);
  const by = (o: string) => [...new Map(result.words.filter((w) => w.outcome === o).map((w) => [w.lemma, w])).values()];
  const proven = by("proven");
  const shaky = by("shaky");
  const missed = by("missed");
  const days = streak(progress.playDays, localDay(new Date()));

  return (
    <main className="complete">
      <p className="eyebrow">Mission complete</p>
      <h1>
        <mark>Misión cumplida.</mark>
      </h1>
      <p className="lede">
        {mission.title} · {m > 0 ? `${m} min ` : ""}
        {result.seconds % 60} s · {result.points}/{result.maxPoints} points · {days}-day streak
      </p>

      <section aria-label="Words" className="word-groups">
        {proven.length > 0 && (
          <div>
            <h2>Proved by doing</h2>
            <ul className="words">
              {proven.map((w) => (
                <li key={w.lemma} title={w.gloss}>
                  {w.lemma}
                </li>
              ))}
            </ul>
          </div>
        )}
        {shaky.length > 0 && (
          <div>
            <h2>Needed the words</h2>
            <ul className="words shaky">
              {shaky.map((w) => (
                <li key={w.lemma} title={w.gloss}>
                  {w.lemma}
                </li>
              ))}
            </ul>
          </div>
        )}
        {missed.length > 0 && (
          <div>
            <h2>Missed — coming back next time</h2>
            <ul className="words missed">
              {missed.map((w) => (
                <li key={w.lemma} title={w.gloss}>
                  {w.lemma}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {result.proofFrames.length > 0 && (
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
      )}

      {result.recording && (
        <section className="note" aria-label="Replay recording">
          <b>Replay recording ready.</b> Save both files; they stay on this computer unless you share them.
          <div className="row-buttons" style={{ marginTop: 10 }}>
            <a className="ghost" download="session.webm" href={URL.createObjectURL(result.recording.video)}>
              Save session.webm
            </a>
            <a
              className="ghost"
              download="bundle.json"
              href={URL.createObjectURL(new Blob([JSON.stringify(result.recording.bundle, null, 2)], { type: "application/json" }))}
            >
              Save bundle.json
            </a>
          </div>
        </section>
      )}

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
        {missed.length + shaky.length > 0 && (
          <button className="cta" onClick={() => onPractice([...missed, ...shaky].map((w) => w.lemma))}>
            Next mission: practise {missed.length + shaky.length} word{missed.length + shaky.length > 1 ? "s" : ""}
          </button>
        )}
        <button className={missed.length + shaky.length > 0 ? "ghost" : "cta"} onClick={onAgain}>
          Play again
        </button>
        <button className="ghost" onClick={onHome}>
          Home
        </button>
      </div>
    </main>
  );
}
