/**
 * Collects the anonymous on-device benchmark results people shared from https://fetch-hybrid-2026.web.app/#/bench
 * (Firestore benchmarks/, numbers only) into one report. Admin read through the Firestore REST API with
 * your gcloud credentials (the app itself can't read these documents).
 *
 * Run (repo root): node eval/bench-report.mjs   → eval/results/bench-<date>.json + a summary on stdout.
 */
import fs from "node:fs";
import { execSync } from "node:child_process";

const PROJECT = "fetch-hybrid-2026";
const token = execSync("gcloud auth print-access-token", { encoding: "utf8" }).trim();
const headers = { authorization: `Bearer ${token}`, "x-goog-user-project": PROJECT };
const base = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/benchmarks`;

const val = (v) => (v.integerValue !== undefined ? Number(v.integerValue) : v.stringValue ?? v.timestampValue ?? (v.mapValue ? obj(v.mapValue.fields ?? {}) : null));
const obj = (fields) => Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, val(v)]));

const runs = [];
let pageToken = "";
do {
  const r = await fetch(`${base}?pageSize=300${pageToken ? `&pageToken=${pageToken}` : ""}`, { headers });
  const j = await r.json();
  if (j.error) throw new Error(`${j.error.status}: ${j.error.message}`);
  for (const d of j.documents ?? []) runs.push(obj(d.fields));
  pageToken = j.nextPageToken ?? "";
} while (pageToken);

const median = (xs) => {
  const s = xs.filter((x) => x > 0).sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};
function engine(name) {
  const rs = runs.map((r) => r[name]).filter((e) => e && e.n > 0);
  const sum = (k) => rs.reduce((t, e) => t + e[k], 0);
  const n = sum("n");
  return {
    runs: rs.length,
    checks: n,
    accuracyPct: n ? Math.round((1000 * sum("correct")) / n) / 10 : null,
    falseDonePct: n ? Math.round((1000 * sum("falseDone")) / n) / 10 : null,
    failedPct: n ? Math.round((1000 * sum("failed")) / n) / 10 : null,
    medianOfRunMediansMs: median(rs.map((e) => e.medianMs)),
  };
}

const report = {
  at: new Date().toISOString(),
  source: "Firestore benchmarks/ (shared from the in-app benchmark page; numbers only)",
  runs: runs.length,
  chromeVersions: [...new Set(runs.map((r) => r.chrome))].sort(),
  device: engine("device"),
  cloud: engine("cloud"),
};
fs.mkdirSync("eval/results", { recursive: true });
const out = `eval/results/bench-${report.at.slice(0, 10)}.json`;
fs.writeFileSync(out, JSON.stringify({ ...report, raw: runs.map(({ uid: _uid, ...r }) => r) }, null, 2));
console.log(JSON.stringify(report, null, 2), "\n->", out);
