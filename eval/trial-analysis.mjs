// Small learner trial (docs/TRIAL.md): next-day recall, Fetch vs flashcards, per participant.
// Input: eval/data/trial.csv (participant,fetch_set,recall_A,recall_B) — one row per participant, scores out of 6.
// Reports raw scores and the mean difference. With n≈5 there are no significance tests and no claims.
//
// Usage: node eval/trial-analysis.mjs
import fs from "node:fs";

const file = "eval/data/trial.csv";
if (!fs.existsSync(file)) {
  console.log(`No trial data yet (${file}). Template:\nparticipant,fetch_set,recall_A,recall_B\nP1,A,0,0`);
  process.exit(0);
}
const rows = fs
  .readFileSync(file, "utf8")
  .trim()
  .split(/\r?\n/)
  .slice(1)
  .map((l) => l.split(","))
  .map(([participant, fetchSet, a, b]) => {
    const A = Number(a);
    const B = Number(b);
    const fetch = fetchSet === "A" ? A : B;
    const flash = fetchSet === "A" ? B : A;
    return { participant, fetchSet, fetch, flash, diff: fetch - flash };
  });

console.log("| Participant | Fetch set | Fetch (of 6) | Flashcards (of 6) | Difference |\n|---|---|---|---|---|");
for (const r of rows) console.log(`| ${r.participant} | ${r.fetchSet} | ${r.fetch} | ${r.flash} | ${r.diff > 0 ? "+" : ""}${r.diff} |`);
const mean = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);
console.log(`\nn = ${rows.length}. Mean recall: Fetch ${mean(rows.map((r) => r.fetch)).toFixed(1)}, flashcards ${mean(rows.map((r) => r.flash)).toFixed(1)} (difference ${mean(rows.map((r) => r.diff)).toFixed(1)} words).`);
console.log("Pilot with very small n: this describes what happened, it does not show an effect.");
fs.mkdirSync("eval/results", { recursive: true });
fs.writeFileSync("eval/results/trial.json", JSON.stringify({ at: new Date().toISOString(), rows }, null, 2));
