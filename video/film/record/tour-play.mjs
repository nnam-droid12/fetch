// Screenshots: phone home (after the card fix), the create flow's first screen, and the play screen.
import { createRequire } from "node:module";
const { chromium } = createRequire(process.cwd() + "/web/package.json")("@playwright/test");
const [out, base = "http://localhost:5199"] = process.argv.slice(2);
const b = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--mute-audio"] });
const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: ["camera", "microphone"] });
const p = await c.newPage();
await p.addInitScript(() => localStorage.setItem("fetch.progress.v1", JSON.stringify({ settings: { onboarded: true, language: "de", level: "A1", voiceRate: 1, proofFrames: true }, vocab: {}, playDays: [], history: [] })));
await p.route("https://firebasevertexai.googleapis.com/**", (r) => r.abort());
await p.goto(base + "/");
await p.waitForTimeout(1500);
await p.screenshot({ path: `${out}/phone-home2.png` });
await p.getByRole("button", { name: "Start German A1 practice" }).click();
await p.waitForTimeout(5000);
await p.screenshot({ path: `${out}/phone-play.png` });
await b.close();
console.log("done");
