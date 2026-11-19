// Real-cloud mission generation run: drives the real app in Chrome with real room photos (no stubs)
// and records the inventory, every generation attempt (validator errors, latency), voice results and
// the final mission. Uses real free-tier quota: ~1 inventory call, 1–3 template calls, ≤4 TTS calls.
//
// Usage (dev server running: npm run dev):
//   node eval/gen-run.mjs <photo.jpg>[,<photo2.jpg>...] [theme=heist] [lang=es] [level=A1]
// Writes eval/results/gen-run-<timestamp>.json.
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const [photosArg, theme = "heist", lang = "es", level = "A1"] = process.argv.slice(2);
if (!photosArg) {
  console.error("usage: node eval/gen-run.mjs <photo.jpg>[,<photo2.jpg>] [theme] [lang] [level]");
  process.exit(1);
}
const photos = photosArg.split(",");
const URL = process.env.FETCH_URL ?? "http://localhost:5173";
const THEME_TITLE = { heist: "The Heist", kitchen: "Kitchen Rush", market: "Market Day" }[theme];

const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "fetch-gen-")), {
  channel: "chrome",
  headless: false,
  permissions: ["camera"],
});
const page = ctx.pages()[0] ?? (await ctx.newPage());
const t = { start: Date.now() };

await page.addInitScript(() => {
  if (!localStorage.getItem("fetch.progress.v1"))
    localStorage.setItem("fetch.progress.v1", JSON.stringify({ settings: { onboarded: true, language: "es", level: "A1", voiceRate: 1, proofFrames: true }, vocab: {}, playDays: [], history: [] }));
});
await page.goto(URL);
await page.getByRole("button", { name: "Create a mission" }).click();
await page.locator('input[type="file"]').setInputFiles(photos);
await page.waitForFunction((n) => document.querySelectorAll(".thumbs li").length >= n, photos.length);
await page.getByRole("button", { name: "Find objects" }).click();
t.scanStart = Date.now();
await Promise.race([
  page.getByRole("heading", { name: "Here's what I found." }).waitFor({ timeout: 180_000 }),
  page.getByRole("heading", { name: "That didn't work." }).waitFor({ timeout: 180_000 }),
]);
t.scanEnd = Date.now();
if (await page.getByRole("heading", { name: "That didn't work." }).isVisible()) {
  console.error("Inventory failed:", await page.locator(".create-body .lede").innerText());
  await ctx.close();
  process.exit(1);
}
const shown = await page.locator(".inventory li").allInnerTexts();
await page.getByRole("button", { name: /^Use \d+ objects$/ }).click();
await page.getByRole("button", { name: new RegExp(THEME_TITLE) }).click();
await page.locator(".pickers select").nth(0).selectOption(lang);
await page.locator(".pickers select").nth(1).selectOption(level);
await page.getByRole("button", { name: "Create my mission" }).click();
t.genStart = Date.now();
await page.getByRole("button", { name: "Start mission" }).waitFor({ timeout: 900_000 });
t.genEnd = Date.now();
const gen = await page.evaluate(() => globalThis.__fetchLastGeneration);
await ctx.close();

const result = {
  at: new Date().toISOString(),
  photos: photos.map((p) => path.basename(p)),
  settings: { theme, lang, level },
  seconds: { inventory: (t.scanEnd - t.scanStart) / 1000, generationAndVoice: (t.genEnd - t.genStart) / 1000 },
  inventoryShown: shown.map((s) => s.replace(/\n/g, " / ")),
  attempts: gen.report.attempts,
  usedFallback: gen.report.usedFallback,
  reason: gen.report.reason ?? null,
  voice: gen.voiceReport,
  mission: gen.mission,
};
fs.mkdirSync("eval/results", { recursive: true });
const out = `eval/results/gen-run-${result.at.replace(/[:.]/g, "-")}.json`;
fs.writeFileSync(out, JSON.stringify(result, null, 2));
console.log(JSON.stringify({ seconds: result.seconds, inventory: result.inventoryShown.length, attempts: result.attempts.map((a) => ({ ms: a.ms, errors: a.errors })), usedFallback: result.usedFallback, voice: result.voice }, null, 2));
console.log("->", out);
