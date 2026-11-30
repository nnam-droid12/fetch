// Smoke test of the live speaking rehearsal against the real Gemini Live API (dev server + App Check
// debug token), with a recorded German answer as the microphone. Usage: node video/film/record/live-smoke.mjs <answer.wav> <out-dir>
import { createRequire } from "node:module";
const { chromium } = createRequire(process.cwd() + "/web/package.json")("@playwright/test");
const [wav, out] = process.argv.slice(2);
const b = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-audio-capture=${wav}`, "--autoplay-policy=no-user-gesture-required"] });
const c = await b.newContext({ viewport: { width: 430, height: 900 }, deviceScaleFactor: 2, permissions: ["microphone", "camera"] });
const p = await c.newPage();
p.on("console", (m) => { if (/error|warn|live|tool/i.test(m.type() + m.text())) console.log("CONSOLE", m.type(), m.text().slice(0, 240)); });
p.on("websocket", (ws) => { console.log("WS open", ws.url().split("?")[0]); let n = 0; ws.on("framereceived", () => n++); ws.on("close", () => console.log("WS closed after", n, "frames")); });
await p.addInitScript(() => localStorage.setItem("fetch.progress.v1", JSON.stringify({ settings: { onboarded: true, language: "de", level: "A1", voiceRate: 1, proofFrames: true }, vocab: {}, playDays: [], history: [] })));
await p.goto("http://localhost:5199/");
await p.getByRole("button", { name: "Start speaking practice" }).click();
await p.getByRole("button", { name: "Start talking" }).click();
for (let i = 1; i <= 9; i++) {
  await p.waitForTimeout(10_000);
  const ticks = await p.locator(".live-topics li.done").count();
  console.log(`${i * 10}s: ${ticks} topics ticked; status: ${(await p.locator(".live-actions").innerText()).replace(/\s+/g, " ").slice(0, 120)}`);
  if (i === 6) await p.screenshot({ path: `${out}/live-60s.png` });
}
await p.screenshot({ path: `${out}/live-end.png` });
await b.close();
