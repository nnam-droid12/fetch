import { useEffect, useState } from "react";
import { router, type CallLog } from "../ai/router";
import { buildReceipt, formatBytes, STAGE_LABEL } from "../ai/receipt";
import { cfg } from "../config";
import { speechUsesSince } from "../coop/speech";
import { writeDebrief, type Debrief } from "../ai/debrief";
import { InferenceSource } from "firebase/ai";
import type { Language, Level } from "../mission/level";
import { missionDone, type Mission } from "../mission/types";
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
  const r = buildReceipt(logs, result.startedAt, result.seconds, cfg("check_interval_ms_device"), speechUsesSince(result.startedAt));
  const m = Math.floor(result.seconds / 60);
  const by = (o: string) => [...new Map(result.words.filter((w) => w.outcome === o).map((w) => [w.lemma, w])).values()];
  const proven = by("proven");
  const shaky = by("shaky");
  const missed = by("missed");
  const days = streak(progress.playDays, localDay(new Date()));
  const [debrief, setDebrief] = useState<{ d?: Debrief; where?: string; loading: boolean }>({ loading: !result.replay });
  useEffect(() => {
    // Replay mode never calls a model, so a replayed session gets no debrief.
    if (result.replay) return;
    let live = true;
    void writeDebrief({ title: mission.title, language: mission.language as Language, level: (mission.level as Level) ?? "A1", words: result.words }).then((r) => {
      if (live) setDebrief({ d: r.debrief, where: r.log?.ranOn, loading: false });
    });
    return () => {
      live = false;
    };
  }, [mission, result.words, result.replay]);

  return (
    <main className="complete">
      <p className="eyebrow">Mission complete</p>
      <h1>
        <mark lang={mission.language}>{missionDone(mission.language)}</mark>
      </h1>
      <p className="lede">
        {mission.title} · {m > 0 ? `${m} min ` : ""}
        {result.seconds % 60} s · {result.points}/{result.maxPoints} points · {days}-day streak
      </p>

      {result.spoken.asked > 0 && (
        <p className="spoken-line">
          🎤 You said what you did <b>{result.spoken.understood}</b> of {result.spoken.asked} time{result.spoken.asked > 1 ? "s" : ""} (+{result.spoken.understood} points)
        </p>
      )}

      {(debrief.loading || debrief.d) && (
        <section className="debrief" aria-label="Coach's debrief" aria-busy={debrief.loading}>
          <h2>
            Coach&apos;s debrief{" "}
            {debrief.where && (
              <span className={`badge ${debrief.where === InferenceSource.ON_DEVICE ? "device" : "cloud"}`}>
                {debrief.where === InferenceSource.ON_DEVICE ? "ON-DEVICE" : "CLOUD"}
              </span>
            )}
          </h2>
          {debrief.loading && <p className="small">Writing your debrief…</p>}
          {debrief.d && (
            <>
              <p>{debrief.d.summary}</p>
              {debrief.d.practice && (
                <p className="practice">
                  <b lang={mission.language}>{debrief.d.practice.line}</b>
                  <span className="small"> — {debrief.d.practice.en}</span>
                </p>
              )}
            </>
          )}
        </section>
      )}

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

      <section className="receipt" aria-label="What left your device">
        <h2>What left your device</h2>
        <p className="receipt-big">
          <b className={r.cameraBytesToCloud === 0 ? "zero" : ""}>{formatBytes(r.cameraBytesToCloud)}</b> of camera images sent to the cloud
          {r.cameraFramesOnDevice > 0 && <> · {r.cameraFramesOnDevice} camera checks ran on this device</>}
        </p>
        <table>
          <thead>
            <tr>
              <th>Stage</th>
              <th>On this device</th>
              <th>Cloud</th>
            </tr>
          </thead>
          <tbody>
            {r.lines.map((l) => (
              <tr key={l.stage}>
                <td>
                  {STAGE_LABEL[l.stage] ?? l.stage.replace("_", " ")}
                  {l.reasons.length > 0 && <span className="why">{l.reasons.join(" · ")}</span>}
                  {l.failed > 0 && <span className="why">{l.failed} failed (counted as "not yet")</span>}
                </td>
                <td>{l.onDevice}</td>
                <td>{l.cloud}</td>
              </tr>
            ))}
            {r.lines.length === 0 && (
              <tr>
                <td colSpan={3}>No model calls during this mission (Replay mode or recorded decisions).</td>
              </tr>
            )}
          </tbody>
        </table>
        <p className="small">
          A cloud-only design would have sent about {r.cloudOnly.frames} camera frames ({formatBytes(r.cloudOnly.bytes)}) of your room to a server
          for this mission, costing about ${r.cloudOnly.usd.toFixed(4)} at paid-tier prices; this session&apos;s camera checks cost about $
          {r.usdThisSession.toFixed(4)}. Estimates from{" "}
          <a href={r.priceSource.url} target="_blank" rel="noreferrer">
            published prices
          </a>{" "}
          (retrieved {r.priceSource.retrieved}). Mission writing and voices happen once, in the cloud, before you play.
        </p>
      </section>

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
