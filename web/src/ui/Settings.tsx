import type { Language, Level } from "../mission/level";
import { resetProgress, updateSettings, useProgress } from "../progress/store";

export function Settings({ onBack }: { onBack: () => void }) {
  const { settings } = useProgress();
  return (
    <main className="settings">
      <header className="create-top">
        <button className="icon" onClick={onBack} aria-label="Back to home">
          ←
        </button>
        <p className="eyebrow">Settings</p>
      </header>

      <section className="pickers">
        <label>
          Language
          <select value={settings.language} onChange={(e) => updateSettings({ language: e.target.value as Language })}>
            <option value="es">Spanish</option>
            <option value="fr">French</option>
            <option value="de">German</option>
          </select>
        </label>
        <label>
          Level
          <select value={settings.level} onChange={(e) => updateSettings({ level: e.target.value as Level })}>
            <option value="A1">A1 · beginner</option>
            <option value="A2">A2 · elementary</option>
            <option value="B1">B1 · intermediate</option>
          </select>
        </label>
        <label>
          Voice speed · {settings.voiceRate.toFixed(2)}×
          <input
            type="range"
            min={0.8}
            max={1.1}
            step={0.05}
            value={settings.voiceRate}
            onChange={(e) => updateSettings({ voiceRate: Number(e.target.value) })}
          />
        </label>
      </section>

      <h2 className="settings-group">Accessibility</h2>
      <section className="setting-row">
        <label>
          <input type="checkbox" checked={!!settings.handsFree} onChange={(e) => updateSettings({ handsFree: e.target.checked })} />
          Hands-free play: say &quot;again&quot;, &quot;slower&quot;, &quot;words&quot;, &quot;English&quot; or &quot;skip&quot; instead of tapping, while your hands are
          busy (recognised on this device only; needs Chrome&apos;s on-device speech)
        </label>
      </section>
      <section className="setting-row">
        <label>
          <input type="checkbox" checked={!!settings.captionsAlways} onChange={(e) => updateSettings({ captionsAlways: e.target.checked })} />
          Captions from the start, with no points penalty (for hard-of-hearing learners)
        </label>
      </section>
      <section className="setting-row">
        <label>
          Text size{" "}
          <select value={settings.textSize ?? "normal"} onChange={(e) => updateSettings({ textSize: e.target.value as "normal" | "large" | "xlarge" })}>
            <option value="normal">Normal</option>
            <option value="large">Large</option>
            <option value="xlarge">Extra large</option>
          </select>
        </label>
      </section>
      <section className="setting-row">
        <label>
          <input type="checkbox" checked={!!settings.highContrast} onChange={(e) => updateSettings({ highContrast: e.target.checked })} />
          High contrast
        </label>
      </section>
      <section className="setting-row">
        <label>
          <input type="checkbox" checked={!!settings.reduceMotion} onChange={(e) => updateSettings({ reduceMotion: e.target.checked })} />
          Less motion (also follows your system setting)
        </label>
      </section>

      <h2 className="settings-group">Privacy and play</h2>
      <section className="setting-row">
        <label>
          <input type="checkbox" checked={!!settings.privateCamera} onChange={(e) => updateSettings({ privateCamera: e.target.checked })} />
          Private camera mode: camera frames are checked only on this device and never sent to the cloud (needs on-device AI; without it you
          confirm each step yourself)
        </label>
      </section>

      <section className="setting-row">
        <label>
          <input type="checkbox" checked={settings.speakBack !== false} onChange={(e) => updateSettings({ speakBack: e.target.checked })} />
          Speaking practice: after some steps, say what you did (your voice is turned into text on this device where Chrome supports it)
        </label>
      </section>

      <section className="setting-row">
        <label>
          <input type="checkbox" checked={!!settings.seated} onChange={(e) => updateSettings({ seated: e.target.checked })} />
          Seated mode: every step within arm&apos;s reach, no standing up (for wheelchair users, older learners or a small space)
        </label>
      </section>

      <section className="setting-row">
        <label>
          <input type="checkbox" checked={settings.proofFrames} onChange={(e) => updateSettings({ proofFrames: e.target.checked })} />
          Keep proof frames on my scorecard (they never leave this device)
        </label>
      </section>

      <section className="setting-row">
        <label>
          <input type="checkbox" checked={!!settings.recordNext} onChange={(e) => updateSettings({ recordNext: e.target.checked })} />
          Record my next mission for Replay mode (saves the camera video and the AI's decisions as files on this computer)
        </label>
      </section>

      <section>
        <h2 className="section-title">Why it's private</h2>
        <p className="lede">
          Fetch watches the camera to check what you did. Where your device can run Gemini Nano, every check happens on
          the device and no image leaves it — the “How it works” panel shows “0 KB sent to the cloud”. Where it can't,
          single still frames go to Gemini in the cloud, the badge says CLOUD, and nothing is stored. Your word progress
          syncs to your anonymous account so it survives a new phone; images never do.
        </p>
      </section>

      <section className="row-buttons">
        <button
          className="ghost danger"
          onClick={() => {
            if (confirm("Reset all your word progress on this device?")) resetProgress();
          }}
        >
          Reset progress
        </button>
        <a className="ghost" href="#/lab">
          Developer lab
        </a>
      </section>
    </main>
  );
}
