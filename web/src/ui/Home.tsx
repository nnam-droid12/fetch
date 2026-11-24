import { useState } from "react";
import type { Mission } from "../mission/types";
import { listPacks, removePack } from "../gen/pack";
import { useProgress } from "../progress/store";
import { dueWords, localDay, streak } from "../progress/srs";
import { Portrait } from "./Portrait";
import { deviceLabel, type DeviceStatus } from "./useDevice";
import { nanoMedianMs } from "../ai/policy";
import { cfg } from "../config";
import { VISA_INVENTORY, VISA_MISSION } from "../mission/types";

const PROPS: Record<string, string> = { cup: "a cup", book: "a book", table: "a table", keys: "keys", shoe: "a shoe" };

/** "coins, a pen, a book, a cup and keys" from an inventory (body parts and furniture left out). */
const ARTICLE: Record<string, string> = { coins: "a few coins", pen: "a pen", book: "a book", cup: "a cup", keys: "keys" };
function needs(items: { id: string }[]): string {
  const list = items.map((i) => ARTICLE[i.id]).filter((x): x is string => !!x);
  return `${list.slice(0, -1).join(", ")} and ${list.at(-1)} on a table`;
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
  const due = dueWords(Object.values(progress.vocab), now, progress.settings.language).length;
  const [packs, setPacks] = useState(listPacks);
  const props = [...new Set(mission.steps.flatMap((s) => s.objects))].filter((o) => PROPS[o]).map((o) => PROPS[o]);
  const a = device.availability;
  const canPrepare = a === "downloadable" || a === "downloading";

  return (
    <main className="home">
      <header className="brand">
        <span className="logo" aria-hidden="true">
          F
        </span>
        Fetch
        <nav className="top-nav">
          <button className="pill" onClick={onProgress}>
            {days > 0 ? `${days}-day streak` : "Progress"}
            {due > 0 && <span className="due">{due} due</span>}
          </button>
          <button className="pill" onClick={onSettings} aria-label="Settings">
            Settings
          </button>
        </nav>
      </header>

      <section className="hero">
        <p className="eyebrow">Listening practice for language exams</p>
        <h1>
          Understand what you hear by <mark>doing</mark> it.
        </h1>
        <p className="lede">
          A character gives you a short instruction in German, French or Spanish. You do it with things on your table.
          Your camera, checked by AI (on your device when it can be), proves you understood. Built for the listening
          part of exams like the A1 German certificate for Germany&apos;s family-reunion visa.
        </p>
      </section>

      <section className="mission-card exam-card" aria-label="German A1 exam practice">
        <div className="cast">
          {VISA_MISSION.cast.map((c) => (
            <Portrait key={c.id} id={c.id} size={64} />
          ))}
        </div>
        <div className="mission-meta">
          <p className="eyebrow">Exam Ready · German · A1</p>
          <h2>{VISA_MISSION.title}</h2>
          <p className="need">
            {VISA_MISSION.steps.length} spoken instructions · about 3 minutes · numbers, objects and the body, like the A1
            listening test. You&apos;ll need {needs(VISA_INVENTORY)}.
          </p>
        </div>
        <button className="cta" onClick={() => onStart(VISA_MISSION)}>
          Start German A1 practice
        </button>
      </section>

      <section className="talk-card" aria-label="German A1 speaking practice">
        <Portrait id="weber" size={48} />
        <div>
          <b>Then talk to Frau Weber</b>
          <span>The A1 speaking test starts with introducing yourself. Practise it out loud with her.</span>
        </div>
        <button className="ghost" onClick={onTalk}>
          Start speaking practice
        </button>
      </section>

      <section className="mission-card secondary" aria-label="Mission">
        <div className="cast">
          {mission.cast.map((c) => (
            <Portrait key={c.id} id={c.id} size={48} />
          ))}
        </div>
        <div className="mission-meta">
          <p className="eyebrow">Demo · Spanish · {mission.level}</p>
          <h2>{mission.title}</h2>
          <p className="need">
            {mission.steps.length} steps · you'll need {props.slice(0, -1).join(", ")} and {props.at(-1)}
          </p>
        </div>
        <button className="cta alt" onClick={() => onStart(mission)}>
          Play the demo mission
        </button>
      </section>

      <section className="create-card" aria-label="Create a mission">
        <div>
          <p className="eyebrow">Your room, your story</p>
          <h2>Make a mission from your room</h2>
          <p className="need">Snap a few photos. Gemini lists your objects, writes a story at your level and voices it. Spanish, French or German.</p>
        </div>
        <button className="cta alt" onClick={onCreate}>
          Create a mission
        </button>
      </section>

      {onReplay && (
        <section className="create-card replay-entry" aria-label="Watch a replay">
          <div>
            <p className="eyebrow">No camera? No objects?</p>
            <h2>Watch a recorded session</h2>
            <p className="need">A real mission, recorded earlier, played through the real game logic. Clearly marked REPLAY — not live.</p>
          </div>
          <button className="cta alt" onClick={onReplay}>
            Watch the replay
          </button>
        </section>
      )}

      <section className="more-ways" aria-label="More ways to practise">
        <h2 className="section-title">More ways to practise</h2>
        <ul>
          <li>
            <div>
              <b>Point and learn</b>
              <span>Hold up any object, hear its name, then use it.</span>
            </div>
            <button className="ghost" onClick={onLearn}>
              Point and learn
            </button>
          </li>
          <li>
            <div>
              <b>Relay, for two</b>
              <span>One of you says the instruction, the other does it. Phones and laptops.</span>
            </div>
            <button className="ghost" onClick={onCoop}>
              Play together
            </button>
          </li>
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
                <button
                  className="icon"
                  aria-label={`Delete ${p.mission.title}`}
                  onClick={() => void removePack(p.mission.id).then(() => setPacks(listPacks()))}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={`device-chip ${a === "available" ? "ok" : canPrepare ? "warn" : "cloud"}`} aria-live="polite">
        <span className="chip-dot" />
        <span>{a ? deviceLabel[a] : "Checking this device…"}</span>
        {canPrepare && (
          <button className="ghost" onClick={() => void device.prepare()} disabled={device.progress !== undefined}>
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
              <li>
                Your computer needs either a graphics card with more than 4 GB of memory, or 16 GB of RAM and at least 4 CPU cores. Chrome downloads
                the model once.
              </li>
            </ol>
            <p className="small">Everything still works without it: camera checks run in the cloud (slower, and each checked frame leaves this device).</p>
            <button className="ghost" onClick={() => void device.recheck()}>
              Check again
            </button>
          </details>
        )}
        {a === "available" && (nanoMedianMs() ?? 0) > cfg("device_slow_ms") && (
          <span className="small">
            Measured here: about {Math.round((nanoMedianMs() ?? 0) / 1000)} s per check, so live camera checks use the cloud; hints and private mode stay on
            the device.
          </span>
        )}
        {a === "available" && (
          <a className="bench-link" href="#/bench">
            Measure on-device accuracy on this computer (2 minutes)
          </a>
        )}
      </section>

      <ol className="steps-how">
        <li>
          <b>Listen.</b> No subtitles at first — it's a listening game.
        </li>
        <li>
          <b>Do it.</b> Put the keys in the shoe. Lift the cup.
        </li>
        <li>
          <b>Proven.</b> An AI model checks the camera and the story moves on.
        </li>
      </ol>

      <p className="privacy">
        On supported devices the camera is checked by Gemini Nano on your device; frames don't leave it. Otherwise
        single frames go to Gemini in the cloud, and the app tells you so.
      </p>
    </main>
  );
}
