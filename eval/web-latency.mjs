// Measures the M0 web frame check end to end in real Chrome.
// The app's camera is replaced by a still image (same-origin canvas stream); everything else is the
// real app: real button clicks, real Firebase AI Logic calls, the on-screen badge and latency.
//
// Usage (dev server running: npm run dev):
//   node eval/web-latency.mjs <image.jpg> [runsPerMode=5] [modes=prefer_on_device,only_in_cloud]
// Writes a JSON report to eval/results/ and prints a summary.
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const [imagePath, runsArg = "5", modesArg = "prefer_on_device,only_in_cloud"] = process.argv.slice(2);
if (!imagePath) {
  console.error("usage: node eval/web-latency.mjs <image.jpg> [runsPerMode] [modes]");
  process.exit(1);
}
const RUNS = Number(runsArg);
const MODES = modesArg.split(",");
const URL = process.env.FETCH_URL ?? "http://localhost:5173/#/lab";
const image = fs.readFileSync(imagePath);

const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "fetch-eval-")), {
  channel: "chrome",
  headless: false,
  permissions: ["camera"],
});
const page = ctx.pages()[0] ?? (await ctx.newPage());

await page.route("**/__eval/frame.jpg", (r) => r.fulfill({ body: image, contentType: "image/jpeg" }));
await page.addInitScript(() => {
  navigator.mediaDevices.getUserMedia = async () => {
    const img = new Image();
    img.src = "/__eval/frame.jpg";
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const g = c.getContext("2d");
    const draw = () => {
      g.drawImage(img, 0, 0);
      requestAnimationFrame(draw);
    };
    draw();
    return c.captureStream(15);
  };
});

await page.goto(URL);
await page.getByRole("button", { name: "Start camera" }).click();
await page.waitForFunction(() => document.querySelector("video")?.videoWidth > 0);
const availability = await page.evaluate(() =>
  typeof LanguageModel === "undefined" ? "no-api" : LanguageModel.availability(),
);

const runs = [];
for (const mode of MODES) {
  await page.selectOption("#mode", mode);
  for (let i = 0; i < RUNS; i++) {
    const before = await page.locator(".log tbody tr").count();
    await page.getByRole("button", { name: "Is there a cup?" }).click();
    await page.waitForFunction((n) => document.querySelectorAll(".log tbody tr").length > n, before, {
      timeout: 60_000,
    });
    const r = await page.evaluate(() => ({
      badge: document.querySelector(".result .badge")?.textContent ?? null,
      latencyMs: parseInt(document.querySelector(".result .latency")?.textContent ?? "", 10),
      verdict: document.querySelector(".result .verdict")?.textContent ?? null,
      meta: document.querySelector(".result .meta")?.textContent ?? null,
      error: document.querySelector(".result .err")?.textContent ?? null,
    }));
    runs.push({ mode, i, ...r });
    console.log(mode, i, r.badge, r.latencyMs + " ms", r.verdict ?? r.error);
  }
}
await ctx.close();

const summary = {};
for (const mode of MODES) {
  const ok = runs.filter((r) => r.mode === mode && !r.error && r.verdict);
  const lat = ok.map((r) => r.latencyMs).sort((a, b) => a - b);
  summary[mode] = {
    n: runs.filter((r) => r.mode === mode).length,
    ok: ok.length,
    ranOn: [...new Set(ok.map((r) => r.badge))],
    medianMs: lat.length ? lat[Math.floor(lat.length / 2)] : null,
    minMs: lat[0] ?? null,
    maxMs: lat.at(-1) ?? null,
    saidCup: ok.filter((r) => r.verdict?.startsWith("Yes")).length,
  };
}
const report = {
  at: new Date().toISOString(),
  image: path.basename(imagePath),
  host: { cpu: os.cpus()[0]?.model, cores: os.cpus().length, ramGB: Math.round(os.totalmem() / 2 ** 30) },
  deviceModelAvailability: availability,
  summary,
  runs,
};
fs.mkdirSync("eval/results", { recursive: true });
const out = `eval/results/web-latency-${report.at.replace(/[:.]/g, "-")}.json`;
fs.writeFileSync(out, JSON.stringify(report, null, 2));
console.log(JSON.stringify(summary, null, 2), "\n->", out);
