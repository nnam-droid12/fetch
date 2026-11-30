import { useCallback, useEffect, useRef, useState } from "react";
import { InferenceSource } from "firebase/ai";
import { auth } from "../firebase";
import { DEMO_MISSION, VISA_MISSION, clipUrl, missionDone, type Mission } from "../mission/types";
import { fallbackMission, THEMES, type Theme } from "../gen/mission";
import type { Language } from "../mission/level";
import { chime, playLine } from "../audio/voice";
import { openCamera } from "../camera";
import { useFrameChecker } from "../game/useFrameChecker";
import { cfg } from "../config";
import { createRoom, handlerOf, joinRoom, leaveRoom, markDone, markSaid, startGame, watchRoom, type Device, type Room } from "../coop/room";
import { canHear, hear, speechWhere, type SpeechWhere } from "../coop/speech";
import { checkSpoken, type SpeakVerdict } from "../coop/speakCheck";
import type { CallLog } from "../ai/router";
import { EngineBar } from "./EngineBar";
import type { Stage } from "../ai/policy";
import { Portrait } from "./Portrait";
import type { DeviceStatus } from "./useDevice";
import { getProgress } from "../progress/store";

const HEIST = THEMES.find((t) => t.id === "heist") as Theme;

export function coopMission(missionId: string, language: string): Mission {
  if (missionId === DEMO_MISSION.id) return DEMO_MISSION;
  if (missionId === VISA_MISSION.id) return VISA_MISSION;
  return { ...fallbackMission(HEIST, language as Language, "A1", `fallback-gestures-${language}`), title: "Warm-up drill" };
}

function deviceLabel(): string {
  const ua = navigator.userAgent;
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Windows/.test(ua) ? "Windows" : /Mac/.test(ua) ? "Mac" : "Linux";
  return `Chrome on ${os}`;
}

const COOP_CHECKS: Stage[] = ["frame_check", "tie_break"];

export function Coop({ device, onExit }: { device: DeviceStatus; onExit: () => void }) {
  const [code, setCode] = useState<string>();
  const [room, setRoom] = useState<Room | null>(null);
  const [joinCode, setJoinCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const me = auth.currentUser?.uid;
  const myDevice: Device = { platform: "web", onDevice: device.availability === "available", label: deviceLabel() };

  useEffect(() => {
    if (!code) return;
    return watchRoom(code, setRoom, (e) => setError(e.message));
  }, [code]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
  };

  if (!code || !room) {
    return (
      <main className="create">
        <header className="create-top">
          <button className="icon" onClick={onExit} aria-label="Back to home">
            ←
          </button>
          <p className="eyebrow">Play together</p>
        </header>
        <section className="create-body">
          <h1>Relay: one says it, the other does it.</h1>
          <p className="lede">
            Two phones or laptops, anywhere. Each round one of you gets a secret instruction and must <b>say it</b> in{" "}
            {getProgress().settings.language === "fr" ? "French" : getProgress().settings.language === "de" ? "German" : "Spanish"}; the
            other <b>does it</b> on camera. Then you swap. Talk on a call, or sit in the same room.
          </p>
          <div className="coop-choice">
            <div className="coop-card">
              <h2>Start a room</h2>
              <p className="small">You'll get a 5-letter code to share.</p>
              <button
                className="cta"
                disabled={busy}
                onClick={() => void run(async () => setCode(await createRoom(getProgress().settings.language, `fallback-gestures-${getProgress().settings.language}`, myDevice)))}
              >
                Create room
              </button>
            </div>
            <div className="coop-card">
              <h2>Join a room</h2>
              <input
                className="code-input"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5))}
                placeholder="CODE"
                aria-label="Room code"
              />
              <button
                className="cta"
                disabled={busy || joinCode.length !== 5}
                onClick={() =>
                  void run(async () => {
                    await joinRoom(joinCode, myDevice);
                    setCode(joinCode);
                  })
                }
              >
                Join
              </button>
            </div>
          </div>
          {error && (
            <p className="note" role="alert">
              {error}
            </p>
          )}
        </section>
      </main>
    );
  }

  if (room.status === "lobby") return <Lobby room={room} me={me} onExit={onExit} />;
  if (room.status === "done") return <CoopDone room={room} onExit={onExit} />;
  return <Round key={room.step} room={room} me={me} onExit={() => void leaveRoom(room).then(onExit)} />;
}

function Lobby({ room, me, onExit }: { room: Room; me?: string; onExit: () => void }) {
  const isHost = me === room.host;
  const [missionId, setMissionId] = useState(room.missionId);
  const players = [room.host, room.guest].filter(Boolean) as string[];
  return (
    <main className="create">
      <header className="create-top">
        <button className="icon" onClick={onExit} aria-label="Leave">
          ←
        </button>
        <p className="eyebrow">Room</p>
      </header>
      <section className="create-body">
        <p className="lede">Share this code with your partner:</p>
        <p className="room-code" aria-label={`Room code ${room.code.split("").join(" ")}`}>
          {room.code}
        </p>
        <ul className="players">
          {players.map((p, i) => {
            const d = room.devices[p];
            return (
              <li key={p}>
                <Portrait id={i === 0 ? "lola" : "bruno"} size={44} />
                <div>
                  <b>
                    {p === me ? "You" : "Partner"} {p === room.host ? "· host" : ""}
                  </b>
                  <span className="small">
                    {d?.label ?? "?"} · {d?.onDevice ? "on-device AI ready" : "cloud checks"}
                  </span>
                </div>
              </li>
            );
          })}
          {players.length < 2 && <li className="waiting">Waiting for your partner to join…</li>}
        </ul>
        {isHost ? (
          <>
            <div className="pickers">
              <label>
                Mission
                <select value={missionId} onChange={(e) => setMissionId(e.target.value)}>
                  <option value={`fallback-gestures-${room.language}`}>Warm-up drill (gestures, no objects)</option>
                  {room.language === "es" && <option value={DEMO_MISSION.id}>The Breakfast Heist (both need a cup, book, keys, shoe)</option>}
                  {room.language === "de" && <option value={VISA_MISSION.id}>Exam Ready: German A1 (both need a computer mouse, a pen and a notebook)</option>}
                </select>
              </label>
            </div>
            <button className="cta next" disabled={players.length < 2} onClick={() => void startGame(room.code, missionId, room.language)}>
              {players.length < 2 ? "Waiting for partner" : "Start"}
            </button>
          </>
        ) : (
          <p className="lede">The host picks the mission and starts.</p>
        )}
      </section>
    </main>
  );
}

function Round({ room, me, onExit }: { room: Room; me?: string; onExit: () => void }) {
  const mission = coopMission(room.missionId, room.language);
  const step = mission.steps[room.step];
  const amHandler = me === handlerOf(room);
  if (!step) return null;
  return (
    <main className={amHandler ? "create coop-round" : "play"}>
      {amHandler ? (
        <HandlerView room={room} mission={mission} onExit={onExit} />
      ) : (
        <AgentView room={room} mission={mission} onExit={onExit} />
      )}
    </main>
  );
}

function RoundProgress({ room, mission }: { room: Room; mission: Mission }) {
  return (
    <ol className="progress" aria-label={`Round ${room.step + 1} of ${mission.steps.length}`}>
      {mission.steps.map((s, i) => (
        <li key={s.id} className={i < room.step ? "done" : i === room.step ? "now" : ""} />
      ))}
    </ol>
  );
}

function HandlerView({ room, mission, onExit }: { room: Room; mission: Mission; onExit: () => void }) {
  const step = mission.steps[room.step] ?? mission.steps[0];
  const [listening, setListening] = useState(false);
  const [partial, setPartial] = useState("");
  const [where, setWhere] = useState<SpeechWhere>();
  useEffect(() => {
    void speechWhere(room.language).then(setWhere);
  }, [room.language]);
  const [result, setResult] = useState<{ heard: string; verdict: SpeakVerdict; log?: CallLog }>();
  const [error, setError] = useState<string>();
  const [misses, setMisses] = useState(0);
  const stopRef = useRef<() => void>(() => {});
  if (!step) return null;
  const said = room.phase === "said";

  const speak = async () => {
    setError(undefined);
    setResult(undefined);
    setPartial("");
    setListening(true);
    try {
      const l = hear(room.language, where, setPartial);
      stopRef.current = l.stop;
      const heard = await l.result;
      setListening(false);
      if (!heard) return setError("I didn't catch that. Tap the mic, say the whole sentence, then tap again when you're done.");
      const { verdict, log } = await checkSpoken(step.line, heard, room.language);
      setResult({ heard, verdict, log });
      if (verdict.pass) await markSaid(room.code, heard);
      else setMisses((m) => m + 1);
    } catch (e) {
      setListening(false);
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const ranOn = result?.log?.ranOn;
  return (
    <>
      <header className="create-top">
        <button className="icon" onClick={onExit} aria-label="Leave">
          ←
        </button>
        <RoundProgress room={room} mission={mission} />
      </header>
      <section className="create-body">
        <p className="eyebrow">Your turn to give the order</p>
        <h1 className="brief-line" lang={room.language}>
          “{step.line}”
        </h1>
        <p className="small">{step.line_en}</p>
        <div className="row-buttons">
          <button className="ghost" onClick={() => void playLine(clipUrl(mission, step.id), step.line, room.language)}>
            ▶ Hear it
          </button>
        </div>
        {said ? (
          <p className="note">✓ Said! Now your partner has to do it — watch their screen or listen for the cheer.</p>
        ) : canHear() ? (
          <button className={`cta mic ${listening ? "on" : ""}`} onClick={() => (listening ? stopRef.current() : void speak())}>
            {listening ? (where === "on-device" ? "Listening… tap when you've finished" : "Recording… tap when you've finished") : "🎙 Say it to your partner"}
          </button>
        ) : (
          <button className="cta" onClick={() => void markSaid(room.code, "(no speech recognition: self-reported)")}>
            I said it out loud
          </button>
        )}
        {/* Accents and laptop microphones defeat recognition sometimes: never a dead end. */}
        {!said && !listening && misses >= 2 && canHear() && (
          <button className="ghost" onClick={() => void markSaid(room.code, "(not recognised after two tries: self-reported)")}>
            I said it — continue (not checked)
          </button>
        )}
        {listening && partial && <p className="lede">“{partial}”</p>}
        {result && !said && (
          <p className="note" role="status">
            {result.verdict.pass ? "✓" : "Not quite —"} I heard “{result.heard}”. {result.verdict.pass ? "" : `${result.verdict.reason}. Try again.`}
          </p>
        )}
        {result && (
          <p className="small">
            Speaking check:{" "}
            {result.log ? (
              <span className={`badge inline ${ranOn === InferenceSource.ON_DEVICE ? "device" : "cloud"}`}>
                {ranOn === InferenceSource.ON_DEVICE ? "ON-DEVICE" : "CLOUD"} · {result.log.latencyMs} ms
              </span>
            ) : (
              "word match in code (no model call needed)"
            )}{" "}
            · {Math.round(result.verdict.overlap * 100)}% of key words
          </p>
        )}
        {error && (
          <p className="note" role="alert">
            {error}
          </p>
        )}
      </section>
    </>
  );
}

function AgentView({ room, mission, onExit }: { room: Room; mission: Mission; onExit: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [success, setSuccess] = useState(false);
  const step = mission.steps[room.step];
  const said = room.phase === "said";

  useEffect(() => {
    let stream: MediaStream | undefined;
    let cancelled = false;
    if (videoRef.current)
      openCamera(videoRef.current)
        .then((s) => {
          stream = s;
          if (cancelled) s.getTracks().forEach((t) => t.stop());
        })
        .catch(() => {});
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const onPass = useCallback(() => {
    setSuccess(true);
    chime();
    void markDone(room.code, room.step, mission.steps.length - 1);
  }, [room.code, room.step, mission.steps.length]);

  const checker = useFrameChecker({
    videoRef,
    question: step?.visual_check ?? "",
    stepKey: `${room.code}-${room.step}`,
    active: said && !success,
    isFinalStep: room.step === mission.steps.length - 1,
    threshold: cfg("check_confidence_threshold"),
    onPass,
  });
  const ranOn = checker.lastLog?.ranOn;

  return (
    <>
      <video ref={videoRef} className={`feed ${checker.inFlight ? "checking" : ""}`} playsInline muted />
      <header className="play-top">
        <button className="icon" onClick={onExit} aria-label="Leave">
          ←
        </button>
        <RoundProgress room={room} mission={mission} />
      </header>
      <EngineBar stages={COOP_CHECKS} />
      {success && (
        <div className="success" aria-live="assertive">
          <div className="tick">✓</div>
          <p>¡Perfecto!</p>
        </div>
      )}
      <div className="play-bottom">
      <section className="speaker-card">
        <Portrait id="bruno" />
        <div className="speaker-body">
          <p className="speaker-name">Your turn to act</p>
          <p className="hint">{said ? "Your partner gave the order. Do it!" : "Listen — your partner is about to tell you what to do."}</p>
        </div>
      </section>
      <footer className="play-status" aria-live="polite">
        {said && <span className="status-text">{checker.inFlight ? "Watching…" : "Your move"}</span>}
        {checker.lastLog && (
          <span className={`badge ${ranOn === InferenceSource.ON_DEVICE ? "device" : ranOn === InferenceSource.IN_CLOUD ? "cloud" : "fail"}`}>
            {ranOn === InferenceSource.ON_DEVICE ? "ON-DEVICE" : ranOn === InferenceSource.IN_CLOUD ? "CLOUD" : "CHECK FAILED"} · {checker.lastLog.latencyMs} ms
          </span>
        )}
      </footer>
      </div>
    </>
  );
}

function CoopDone({ room, onExit }: { room: Room; onExit: () => void }) {
  const mission = coopMission(room.missionId, room.language);
  return (
    <main className="complete">
      <p className="eyebrow">Mission complete — together</p>
      <h1>
        <mark lang={room.language}>{missionDone(room.language)}</mark>
      </h1>
      <p className="lede">
        {mission.title}: {mission.steps.length} rounds, each one said by one of you and done by the other.
      </p>
      <button className="cta" onClick={onExit}>
        Home
      </button>
    </main>
  );
}
