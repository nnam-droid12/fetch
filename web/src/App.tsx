import { useEffect, useState } from "react";
import { ensureSignedIn } from "./firebase";
import { DEMO_MISSION, type Mission } from "./mission/types";
import { unlockAudio } from "./audio/voice";
import { Home } from "./ui/Home";
import { Play, type MissionResult } from "./ui/Play";
import { Complete } from "./ui/Complete";
import { Create } from "./ui/Create";
import { Lab } from "./ui/Lab";
import { useDevice } from "./ui/useDevice";
import { initConfig } from "./config";

type Screen =
  | { name: "home" }
  | { name: "create" }
  | { name: "play"; mission: Mission; run: number }
  | { name: "complete"; mission: Mission; result: MissionResult };

export function App() {
  const [route, setRoute] = useState(location.hash);
  const [screen, setScreen] = useState<Screen>({ name: "home" });
  const device = useDevice();

  useEffect(() => {
    const onHash = () => setRoute(location.hash);
    window.addEventListener("hashchange", onHash);
    void ensureSignedIn();
    void initConfig();
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  if (route === "#/lab") return <Lab />;

  const play = (mission: Mission) => {
    unlockAudio();
    // Start the on-device model download during the click (Chrome needs user activation).
    void device.prepare();
    setScreen({ name: "play", mission, run: Date.now() });
  };

  switch (screen.name) {
    case "home":
      return (
        <Home
          mission={DEMO_MISSION}
          device={device}
          onStart={play}
          onCreate={() => {
            void device.prepare();
            setScreen({ name: "create" });
          }}
        />
      );
    case "create":
      return <Create device={device} onPlay={play} onExit={() => setScreen({ name: "home" })} />;
    case "play":
      return (
        <Play
          key={screen.run}
          mission={screen.mission}
          onExit={() => setScreen({ name: "home" })}
          onDone={(result) => setScreen({ name: "complete", mission: screen.mission, result })}
        />
      );
    case "complete":
      return <Complete mission={screen.mission} result={screen.result} onAgain={() => play(screen.mission)} onHome={() => setScreen({ name: "home" })} />;
  }
}
