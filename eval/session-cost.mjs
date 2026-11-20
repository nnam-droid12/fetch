// Cost and privacy per 15-minute session (brief §9.2): Fetch (frame checks on-device) vs a cloud-only
// design that streams a frame to the cloud at the same check rate.
//
// Every input is listed in the output with its source. Prices: Gemini Developer API pricing page
// (https://ai.google.dev/gemini-api/docs/pricing → aistudio.google.com/docs/pricing), retrieved 2026-11-20.
// Image tokens: https://ai.google.dev/gemini-api/docs/tokens ("Images ≤384 px in both dimensions count as
// 258 tokens. Larger images are tiled into 768x768 pixel tiles, each counting as 258 tokens.").
// Frame size: measured by encoding a real room photo exactly like the app (longest side 512 px, JPEG q=0.8).
//
// Usage: node eval/session-cost.mjs [photo.jpg]     (needs ffmpeg for the frame-size measurement)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

import pricing from "../shared/pricing.json" with { type: "json" };
const PRICE = { flashLiteInPerM: pricing.flashLiteInPerM, flashLiteOutPerM: pricing.flashLiteOutPerM, retrieved: pricing.retrieved, url: pricing.url };
const SESSION_MIN = 15;
const CHECK_INTERVAL_S = 1.5; // web/src/configDefaults.ts check_interval_ms_device
const IMAGE_TOKENS = pricing.imageTokens; // a 512×384 frame fits one 768×768 tile
const CHECK_PROMPT_TOKENS = pricing.checkPromptTokens; // checkPrompt() text, ~110 tokens (English ≈ 4 chars/token; prompt is ~430 chars)
const CHECK_OUTPUT_TOKENS = pricing.checkOutputTokens; // {"done":…,"confidence":…,"seen":…,"problem":…}

// Measure one app-style frame.
const photo = process.argv[2] ?? "eval/data/raw/room.jpg";
let frameBytes = null;
if (fs.existsSync(photo)) {
  const out = path.join(os.tmpdir(), `fetch-frame-${Date.now()}.jpg`);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", photo, "-vf", "scale='if(gt(iw,ih),512,-2)':'if(gt(iw,ih),-2,512)'", "-q:v", "4", out]);
  frameBytes = fs.statSync(out).size;
  fs.unlinkSync(out);
}

const checks = Math.round((SESSION_MIN * 60) / CHECK_INTERVAL_S);
const perCheckUsd = ((IMAGE_TOKENS + CHECK_PROMPT_TOKENS) * PRICE.flashLiteInPerM + CHECK_OUTPUT_TOKENS * PRICE.flashLiteOutPerM) / 1e6;

// Fetch's cloud calls in a session, from the stage table: one room inventory (up to 5 photos), the mission
// template (mean 1.5 attempts; ~1,100 tokens per call measured in eval/results/gen-run-*), and one final-step
// tie-break frame. TTS is excluded on both sides (identical, and its price wasn't verifiable verbatim).
const inventoryUsd = (5 * IMAGE_TOKENS + 400) * PRICE.flashLiteInPerM / 1e6 + 300 * PRICE.flashLiteOutPerM / 1e6;
const missionUsd = 1.5 * (700 * PRICE.flashLiteInPerM + 900 * PRICE.flashLiteOutPerM) / 1e6;
const fetchUsd = inventoryUsd + missionUsd + perCheckUsd;

const fmt = (usd) => `$${usd.toFixed(4)}`;
const kb = (b) => (b === null ? "TBD (no photo)" : b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${(b / 1024).toFixed(1)} KB`);
const result = {
  at: new Date().toISOString(),
  assumptions: { SESSION_MIN, CHECK_INTERVAL_S, IMAGE_TOKENS, CHECK_PROMPT_TOKENS, CHECK_OUTPUT_TOKENS, price: PRICE, frameBytesMeasured: frameBytes, photo: path.basename(photo) },
  cloudOnly: { frameChecksInCloud: checks, usd: perCheckUsd * checks, cameraBytesOffDevice: frameBytes === null ? null : frameBytes * checks },
  fetchOnDevice: { frameChecksInCloud: 1, cloudCalls: 4, usd: fetchUsd, cameraBytesOffDevice: frameBytes === null ? null : frameBytes * 1 },
};
fs.mkdirSync("eval/results", { recursive: true });
const out = `eval/results/session-cost-${result.at.slice(0, 10)}.json`;
fs.writeFileSync(out, JSON.stringify(result, null, 2));

console.log(`| Per ${SESSION_MIN}-minute session | Cloud-only (stream frames) | Fetch (on-device checks) |
|---|---|---|
| Frame checks sent to the cloud | ${checks} | 1 (final-step tie-break) |
| Camera data leaving the device | ${kb(result.cloudOnly.cameraBytesOffDevice)} | ${kb(result.fetchOnDevice.cameraBytesOffDevice)} (+ room photos once, if you create a mission) |
| Estimated cloud cost (paid tier) | ${fmt(result.cloudOnly.usd)} | ${fmt(fetchUsd)} |
`);
console.log(`Frame measured: ${kb(frameBytes)} · prices ${PRICE.url} (retrieved ${PRICE.retrieved}) · -> ${out}`);
