import { useEffect, useRef, useState } from "react";
import { clipUrl, judgeAnswer, line, TOPICS, TOPIC_LABEL, type InterviewVerdict, type Topic } from "../ai/interview";
import { hear, installOnDeviceSpeech, speechWhere, type Listening, type SpeechWhere } from "../coop/speech";
import { playLine, type Playing } from "../audio/voice";
import { Portrait } from "./Portrait";

type Phase = "start" | "asking" | "turn" | "listening" | "judging" | "verdict" | "done";
type Results = Partial<Record<Topic, InterviewVerdict & { heard: string }>>;

const DONE_KEY = "fetch.speaking.done.v1";
/** Whether this learner has finished a speaking practice with at least one answer (shown on Home). */
export function speakingDone(): boolean {
  try {
    return localStorage.getItem(DONE_KEY) === "1";
  } catch {
    return false;
  }
}

/** Next topic still to ask after `t` (undefined at the end). */
export const nextTopic = (t: Topic | undefined): Topic | undefined => (t === undefined ? TOPICS[0] : TOPICS[TOPICS.indexOf(t) + 1]);

/**
 * Speaking practice with Frau Weber: the first part of the A1 speaking test, introducing yourself. One
 * recorded question at a time; you answer out loud; each answer is judged on the device when Gemini Nano
 * is ready (the cloud otherwise), and the checklist fills only from verified verdicts.
 */
export function Interview({ onExit }: { onExit: () => void }) {
  const [phase, setPhase] = useState<Phase>("start");
  const [topic, setTopic] = useState<Topic>();
  const [results, setResults] = useState<Results>({});
  const [heard, setHeard] = useState("");
  const [where, setWhere] = useState<SpeechWhere>();
  const [installing, setInstalling] = useState(false);
  const [talking, setTalking] = useState(false);
  const playing = useRef<Playing | null>(null);
  const listening = useRef<Listening | null>(null);

  useEffect(() => {
    void speechWhere("de").then(setWhere);
    return () => {
      playing.current?.stop();
      listening.current?.stop();
    };
  }, []);

  async function say(id: string) {
    playing.current?.stop();
    setTalking(true);
    const p = await playLine(clipUrl(id), line(id).text, "de");
    playing.current = p;
    await p.done;
    setTalking(false);
  }

  async function ask(t: Topic | undefined) {
    if (!t) {
      setPhase("done");
      setTopic(undefined);
      await say("outro");
      return;
    }
    setTopic(t);
    setHeard("");
    setPhase("asking");
    await say(t);
    setPhase("turn");
  }

  async function begin() {
    setResults({});
    setPhase("asking");
    await say("intro");
    await ask(TOPICS[0]);
  }

  async function answer() {
    if (!topic) return;
    setHeard("");
    setPhase("listening");
    const l = hear("de", where, setHeard);
    listening.current = l;
    const text = await l.result.catch(() => "");
    listening.current = null;
    setHeard(text);
    setPhase("judging");
    const { verdict } = await judgeAnswer(topic, text);
    setResults((r) => ({ ...r, [topic]: { ...verdict, heard: text } }));
    setPhase("verdict");
  }

  async function keepSpeechOnDevice() {
    setInstalling(true);
    const ok = await installOnDeviceSpeech("de");
    setInstalling(false);
    setWhere(ok ? "on-device" : await speechWhere("de"));
  }

  useEffect(() => {
    if (phase !== "done" || !TOPICS.some((t) => results[t]?.answered)) return;
    try {
      localStorage.setItem(DONE_KEY, "1");
    } catch {
      /* private window: Home just won't tick the lesson */
    }
  }, [phase, results]);

  const current = topic ? results[topic] : undefined;
  const answered = TOPICS.filter((t) => results[t]?.answered);
  const sentences = answered.filter((t) => results[t]?.fullSentence).length;

  return (
    <main className="live-talk">
      <header className="create-top">
        <button className="icon" onClick={onExit} aria-label="Back to home">
          ←
        </button>
        <p className="eyebrow">Speaking practice · German · A1</p>
      </header>

      <section className="live-hero">
        <div className={`live-portrait ${talking ? "on" : ""}`}>
          <Portrait id="weber" size={112} talking={talking} />
        </div>
        <div>
          <h1>Introduce yourself to Frau Weber.</h1>
          <p className="lede">The A1 speaking test starts like this. She asks one question at a time; you answer out loud in German. You can invent your answers.</p>
          {where && where !== "none" && (
            <p className="speech-where">
              <span className={`badge inline ${where === "on-device" ? "device" : "cloud"}`}>{where === "on-device" ? "SPEECH: ON THIS DEVICE" : "SPEECH: GEMINI, CLOUD"}</span>
              {where === "downloadable" && (
                <button className="link" disabled={installing} onClick={() => void keepSpeechOnDevice()}>
                  {installing ? "Downloading the speech pack…" : "Keep my voice on this device (one-time download)"}
                </button>
              )}
            </p>
          )}
        </div>
      </section>

      <section className="live-panel" aria-label="Topics">
        <ol className="live-topics">
          {TOPICS.map((t) => {
            const r = results[t];
            return (
              <li key={t} className={r?.answered ? "done" : t === topic ? "now" : ""}>
                <span className="tick" aria-hidden="true">
                  {r?.answered ? "✓" : ""}
                </span>
                <span className="topic">
                  <b lang="de">{TOPIC_LABEL[t].de}</b> <span>{TOPIC_LABEL[t].en}</span>
                </span>
                {r && r.words.length > 0 && (
                  <span className="words" lang="de">
                    {r.words.slice(0, 6).join(" · ")}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </section>

      <section className="live-actions" aria-live="polite">
        {where === "none" && <p className="small error">This browser can't take a spoken answer. Try Chrome on a laptop or an Android phone.</p>}
        {phase === "start" && where !== "none" && (
          <>
            <button className="cta" onClick={() => void begin()}>
              Start speaking practice
            </button>
            <p className="small">Your answers are judged by Gemini Nano on this device when it&apos;s ready, otherwise by Gemini in the cloud. Nothing is saved.</p>
          </>
        )}
        {phase === "asking" && topic && (
          <p className="question" lang="de">
            {line(topic).text}
          </p>
        )}
        {phase === "turn" && topic && (
          <>
            <p className="question" lang="de">
              {line(topic).text}
            </p>
            <div className="row-buttons">
              <button className="cta" onClick={() => void answer()}>
                🎤 Answer
              </button>
              <button className="ghost" onClick={() => void say(topic)}>
                ↻ Again
              </button>
              <button className="ghost" onClick={() => void ask(nextTopic(topic))}>
                Skip
              </button>
            </div>
            <p className="small">{line(topic).en}</p>
          </>
        )}
        {phase === "listening" && (
          <>
            <p className="heard" lang="de">
              {heard || (where === "on-device" ? "Listening…" : "Recording… tap Done when you've finished")}
            </p>
            <button className="cta" onClick={() => listening.current?.stop()}>
              Done
            </button>
          </>
        )}
        {phase === "judging" && <p className="heard">Checking your answer…</p>}
        {phase === "verdict" && topic && current && (
          <>
            <p className="heard" lang="de">
              “{current.heard || "…"}”
            </p>
            <p className={`verdict ${current.answered ? "ok" : "no"}`}>{current.answered ? (current.fullSentence ? "✓ A full answer." : "✓ Answered. Try a full sentence next time.") : current.heard ? "That didn't answer the question." : "I didn't hear anything."}</p>
            {current.better && (
              <p className="better">
                You could say: <b lang="de">{current.better}</b>
              </p>
            )}
            <div className="row-buttons">
              {!current.answered && (
                <button className="ghost" onClick={() => void answer()}>
                  Try again
                </button>
              )}
              <button className="cta" onClick={() => void ask(nextTopic(topic))}>
                Next question
              </button>
            </div>
          </>
        )}
        {phase === "done" && (
          <>
            <h2>
              {answered.length} of {TOPICS.length} questions answered{answered.length ? `, ${sentences} in full sentences` : ""}.
            </h2>
            <div className="row-buttons">
              <button className="cta" onClick={() => void begin()}>
                Practise again
              </button>
              <button className="ghost" onClick={onExit}>
                Home
              </button>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
