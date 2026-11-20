/**
 * Frame-check accuracy (brief §9.1) on a recorded, human-labelled session.
 *
 * Inputs (REPLAY_DIR, default web/public/replay/demo): bundle.json (recorded live decisions),
 * labels.json (from eval/label.html), session.webm (only for EVAL_RECHECK).
 *  1. Live decisions — what the game actually decided while recording (no new calls).
 *  2. EVAL_RECHECK=1 — re-judge frames sampled every 2 s with the cloud checker (real calls, same prompt
 *     as the app). On-device re-check needs Gemini Nano hardware; reported as "not measured" otherwise.
 * For each: accuracy, false-"done" rate, miss rate, latency, and early step passes with a single-check
 * rule vs Fetch's 2-of-3 vote.
 *
 * Run (repo root): npm run eval:accuracy      Output: eval/results/frame-accuracy-<timestamp>.json
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { test } from "vitest";
import { falseAdvances, scoreDecisions, type Decision } from "../web/src/replay/metrics";
import { validateBundle } from "../web/src/replay/replay";
import { checkPrompt, parseStepCheck, STEP_CHECK_JSON_SCHEMA } from "../web/src/ai/frameCheck";
import demo from "../shared/missions/demo-heist-es.json";

const DIR = process.env.REPLAY_DIR ?? "../web/public/replay/demo";
const THRESHOLD = 0.6; // configDefaults check_confidence_threshold
const PROJECT = "fetch-hybrid-2026";
const KEY = "AIzaSyDjeTdoKOVWTT1rvg5C2zGNvjn-vCBR6tg";
const APP = "1:634868590389:web:e7cc56e750439a1aaa4e7c";
const MODEL = "gemini-3.5-flash-lite";

async function cloudCheck(question: string, jpeg: Buffer): Promise<{ done: boolean | null; confidence: number; ms: number }> {
  const dt = /VITE_APPCHECK_DEBUG_TOKEN=(.+)/.exec(fs.readFileSync("../web/.env.local", "utf8"))?.[1]?.trim();
  const ac = (await (await fetch(`https://firebaseappcheck.googleapis.com/v1/projects/${PROJECT}/apps/${APP}:exchangeDebugToken?key=${KEY}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ debugToken: dt, limitedUse: true }) })).json()) as { token: string };
  const t0 = Date.now();
  const r = await fetch(`https://firebasevertexai.googleapis.com/v1beta/projects/${PROJECT}/models/${MODEL}:generateContent?key=${KEY}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-firebase-appcheck": ac.token },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: checkPrompt(question) }, { inlineData: { mimeType: "image/jpeg", data: jpeg.toString("base64") } }] }],
      generationConfig: { responseMimeType: "application/json", responseJsonSchema: STEP_CHECK_JSON_SCHEMA },
    }),
  }).catch(() => null);
  const ms = Date.now() - t0;
  const j = (await r?.json().catch(() => null)) as { candidates?: { content: { parts: { text?: string }[] } }[] } | null;
  const parsed = parseStepCheck(j?.candidates?.[0]?.content.parts.map((p) => p.text ?? "").join("") ?? "");
  return parsed.ok ? { done: parsed.value.done, confidence: parsed.value.confidence, ms } : { done: null, confidence: 0, ms };
}

const summarize = (ds: Decision[], doneAt: number[], latencies: number[]) => {
  const s = scoreDecisions(ds, doneAt, THRESHOLD);
  const sorted = [...latencies].sort((a, b) => a - b);
  return {
    ...s,
    medianLatencyMs: sorted[Math.floor(sorted.length / 2)] ?? null,
    earlyPasses: { singleCheck: falseAdvances(ds, doneAt, THRESHOLD, "single"), twoOfThree: falseAdvances(ds, doneAt, THRESHOLD, "2of3") },
  };
};

test("frame-check accuracy", async () => {
  if (!fs.existsSync(path.join(DIR, "labels.json"))) {
    console.log(`No labels yet: record a session, label it with eval/label.html, put bundle.json + labels.json + session.webm in ${DIR}.`);
    return;
  }
  const bundle = validateBundle(JSON.parse(fs.readFileSync(path.join(DIR, "bundle.json"), "utf8")));
  const labels = JSON.parse(fs.readFileSync(path.join(DIR, "labels.json"), "utf8")) as { doneAtMs: number[] };
  const live = bundle.events.filter((e) => e.stage === "frame_check");
  const liveDecisions: Decision[] = live.map((e) => ({ step: e.step, frameMs: e.t - e.latencyMs, done: e.check?.done ?? null, confidence: e.check?.confidence ?? 0 }));
  const result: Record<string, unknown> = {
    at: new Date().toISOString(),
    session: { missionId: bundle.missionId, recordedAt: bundle.recordedAt, device: bundle.device },
    live: { ranOn: [...new Set(live.map((e) => e.ranOn))], ...summarize(liveDecisions, labels.doneAtMs, live.map((e) => e.latencyMs)) },
    onDeviceRecheck: "not measured: needs a Gemini Nano device (see eval/results/testlab-2026-11-20)",
  };

  if (process.env.EVAL_RECHECK === "1") {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fetch-frames-"));
    const decisions: Decision[] = [];
    const lat: number[] = [];
    for (let step = 0; step < labels.doneAtMs.length; step++) {
      const times = liveDecisions.filter((d) => d.step === step).map((d) => d.frameMs);
      if (!times.length) continue;
      const question = bundle.missionId === demo.id ? demo.steps[step]?.visual_check ?? "" : "";
      for (let t = Math.min(...times); t <= Math.max(...times); t += 2000) {
        const file = path.join(tmp, `f-${step}-${t}.jpg`);
        execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", (t / 1000).toFixed(2), "-i", path.join(DIR, bundle.video), "-frames:v", "1", "-vf", "scale=512:-2", "-q:v", "4", file]);
        const r = await cloudCheck(question, fs.readFileSync(file));
        decisions.push({ step, frameMs: t, done: r.done, confidence: r.confidence });
        lat.push(r.ms);
      }
    }
    result.cloudRecheck = { model: MODEL, sampledEveryMs: 2000, ...summarize(decisions, labels.doneAtMs, lat) };
  }
  const out = `../eval/results/frame-accuracy-${String(result.at).replace(/[:.]/g, "-")}.json`;
  fs.writeFileSync(out, JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2), "\n->", out);
}, 3_600_000);
