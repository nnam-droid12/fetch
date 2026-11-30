// A crisp phone-size capture of the live home screen (for the Devpost thumbnail and the video).
import { createRequire } from "node:module";
const { chromium } = createRequire(process.cwd() + "/web/package.json")("@playwright/test");
const [out, base = "https://fetch-hybrid-2026.web.app"] = process.argv.slice(2);
const b = await chromium.launch({ args: ["--mute-audio"] });
const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
const p = await c.newPage();
await p.addInitScript(() => localStorage.setItem("fetch.progress.v1", JSON.stringify({ settings: { onboarded: true, language: "de", level: "A1", voiceRate: 1, proofFrames: true }, vocab: {}, playDays: [], history: [] })));
await p.goto(base + "/");
await p.waitForTimeout(3500);
await p.screenshot({ path: `${out}/phone-home.png` });
await b.close();
console.log("ok");
