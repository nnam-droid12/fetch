#!/usr/bin/env node
/**
 * Every Fetch test suite, one command:   npm run test:all
 *   --quick          unit/fuzz/golden + typecheck + lint only (no emulators, browsers or Gradle)
 *   --skip=a,b       skip suites by id (unit, static, rules, e2e, coop, android)
 * Runs from the repo root. No suite calls a real model or needs an account: models are stubbed, Firebase
 * runs in the local Emulator Suite, and the golden tests replay recorded model output.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const quick = args.includes("--quick");
const skip = new Set((args.find((a) => a.startsWith("--skip="))?.slice(7) ?? "").split(",").filter(Boolean));
const FIREBASE = "npx -y firebase-tools@15.37.0";
const gradlew = process.platform === "win32" ? "gradlew.bat" : "./gradlew";

const suites = [
  { id: "unit", name: "Unit + property (fuzz) + golden tests, with coverage thresholds", cmd: "npm run test:coverage -w web" },
  { id: "static", name: "Typecheck + lint", cmd: "npm run typecheck -w web && npm run lint -w web" },
  { id: "rules", name: "Firestore security rules (emulator)", cmd: `${FIREBASE} emulators:exec --only firestore --project demo-fetch "npm run test:rules:run -w web"`, slow: true },
  { id: "e2e", name: "End to end in Chromium (stubbed models)", cmd: "npx playwright test --grep-invert co-op", cwd: "web", slow: true },
  { id: "coop", name: "Co-op end to end, two players (Auth + Firestore emulators)", cmd: `${FIREBASE} emulators:exec --only auth,firestore --project fetch-hybrid-2026 "npm run e2e:coop:run -w web"`, slow: true },
  {
    id: "android",
    name: "Android unit tests (Kotlin: vote, frame-check parser, help ladder, SRS, speaking check)",
    cmd: `${gradlew} testDebugUnitTest --console=plain -q`,
    cwd: "android",
    slow: true,
    needs: () => existsSync(path.join(root, "android", "local.properties")) || Boolean(process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT),
  },
];

const results = [];
for (const s of suites) {
  if (skip.has(s.id) || (quick && s.slow)) {
    results.push({ ...s, status: "skipped" });
    continue;
  }
  if (s.needs && !s.needs()) {
    results.push({ ...s, status: "skipped (no Android SDK)" });
    continue;
  }
  console.log(`\n━━ ${s.name}\n   $ ${s.cmd}`);
  const t0 = Date.now();
  const r = spawnSync(s.cmd, { cwd: path.join(root, s.cwd ?? "."), shell: true, stdio: "inherit" });
  results.push({ ...s, status: r.status === 0 ? "passed" : "FAILED", seconds: Math.round((Date.now() - t0) / 1000) });
}

console.log("\n━━ Summary");
for (const r of results) console.log(`  ${r.status.padEnd(24)} ${String(r.seconds ?? "").padStart(4)}${r.seconds !== undefined ? "s" : " "}  ${r.name}`);
const failed = results.filter((r) => r.status === "FAILED");
console.log(failed.length ? `\n${failed.length} suite(s) failed.` : "\nAll suites that ran passed.");
process.exit(failed.length ? 1 : 0);
