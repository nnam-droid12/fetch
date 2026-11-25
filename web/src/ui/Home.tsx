import { useState } from "react";
import type { Mission } from "../mission/types";
import { listPacks, removePack } from "../gen/pack";
import { useProgress } from "../progress/store";
import { dueWords, localDay, streak } from "../progress/srs";
import { Portrait } from "./Portrait";
import { Icon } from "./Icon";
import { deviceLabel, type DeviceStatus } from "./useDevice";
import { nanoMedianMs } from "../ai/policy";
import { cfg } from "../config";
import { VISA_INVENTORY, VISA_MISSION } from "../mission/types";
import { speakingDone } from "./Interview";

const PROPS: Record<string, string> = { cup: "a cup", book: "a book", table: "a table", keys: "keys", shoe: "a shoe" };
const LANGUAGE: Record<string, string> = { es: "Spanish", fr: "French", de: "German" };

/** "coins, a pen, a book, a cup and keys" from an inventory (body parts and furniture left out). */
const ARTICLE: Record<string, string> = { coins: "a few coins", pen: "a pen", book: "a book", cup: "a cup", keys: "keys" };
function needs(items: { id: string }[]): string {
  const list = items.map((i) => ARTICLE[i.id]).filter((x): x is string => !!x);
  return `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
}

export function greeting(hour: number): string {
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

interface Lesson {
  n: number;
  icon: string;
  skill: string;
  title: string;
  meta: string;
  done: boolean;
  action: string;
  onClick: () => void;
  primary?: boolean;
  label: string;
}

export function Home({
  mission,
  device,
  onStart,
  onCreate,
  onProgress,
  onSettings,
  onCoop,
  onLearn,
  onTalk,
  onReplay,
}: {
  mission: Mission;
  device: DeviceStatus;
  onStart: (m: Mission) => void;
  onCreate: () => void;
  onProgress: () => void;
  onSettings: () => void;
  onCoop: () => void;
  onLearn: () => void;
  onTalk: () => void;
  onReplay?: () => void;
}) {
  const progress = useProgress();
  const days = streak(progress.playDays, localDay(new Date()));
  const [now] = useState(() => Date.now());
  const [hour] = useState(() => new Date().getHours());
  const due = dueWords(Object.values(progress.vocab), now, progress.settings.language).length;
  const learned = Object.values(progress.vocab).filter((w) => w.status === "proven").length;
  const [packs, setPacks] = useState(listPacks);
  const props = [...new Set(mission.steps.flatMap((s) => s.objects))].filter((o) => PROPS[o]).map((o) => PROPS[o]);
  const a = device.availability;
  const canPrepare = a === "downloadable" || a === "downloading";

  const lessons: Lesson[] = [
    {
      n: 1,
      icon: "listen",
      skill: "Listening",
      title: VISA_MISSION.title,
      meta: `${VISA_MISSION.steps.length} spoken instructions · about 3 min · you'll need ${needs(VISA_INVENTORY)}`,
      done: progress.history.some((h) => h.missionId === VISA_MISSION.id),
      action: "Start German A1 practice",
      onClick: () => onStart(VISA_MISSION),
      primary: true,
      label: "German A1 exam practice",
    },
    {
      n: 2,
      icon: "speak",
      skill: "Speaking",
      title: "Introduce yourself to Frau Weber",
      meta: "7 questions from the A1 speaking test · answer out loud",
      done: speakingDone(),
      action: "Start speaking practice",
      onClick: onTalk,
      label: "German A1 speaking practice",
    },
    {
      n: 3,
      icon: "camera",
      skill: "Your room",
      title: "Make a mission from your room",
      meta: "Snap a few photos · Gemini writes and voices a story around your things",
      done: progress.history.some((h) => h.missionId.startsWith("gen-")),
      action: "Create a mission",
      onClick: onCreate,
      label: "Create a mission",
    },
  ];
  const doneCount = lessons.filter((l) => l.done).length;
  const next = lessons.find((l) => !l.done) ?? lessons[0];

  return (
    <main className="home dash">
      <header className="appbar">
        <span className="brand">
          <span className="logo" aria-hidden="true">
            F
          </span>
          Fetch
        </span>
        <nav className="top-nav">
          <span className="lang-chip">
            {LANGUAGE[progress.settings.language] ?? progress.settings.language} · {progress.settings.level}
          </span>
          <button className="pill" onClick={onProgress}>
            <Icon name={days > 0 ? "flame" : "chart"} size={18} />
            {days > 0 ? `${days}-day streak` : "Progress"}
            {due > 0 && <span className="due">{due} due</span>}
          </button>
          <button className="pill icon-only" onClick={onSettings} aria-label="Settings">
            <Icon name="settings" size={18} />
          </button>
        </nav>
      </header>

      <section className="welcome">
        <p className="eyebrow">{greeting(hour)} · listening practice for language exams</p>
        <h1>
          Understand what you hear by <mark>doing</mark> it.
        </h1>
        <p className="lede">A character speaks, you do it with things on your table, and your camera proves you understood.</p>
      </section>

      <div className="dash-grid">
        <section className="course" aria-label="Your course">
          <div className="course-head">
            <div className="cast">
              {VISA_MISSION.cast.map((c) => (
                <Portrait key={c.id} id={c.id} size={52} />
              ))}
            </div>
            <div>
              <p className="eyebrow exam">Your course</p>
              <h2>German A1 · exam practice</h2>
              <p className="small">For the A1 certificate, e.g. Germany&apos;s family-reunion visa</p>
            </div>
          </div>
          <div className="course-progress" aria-label={`${doneCount} of ${lessons.length} lessons done`}>
            <div className="bar">
              <span style={{ width: `${(doneCount / lessons.length) * 100}%` }} />
            </div>
            <span className="small">
              {doneCount} of {lessons.length} done
            </span>
          </div>
          <ol className="path">
            {lessons.map((l) => (
              <li key={l.n} className={`${l.done ? "done" : ""} ${l === next ? "next" : ""}`}>
                <section aria-label={l.label} className="lesson">
                  <span className="lesson-icon">{l.done ? <Icon name="check" /> : <Icon name={l.icon} />}</span>
                  <div className="lesson-text">
                    <p className="lesson-skill">
                      Lesson {l.n} · {l.skill}
                      {l.done && <span className="done-tag">Done</span>}
                    </p>
                    <h3>{l.title}</h3>
                    <p className="small">{l.meta}</p>
                  </div>
                  <button className={l === next ? "cta" : "btn"} onClick={l.onClick}>
                    {l.action}
                  </button>
                </section>
              </li>
            ))}
          </ol>
        </section>

        <aside className="side">
          <section className="stats-card" aria-label="Your progress">
            <div>
              <Icon name="flame" />
              <b>{days}</b>
              <span>day streak</span>
            </div>
            <div>
              <Icon name="book" />
              <b>{learned}</b>
              <span>words proven</span>
            </div>
            <div>
              <Icon name="sparkle" />
              <b>{due}</b>
              <span>due today</span>
            </div>
            <button className="btn full" onClick={onProgress}>
              {due > 0 ? `Review ${due} word${due > 1 ? "s" : ""}` : "See your words"}
            </button>
          </section>

          <section className={`ai-status ${a === "available" ? "ok" : canPrepare ? "warn" : "cloud"}`} aria-live="polite">
            <p className="ai-title">
              <Icon name="chip" size={18} /> On-device AI
            </p>
            <p className="small">{a ? deviceLabel[a] : "Checking this device…"}</p>
            {canPrepare && (
              <button className="btn" onClick={() => void device.prepare()} disabled={device.progress !== undefined}>
                {device.progress !== undefined ? `Downloading ${Math.round(device.progress * 100)}%` : "Download"}
              </button>
            )}
            {(a === "no-api" || a === "unavailable") && (
              <details className="device-help">
                <summary>Turn on on-device AI (Gemini Nano 4)</summary>
                <ol>
                  <li>Use Chrome on a desktop or laptop computer.</li>
                  <li>
                    Open <code>chrome://flags</code>, search for <b>Gemma 4 for Built-in AI</b>, set it to <b>Enabled</b>, and relaunch Chrome.
                  </li>
                  <li>Your computer needs a graphics card with more than 4 GB of memory, or 16 GB of RAM and at least 4 CPU cores.</li>
                </ol>
                <p className="small">Everything still works without it: camera checks run in the cloud, and the app says so.</p>
                <button className="btn" onClick={() => void device.recheck()}>
                  Check again
                </button>
              </details>
            )}
            {a === "available" && (nanoMedianMs() ?? 0) > cfg("device_slow_ms") && (
              <p className="small">
                Measured here: about {Math.round((nanoMedianMs() ?? 0) / 1000)} s per check, so live camera checks use the cloud; hints and private mode stay
                on the device.
              </p>
            )}
            {a === "available" && (
              <a className="bench-link" href="#/bench">
                Measure on-device accuracy (2 minutes)
              </a>
            )}
          </section>
        </aside>
      </div>

      <section aria-label="More practice">
        <h2 className="section-title">More practice</h2>
        <ul className="tiles">
          <li className="tile">
            <span className="tile-icon spanish">
              <Icon name="play" />
            </span>
            <b>{mission.title}</b>
            <span className="small">
              Spanish demo · {mission.steps.length} steps · {props.slice(0, -1).join(", ")} and {props.at(-1)}
            </span>
            <button className="btn" onClick={() => onStart(mission)}>
              Play the demo mission
            </button>
          </li>
          <li className="tile">
            <span className="tile-icon learn">
              <Icon name="point" />
            </span>
            <b>Point and learn</b>
            <span className="small">Hold up any object, hear its name, then use it.</span>
            <button className="btn" onClick={onLearn}>
              Point and learn
            </button>
          </li>
          <li className="tile">
            <span className="tile-icon relay">
              <Icon name="users" />
            </span>
            <b>Relay, for two</b>
            <span className="small">One says the instruction, the other does it. Phones and laptops.</span>
            <button className="btn" onClick={onCoop}>
              Play together
            </button>
          </li>
          {onReplay && (
            <li className="tile">
              <span className="tile-icon replay">
                <Icon name="replay" />
              </span>
              <b>Watch a recorded session</b>
              <span className="small">A real mission played through the real game logic, marked REPLAY.</span>
              <button className="btn" onClick={onReplay}>
                Watch the replay
              </button>
            </li>
          )}
        </ul>
      </section>

      {packs.length > 0 && (
        <section aria-label="Saved missions">
          <h2 className="section-title">Saved on this device</h2>
          <ul className="packs">
            {packs.map((p) => (
              <li key={p.mission.id}>
                <button className="pack" onClick={() => onStart(p.mission)}>
                  <b>{p.mission.title}</b>
                  <span className="small">
                    {p.mission.language.toUpperCase()} · {p.mission.level} · {p.mission.steps.length} steps · {p.voiced ? "voiced, plays offline" : "device voice"}
                  </span>
                </button>
                <button className="icon" aria-label={`Delete ${p.mission.title}`} onClick={() => void removePack(p.mission.id).then(() => setPacks(listPacks()))}>
                  <Icon name="trash" size={18} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <footer className="privacy">
        <Icon name="lock" size={16} /> On supported devices Gemini Nano checks the camera on your device, and frames don&apos;t leave it. Otherwise single frames go
        to Gemini in the cloud, and the app tells you so.
      </footer>
    </main>
  );
}
