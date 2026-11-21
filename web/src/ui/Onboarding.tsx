import { useState } from "react";
import type { Language, Level } from "../mission/level";
import { updateSettings } from "../progress/store";
import { Portrait } from "./Portrait";

/** Placement samples: if you understand the sentence without help, you're probably at that level. */
const SAMPLES: Record<Language, Record<Level, string>> = {
  es: { A1: "Pon la taza en la mesa.", A2: "Antes de salir, deja las llaves al lado de la puerta.", B1: "Si encuentras el libro que perdí ayer, ponlo donde no lo vea nadie." },
  fr: { A1: "Mets la tasse sur la table.", A2: "Avant de partir, laisse les clés à côté de la porte.", B1: "Si tu trouves le livre que j'ai perdu hier, mets-le là où personne ne le verra." },
  de: { A1: "Stell die Tasse auf den Tisch.", A2: "Bevor du gehst, leg die Schlüssel neben die Tür.", B1: "Wenn du das Buch findest, das ich gestern verloren habe, leg es dorthin, wo es niemand sieht." },
};
const LANGS: { id: Language; label: string }[] = [
  { id: "es", label: "Spanish" },
  { id: "fr", label: "French" },
  { id: "de", label: "German" },
];

export function Onboarding({ onDone }: { onDone: () => void }) {
  const [page, setPage] = useState(0);
  const [language, setLanguage] = useState<Language>("es");
  const [understood, setUnderstood] = useState<Record<Level, boolean>>({ A1: false, A2: false, B1: false });
  const [privateCamera, setPrivateCamera] = useState(false);
  const level: Level = understood.B1 && understood.A2 ? "B1" : understood.A2 ? "A2" : "A1";

  const finish = () => {
    updateSettings({ onboarded: true, language, level, privateCamera });
    onDone();
  };

  return (
    <main className="onboard">
      <ol className="dots" aria-label={`Step ${page + 1} of 3`}>
        {[0, 1, 2].map((i) => (
          <li key={i} className={i <= page ? "on" : ""} />
        ))}
      </ol>

      {page === 0 && (
        <section className="onboard-page">
          <div className="cast">
            <Portrait id="lola" size={72} />
            <Portrait id="bruno" size={72} />
          </div>
          <h1>
            Understand it? <mark>Prove it.</mark>
          </h1>
          <p className="lede">
            Characters speak to you in the language you're learning. You do what they say with real things in your room —
            put the keys in the shoe, lift the cup. The camera confirms you understood.
          </p>
          <p className="small">
            It's based on Total Physical Response, a classic way to learn listening by acting.
          </p>
          <button className="cta" onClick={() => setPage(1)}>
            Let's set you up
          </button>
        </section>
      )}

      {page === 1 && (
        <section className="onboard-page">
          <h1>What are you learning?</h1>
          <div className="choice-row" role="radiogroup" aria-label="Language">
            {LANGS.map((l) => (
              <button key={l.id} role="radio" aria-checked={language === l.id} className={`choice ${language === l.id ? "on" : ""}`} onClick={() => setLanguage(l.id)}>
                {l.label}
              </button>
            ))}
          </div>
          <h2>Tick the sentences you understand without help</h2>
          <ul className="placement">
            {(["A1", "A2", "B1"] as Level[]).map((lv) => (
              <li key={lv}>
                <label>
                  <input type="checkbox" checked={understood[lv]} onChange={() => setUnderstood((u) => ({ ...u, [lv]: !u[lv] }))} />
                  <span lang={language}>{SAMPLES[language][lv]}</span>
                </label>
              </li>
            ))}
          </ul>
          <p className="lede">
            We'll start you at <b>{level}</b>. You can change it any time in Settings.
          </p>
          <button className="cta" onClick={() => setPage(2)}>
            Continue
          </button>
        </section>
      )}

      {page === 2 && (
        <section className="onboard-page">
          <h1>Your camera stays yours.</h1>
          <ul className="privacy-list">
            <li>
              <b>On supported devices, an AI model on your device</b> (Gemini Nano) watches the camera. Frames are checked
              there and never uploaded.
            </li>
            <li>
              <b>Otherwise, single still frames</b> go to Gemini in the cloud during a mission, and the screen says
              <span className="badge cloud inline">CLOUD</span> whenever that happens. No video is recorded or stored.
            </li>
            <li>
              <b>Room photos</b> you take to create a mission are sent once to list objects, then discarded.
            </li>
            <li>
              <b>Proof frames</b> on your scorecard stay on this device. Turn them off in Settings.
            </li>
          </ul>
          <label className="private-choice">
            <input type="checkbox" checked={privateCamera} onChange={(e) => setPrivateCamera(e.target.checked)} />
            <span>
              <b>Never send camera frames to the cloud.</b> Checks run only on this device. Without on-device AI, you confirm each step yourself.
            </span>
          </label>
          <button className="cta" onClick={finish}>
            Allow camera when asked — let's play
          </button>
        </section>
      )}
    </main>
  );
}
