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

interface Step {
  key: string;
  icon: string;
  skill: string;
  title: string;
  meta: string;
  done: boolean;
  action: string;
  onClick: () => void;
  label: string;
}

/** One unit of the path: a coloured banner, then round nodes, each with its card. */
function Unit({ n, title, sub, tone, steps, nextKey }: { n: number; title: string; sub: string; tone: string; steps: Step[]; nextKey?: string }) {
  return (
    <section className={`unit tone-${tone}`} aria-label={n === 1 ? "Your course" : title}>
      <header className="unit-banner">
        <div>
          <p className="unit-kicker">Unit {n}</p>
          <h2>{title}</h2>
          <p className="unit-sub">{sub}</p>
        </div>
      </header>
      <ol className="trail">
        {steps.map((s, i) => {
          const isNext = s.key === nextKey;
          return (
            <li key={s.key} className={`stop ${s.done ? "done" : ""} ${isNext ? "next" : ""}`} style={{ ["--offset" as string]: `${[0, 1, 0, -1][i % 4]}` }}>
              <span className="node" aria-hidden="true">
                <Icon name={s.done ? "check" : s.icon} size={28} />
              </span>
              <section className="stop-card" aria-label={s.label}>
                <p className="stop-skill">
                  {s.skill}
                  {s.done && <span className="done-tag">Done</span>}
                  {isNext && !s.done && <span className="next-tag">Up next</span>}
                </p>
                <h3>{s.title}</h3>
                <p className="stop-meta">{s.meta}</p>
                <button className={isNext ? "cta" : "btn"} onClick={s.onClick}>
                  {s.action}
                </button>
              </section>
            </li>
          );
        })}
      </ol>
    </section>
  );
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
  const today = localDay(new Date());
  const days = streak(progress.playDays, today);
  const [now] = useState(() => Date.now());
  const [hour] = useState(() => new Date().getHours());
  const due = dueWords(Object.values(progress.vocab), now, progress.settings.language).length;
  const learned = Object.values(progress.vocab).filter((w) => w.status === "proven").length;
  const playedToday = progress.playDays.includes(today);
  const [packs, setPacks] = useState(listPacks);
  const props = [...new Set(mission.steps.flatMap((s) => s.objects))].filter((o) => PROPS[o]).map((o) => PROPS[o]);
  const a = device.availability;
  const canPrepare = a === "downloadable" || a === "downloading";

  const unit1: Step[] = [
    {
      key: "listen",
      icon: "listen",
      skill: "Lesson 1 · Listening",
      title: VISA_MISSION.title,
      meta: `${VISA_MISSION.steps.length} spoken instructions · about 3 min · you'll need ${needs(VISA_INVENTORY)}`,
      done: progress.history.some((h) => h.missionId === VISA_MISSION.id),
      action: "Start German A1 practice",
      onClick: () => onStart(VISA_MISSION),
      label: "German A1 exam practice",
    },
    {
      key: "speak",
      icon: "speak",
      skill: "Lesson 2 · Speaking",
      title: "Introduce yourself to Frau Weber",
      meta: "7 questions from the A1 speaking test · answer out loud",
      done: speakingDone(),
      action: "Start speaking practice",
      onClick: onTalk,
      label: "German A1 speaking practice",
    },
    {
      key: "room",
      icon: "camera",
      skill: "Lesson 3 · Your room",
      title: "Make a mission from your room",
      meta: "Snap a few photos · Gemini writes and voices a story around your things",
      done: progress.history.some((h) => h.missionId.startsWith("gen-")),
      action: "Create a mission",
      onClick: onCreate,
      label: "Create a mission",
    },
  ];
  const unit2: Step[] = [
    {
      key: "demo",
      icon: "play",
      skill: "Spanish · demo",
      title: mission.title,
      meta: `${mission.steps.length} steps · ${props.slice(0, -1).join(", ")} and ${props.at(-1)}`,
      done: progress.history.some((h) => h.missionId === mission.id),
      action: "Play the demo mission",
      onClick: () => onStart(mission),
      label: "Spanish demo mission",
    },
    {
      key: "learn",
      icon: "point",
      skill: "Any language · 1 minute",
      title: "Point and learn",
      meta: "Hold up any object, hear its name, then use it",
      done: false,
      action: "Point and learn",
      onClick: onLearn,
      label: "Point and learn",
    },
    {
      key: "relay",
      icon: "users",
      skill: "Two players",
      title: "Relay, for two",
      meta: "One says the instruction, the other does it · phones and laptops",
      done: false,
      action: "Play together",
      onClick: onCoop,
      label: "Relay",
    },
    ...(onReplay
      ? [
          {
            key: "replay",
            icon: "replay",
            skill: "No camera needed",
            title: "Watch a recorded session",
            meta: "A real mission played through the real game logic, marked REPLAY",
            done: false,
            action: "Watch the replay",
            onClick: onReplay,
            label: "Watch a replay",
          },
        ]
      : []),
  ];
  const next = unit1.find((s) => !s.done)?.key;
  const doneCount = unit1.filter((s) => s.done).length;

  const nav = [
    { icon: "book", label: "Learn", on: true, onClick: () => window.scrollTo({ top: 0, behavior: "smooth" }) },
    { icon: "speak", label: "Speak", onClick: onTalk },
    { icon: "sparkle", label: "Words", onClick: onProgress },
    { icon: "users", label: "Relay", onClick: onCoop },
    { icon: "settings", label: "Settings", onClick: onSettings },
  ];

  return (
    <div className="app-shell">
      <nav className="sidebar" aria-label="Main">
        <span className="brand">
          <span className="logo" aria-hidden="true">
            F
          </span>
          fetch
        </span>
        {nav.map((n) => (
          <button key={n.label} className={`nav-item ${n.on ? "on" : ""}`} onClick={n.onClick} aria-current={n.on ? "page" : undefined}>
            <Icon name={n.icon} /> {n.label}
          </button>
        ))}
      </nav>

      <main className="home learn">
        <header className="mobile-top">
          <span className="brand">
            <span className="logo" aria-hidden="true">
              F
            </span>
          </span>
          <span className="stat-chip lang">{LANGUAGE[progress.settings.language] ?? progress.settings.language} · {progress.settings.level}</span>
          <span className="stat-chip">
            <Icon name="flame" size={18} /> {days}
          </span>
          <span className="stat-chip">
            <Icon name="book" size={18} /> {learned}
          </span>
        </header>

        <section className="welcome">
          <p className="eyebrow">{greeting(hour)}</p>
          <h1>
            Understand what you hear by <mark>doing</mark> it.
          </h1>
          <p className="lede">A character speaks, you do it with things on your table, and your camera proves you understood.</p>
        </section>

        <Unit
          n={1}
          title="German A1 · exam practice"
          sub={`For the listening and speaking parts of the A1 exam · ${doneCount} of ${unit1.length} done`}
          tone="green"
          steps={unit1}
          nextKey={next}
        />
        <Unit n={2} title="Play and explore" sub="More ways to practise, in any of the three languages" tone="blue" steps={unit2} />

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

      <aside className="rail" aria-label="Your progress">
        <div className="rail-stats">
          <span className="stat-chip lang">{LANGUAGE[progress.settings.language] ?? progress.settings.language} · {progress.settings.level}</span>
          <button className="stat-chip" onClick={onProgress}>
            <Icon name="flame" size={18} /> {days > 0 ? `${days}-day streak` : "Progress"}
            {due > 0 && <span className="due">{due} due</span>}
          </button>
        </div>

        <section className="rail-card goal">
          <div className={`ring ${playedToday ? "full" : ""}`} aria-hidden="true">
            <Icon name={playedToday ? "check" : "flame"} size={26} />
          </div>
          <div>
            <h3>Daily goal</h3>
            <p className="small">{playedToday ? "Done for today. See you tomorrow!" : "Finish one mission today to keep your streak."}</p>
          </div>
        </section>

        <section className="rail-card">
          <h3>Your words</h3>
          <div className="mini-stats">
            <div>
              <b>{learned}</b>
              <span>proven</span>
            </div>
            <div>
              <b>{due}</b>
              <span>due today</span>
            </div>
            <div>
              <b>{days}</b>
              <span>day streak</span>
            </div>
          </div>
          <button className="btn full" onClick={onProgress}>
            {due > 0 ? `Review ${due} word${due > 1 ? "s" : ""}` : "See your words"}
          </button>
        </section>

        <section className="rail-card cast-card">
          <div className="cast">
            {VISA_MISSION.cast.map((c) => (
              <Portrait key={c.id} id={c.id} size={44} />
            ))}
          </div>
          <p className="small">Frau Weber and Jonas speak clear, A1-level German, recorded once and kept for offline play.</p>
        </section>

        <section className={`rail-card ai-status ${a === "available" ? "ok" : canPrepare ? "warn" : "cloud"}`} aria-live="polite">
          <h3>
            <Icon name="chip" size={18} /> On-device AI
          </h3>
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
              Measured here: about {Math.round((nanoMedianMs() ?? 0) / 1000)} s per check, so live camera checks use the cloud; hints and private mode stay on
              the device.
            </p>
          )}
          {a === "available" && (
            <a className="bench-link" href="#/bench">
              Measure on-device accuracy (2 minutes)
            </a>
          )}
        </section>
      </aside>

      <nav className="tabbar" aria-label="Main (phone)">
        {nav.map((n) => (
          <button key={n.label} className={`tab ${n.on ? "on" : ""}`} onClick={n.onClick} aria-label={n.label}>
            <Icon name={n.icon} size={24} />
            <span>{n.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
