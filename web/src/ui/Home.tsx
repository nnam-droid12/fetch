import type { Mission } from "../mission/types";
import { Portrait } from "./Portrait";
import { deviceLabel, type DeviceStatus } from "./useDevice";

const PROPS: Record<string, string> = { cup: "a cup", book: "a book", table: "a table", keys: "keys", shoe: "a shoe" };

export function Home({ mission, device, onStart }: { mission: Mission; device: DeviceStatus; onStart: () => void }) {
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
      </header>

      <section className="hero">
        <h1>
          Learn a language by <mark>doing</mark> what the voices tell you.
        </h1>
        <p className="lede">
          A character speaks Spanish. You do what they said. Your camera, watched by an AI model on your own device,
          confirms you understood.
        </p>
      </section>

      <section className="mission-card" aria-label="Mission">
        <div className="cast">
          {mission.cast.map((c) => (
            <Portrait key={c.id} id={c.id} size={64} />
          ))}
        </div>
        <div className="mission-meta">
          <p className="eyebrow">Mission · Spanish · {mission.level}</p>
          <h2>{mission.title}</h2>
          <p className="need">
            {mission.steps.length} steps · about 3 minutes · you'll need {props.slice(0, -1).join(", ")} and{" "}
            {props.at(-1)}
          </p>
        </div>
        <button className="cta" onClick={onStart}>
          Start mission
        </button>
      </section>

      <section className={`device-chip ${a === "available" ? "ok" : canPrepare ? "warn" : "cloud"}`} aria-live="polite">
        <span className="chip-dot" />
        <span>{a ? deviceLabel[a] : "Checking this device…"}</span>
        {canPrepare && (
          <button className="ghost" onClick={() => void device.prepare()} disabled={device.progress !== undefined}>
            {device.progress !== undefined ? `Downloading ${Math.round(device.progress * 100)}%` : "Download"}
          </button>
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
