import { useEffect, useState } from "react";
import { ensureSignedIn } from "./firebase";
import { DEMO_MISSION, type Mission } from "./mission/types";
import { unlockAudio } from "./audio/voice";
import { Home } from "./ui/Home";
import { Play, type MissionResult, type ReplaySource } from "./ui/Play";
import { validateBundle } from "./replay/replay";
import { Complete } from "./ui/Complete";
import { Create } from "./ui/Create";
import { Lab } from "./ui/Lab";
import { Onboarding } from "./ui/Onboarding";
import { ProgressScreen } from "./ui/ProgressScreen";
import { Settings } from "./ui/Settings";
import { Coop } from "./ui/Coop";
import { useDevice } from "./ui/useDevice";
import { initConfig } from "./config";
import { recordMission, updateSettings, useProgress } from "./progress/store";
import { startSync } from "./progress/sync";
import { router, Router } from "./ai/router";
import { Interview } from "./ui/Interview";
import { PointLearn } from "./ui/PointLearn";
import { Bench } from "./ui/Bench";
import { SpeedLab } from "./ui/SpeedLab";

type Screen =
  | { name: "home" }
  | { name: "create"; practise?: string[] }
  | { name: "play"; mission: Mission; run: number; replay?: ReplaySource; record?: boolean }
  | { name: "complete"; mission: Mission; result: MissionResult }
  | { name: "progress" }
  | { name: "settings" }
  | { name: "coop" }
  | { name: "learn" }
  | { name: "talk" };

export function App() {
  const [route, setRoute] = useState(location.hash);
  const [screen, setScreen] = useState<Screen>({ name: "home" });
  const device = useDevice();
  const progress = useProgress();
  const [replaySource, setReplaySource] = useState<ReplaySource>();

  // Accessibility settings apply to the whole page (styles.css reads these attributes).
  const { textSize, highContrast, reduceMotion } = progress.settings;
  useEffect(() => {
    const el = document.documentElement;
    el.dataset.text = textSize ?? "normal";
    el.dataset.contrast = highContrast ? "high" : "normal";
    el.dataset.motion = reduceMotion ? "reduce" : "normal";
  }, [textSize, highContrast, reduceMotion]);

  useEffect(() => {
    const onHash = () => setRoute(location.hash);
    window.addEventListener("hashchange", onHash);
    void ensureSignedIn();
    void initConfig();
    const stopSync = startSync();
    // A recorded demo session, if one ships with the site (web/public/replay/demo/).
    fetch("/replay/demo/bundle.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((raw: unknown) => {
        const bundle = validateBundle(raw);
        setReplaySource({ bundle, videoUrl: `/replay/demo/${bundle.video}` });
      })
      .catch(() => setReplaySource(undefined));
    return () => {
      window.removeEventListener("hashchange", onHash);
      stopSync();
    };
  }, []);

  if (route === "#/lab") return <Lab />;
  if (route === "#/speed")
    return (
      <SpeedLab
        onExit={() => {
          location.hash = "";
        }}
      />
    );
  if (route === "#/bench")
    return (
      <Bench
        onExit={() => {
          location.hash = "";
        }}
      />
    );
  if (!progress.settings.onboarded) return <Onboarding onDone={() => setScreen({ name: "home" })} />;

  const home = () => setScreen({ name: "home" });
  const play = (mission: Mission) => {
    unlockAudio();
    // Start the on-device model download during the click (Chrome needs user activation).
    void device.prepare();
    const record = !!progress.settings.recordNext;
    if (record) updateSettings({ recordNext: false });
    setScreen({ name: "play", mission, run: Date.now(), record });
  };
  const create = (practise?: string[]) => {
    void device.prepare();
    setScreen({ name: "create", practise });
  };

  switch (screen.name) {
    case "home":
      return (
        <Home
          mission={DEMO_MISSION}
          device={device}
          onStart={play}
          onCreate={() => create()}
          onProgress={() => setScreen({ name: "progress" })}
          onSettings={() => setScreen({ name: "settings" })}
          onReplay={
            replaySource
              ? () => {
                  unlockAudio();
                  setScreen({ name: "play", mission: DEMO_MISSION, run: Date.now(), replay: replaySource });
                }
              : undefined
          }
          onLearn={() => {
            unlockAudio();
            void device.prepare();
            setScreen({ name: "learn" });
          }}
          onTalk={() => {
            unlockAudio();
            setScreen({ name: "talk" });
          }}
          onCoop={() => {
            unlockAudio();
            void device.prepare();
            setScreen({ name: "coop" });
          }}
        />
      );
    case "create":
      return <Create device={device} practise={screen.practise} onPlay={play} onExit={home} />;
    case "play":
      return (
        <Play
          key={screen.run}
          mission={screen.mission}
          replay={screen.replay}
          record={screen.record}
          onExit={home}
          onDone={(result) => {
            const s = Router.summarize(router.logsSnapshot());
            recordMission(
              {
                missionId: screen.mission.id,
                title: screen.mission.title,
                language: screen.mission.language,
                level: screen.mission.level,
                theme: screen.mission.theme,
                finishedAt: Date.now(),
                seconds: result.seconds,
                onDeviceChecks: s.onDevice,
                cloudCalls: s.cloud,
              },
              result.words,
              result.points,
            );
            setScreen({ name: "complete", mission: screen.mission, result });
          }}
        />
      );
    case "complete":
      return <Complete mission={screen.mission} result={screen.result} onAgain={() => play(screen.mission)} onHome={home} onPractice={(w) => create(w)} />;
    case "progress":
      return <ProgressScreen onBack={home} onPractice={(w) => create(w)} />;
    case "settings":
      return <Settings onBack={home} />;
    case "coop":
      return <Coop device={device} onExit={home} />;
    case "learn":
      return <PointLearn onExit={home} />;
    case "talk":
      return <Interview onExit={home} />;
  }
}
