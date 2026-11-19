import { useEffect, useState } from "react";
import { ensureSignedIn } from "./firebase";
import { DEMO_MISSION } from "./mission/types";
import { unlockAudio } from "./audio/voice";
import { Home } from "./ui/Home";
import { Play, type MissionResult } from "./ui/Play";
import { Complete } from "./ui/Complete";
import { Lab } from "./ui/Lab";
import { useDevice } from "./ui/useDevice";

type Screen = { name: "home" } | { name: "play"; run: number } | { name: "complete"; result: MissionResult };

export function App() {
  const [route, setRoute] = useState(location.hash);
  const [screen, setScreen] = useState<Screen>({ name: "home" });
  const device = useDevice();

  useEffect(() => {
    const onHash = () => setRoute(location.hash);
    window.addEventListener("hashchange", onHash);
    void ensureSignedIn();
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  if (route === "#/lab") return <Lab />;

  switch (screen.name) {
    case "home":
      return (
        <Home
          mission={DEMO_MISSION}
          device={device}
          onStart={() => {
            unlockAudio();
            // Start the on-device download during the click (needs user activation); play continues in cloud meanwhile.
            void device.prepare();
            setScreen({ name: "play", run: Date.now() });
          }}
        />
      );
    case "play":
      return (
        <Play
          key={screen.run}
          mission={DEMO_MISSION}
          onExit={() => setScreen({ name: "home" })}
          onDone={(result) => setScreen({ name: "complete", result })}
        />
      );
    case "complete":
      return (
        <Complete
          mission={DEMO_MISSION}
          result={screen.result}
          onAgain={() => {
            unlockAudio();
            setScreen({ name: "play", run: Date.now() });
          }}
        />
      );
  }
}
