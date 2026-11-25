import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";
import { startPerformanceTraces } from "./ai/perf";
import { precacheBuiltInVoices } from "./audio/precache";

const root = document.getElementById("root");
if (!root) throw new Error("#root missing");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

startPerformanceTraces();

// Installable PWA + offline play of prepared missions (production builds only).
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js").catch(() => {});
    // Built-in voices for offline play, once the page has settled.
    window.setTimeout(() => void precacheBuiltInVoices(), 4000);
  });
}
