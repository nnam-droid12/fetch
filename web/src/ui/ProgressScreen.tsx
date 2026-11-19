import { useState } from "react";
import { useProgress } from "../progress/store";
import { dueWords, localDay, streak, wordsToReuse, BOX_DAYS } from "../progress/srs";

const STATUS_LABEL = { proven: "Proven", shaky: "Shaky", missed: "Missed" } as const;

export function ProgressScreen({ onBack, onPractice }: { onBack: () => void; onPractice: (words: string[]) => void }) {
  const p = useProgress();
  const lang = p.settings.language;
  const [now] = useState(() => Date.now());
  const words = Object.values(p.vocab).filter((w) => w.language === lang).sort((a, b) => a.box - b.box || a.lemma.localeCompare(b.lemma));
  const due = dueWords(words, now, lang);
  const reuse = wordsToReuse(words, now, lang);
  const days = streak(p.playDays, localDay(new Date()));
  const count = (s: string) => words.filter((w) => w.status === s).length;

  return (
    <main className="progress-screen">
      <header className="create-top">
        <button className="icon" onClick={onBack} aria-label="Back to home">
          ←
        </button>
        <p className="eyebrow">Your progress · {lang.toUpperCase()}</p>
      </header>

      <dl className="how-stats four">
        <div>
          <dt>Day streak</dt>
          <dd>{days}</dd>
        </div>
        <div>
          <dt>Proven</dt>
          <dd>{count("proven")}</dd>
        </div>
        <div>
          <dt>Shaky</dt>
          <dd>{count("shaky")}</dd>
        </div>
        <div>
          <dt>Missed</dt>
          <dd>{count("missed")}</dd>
        </div>
      </dl>

      {words.length === 0 ? (
        <section className="empty-state">
          <h2>No words yet.</h2>
          <p className="lede">Finish a mission and every word you act out lands here, with a review schedule.</p>
        </section>
      ) : (
        <>
          <section>
            <h2 className="section-title">Due for review: {due.length}</h2>
            {reuse.length > 0 && (
              <button className="cta" onClick={() => onPractice(reuse)}>
                Make a mission with {reuse.join(", ")}
              </button>
            )}
          </section>
          <table className="vocab">
            <thead>
              <tr>
                <th>Word</th>
                <th>Status</th>
                <th>Box</th>
                <th>Next review</th>
              </tr>
            </thead>
            <tbody>
              {words.map((w) => (
                <tr key={w.lemma}>
                  <td>
                    <b lang={lang}>{w.lemma}</b>
                    {w.gloss && <span className="small"> · {w.gloss}</span>}
                  </td>
                  <td>
                    <span className={`status ${w.status}`}>{STATUS_LABEL[w.status]}</span>
                  </td>
                  <td>
                    {w.box}/5
                  </td>
                  <td>{w.due <= now ? "now" : `in ${Math.ceil((w.due - now) / 86_400_000)} d`}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="small">
            Leitner boxes: proven words move up a box (review after {BOX_DAYS.join(", ")} days), shaky words stay, missed
            words go back to box 1.
          </p>
        </>
      )}
    </main>
  );
}
