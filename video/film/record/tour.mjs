// Screenshot tour of the web app's main screens (phone + laptop) against a local dev server.
// Usage: node video/film/record/tour.mjs <out-dir> [base=http://localhost:5199]
import { createRequire } from "node:module";
const { chromium } = createRequire(process.cwd() + "/web/package.json")("@playwright/test");
const [out, base = "http://localhost:5199"] = process.argv.slice(2);
const progress = (onboarded) => JSON.stringify({ settings: { onboarded, language: "de", level: "A1", voiceRate: 1, proofFrames: true }, vocab: { "de:schlüssel": { lemma: "schlüssel", language: "de", box: 2, status: "proven", seen: 2, due: 0 } }, playDays: [], history: [] });
const b = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--mute-audio"] });
for (const [dev, opt] of [["phone", { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }], ["laptop", { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }]]) {
  for (const [name, onboarded, go] of [
    ["onboarding", false, null],
    ["home", true, null],
    ["interview", true, async (p) => p.getByRole("button", { name: "Start speaking practice" }).click()],
    ["create", true, async (p) => p.getByRole("button", { name: "Create a mission" }).click()],
    ["progress", true, async (p) => p.getByRole("button", { name: /Progress|words/i }).first().click()],
    ["settings", true, async (p) => p.getByRole("button", { name: /Settings/i }).first().click()],
  ]) {
    const c = await b.newContext({ ...opt, permissions: ["camera", "microphone"] });
    const p = await c.newPage();
    await p.addInitScript((v) => localStorage.setItem("fetch.progress.v1", v), progress(onboarded));
    await p.goto(base + "/");
    await p.waitForTimeout(1500);
    try {
      if (go) await go(p);
      await p.waitForTimeout(1200);
    } catch (e) {
      console.log(dev, name, "nav failed:", e.message.split("\n")[0]);
    }
    await p.screenshot({ path: `${out}/${dev}-${name}.png`, fullPage: dev === "phone" });
    await c.close();
  }
}
await b.close();
console.log("done");
