/**
 * Mission validator stats (brief §9.5): how often does the model's first draft pass "code verifies",
 * how often after retries, and what gets rejected? Real calls to the deployed server prompt template
 * with exactly the app's inputs (templateVars), then the app's repair + validator, up to 2 retries with
 * the validator's errors as feedback — the same loop as web/src/gen/mission.ts.
 *
 * Run (repo root): npm run eval:validator     (uses web/.env.local's App Check debug token)
 * Output: eval/results/validator-stats-<timestamp>.json and a summary on stdout.
 * With EVAL_GOLDEN=1, every raw model reply is also saved with its exact inputs to
 * tests/golden/fixtures/ — real model output that the golden tests replay through the validator offline.
 */
import fs from "node:fs";
import { test } from "vitest";
import themes from "../shared/themes.json";
import { templateVars } from "../web/src/gen/templateVars";
import { repairDraft, validateMission, type InventoryItem, type MissionDraft } from "../web/src/mission/validate";
import { lexicon, type Language, type Level } from "../web/src/mission/level";

const PROJECT = "fetch-hybrid-2026";
const KEY = "AIzaSyDjeTdoKOVWTT1rvg5C2zGNvjn-vCBR6tg"; // public web config key
const APP = "1:634868590389:web:e7cc56e750439a1aaa4e7c";
const TEMPLATE = process.env.TEMPLATE_ID ?? "fetch-mission-v1-2-0";

type Names = Record<Language, string>;
const obj = (id: string, en: string, names: Names, movable = true) => ({ id, en, names, movable });
const ROOMS = {
  living: [
    obj("pillow", "pillow", { es: "cojín", fr: "coussin", de: "Kissen" }),
    obj("book", "book", { es: "libro", fr: "livre", de: "Buch" }),
    obj("cup", "cup", { es: "taza", fr: "tasse", de: "Tasse" }),
    obj("remote", "remote control", { es: "mando", fr: "télécommande", de: "Fernbedienung" }),
    obj("bowl", "bowl", { es: "cuenco", fr: "bol", de: "Schüssel" }),
    obj("table", "table", { es: "mesa", fr: "table", de: "Tisch" }, false),
    obj("armchair", "armchair", { es: "sillón", fr: "fauteuil", de: "Sessel" }, false),
    obj("rug", "rug", { es: "alfombra", fr: "tapis", de: "Teppich" }, false),
  ],
  kitchen: [
    obj("cup", "cup", { es: "taza", fr: "tasse", de: "Tasse" }),
    obj("plate", "plate", { es: "plato", fr: "assiette", de: "Teller" }),
    obj("spoon", "spoon", { es: "cuchara", fr: "cuillère", de: "Löffel" }),
    obj("bottle", "plastic bottle", { es: "botella", fr: "bouteille", de: "Flasche" }),
    obj("apple", "apple", { es: "manzana", fr: "pomme", de: "Apfel" }),
    obj("towel", "towel", { es: "toalla", fr: "serviette", de: "Handtuch" }),
    obj("table", "table", { es: "mesa", fr: "table", de: "Tisch" }, false),
    obj("chair", "chair", { es: "silla", fr: "chaise", de: "Stuhl" }, false),
  ],
  bedroom: [
    obj("shoe", "shoe", { es: "zapato", fr: "chaussure", de: "Schuh" }),
    obj("keys", "keys", { es: "llaves", fr: "clés", de: "Schlüssel" }),
    obj("book", "book", { es: "libro", fr: "livre", de: "Buch" }),
    obj("pillow", "pillow", { es: "almohada", fr: "oreiller", de: "Kissen" }),
    obj("bag", "bag", { es: "bolsa", fr: "sac", de: "Tasche" }),
    obj("hat", "hat", { es: "sombrero", fr: "chapeau", de: "Hut" }),
    obj("bed", "bed", { es: "cama", fr: "lit", de: "Bett" }, false),
    obj("drawer", "drawer", { es: "cajón", fr: "tiroir", de: "Schublade" }, false),
  ],
};
const LEVELS: Level[] = ["A1", "A2", "B1"];

async function appCheck(): Promise<string> {
  const dt = /VITE_APPCHECK_DEBUG_TOKEN=(.+)/.exec(fs.readFileSync("../web/.env.local", "utf8"))?.[1]?.trim();
  const r = await fetch(`https://firebaseappcheck.googleapis.com/v1/projects/${PROJECT}/apps/${APP}:exchangeDebugToken?key=${KEY}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ debugToken: dt, limitedUse: true }),
  });
  return ((await r.json()) as { token: string }).token;
}

/** Like the app: a temporary overload ("high demand", 5xx) gets up to two more tries after a wait. */
async function callWithRetry(vars: object): Promise<{ text?: string; error?: string; ms: number; transientRetries: number }> {
  for (let i = 0; ; i++) {
    const r = await callTemplate(vars);
    if (r.text || i >= 2 || !/high demand|INTERNAL|UNAVAILABLE|5\d\d|deadline/i.test(r.error ?? "")) return { ...r, transientRetries: i };
    await new Promise((res) => setTimeout(res, 5000 * (i + 1)));
  }
}

async function callTemplate(vars: object): Promise<{ text?: string; error?: string; ms: number }> {
  const t0 = Date.now();
  try {
    return await callTemplateOnce(vars, t0);
  } catch (e) {
    // Network drop (ECONNRESET, fetch failed): reported as a transient error, retried by callWithRetry.
    return { error: `UNAVAILABLE: network error (${String(e).slice(0, 80)})`, ms: Date.now() - t0 };
  }
}

async function callTemplateOnce(vars: object, t0: number): Promise<{ text?: string; error?: string; ms: number }> {
  const r = await fetch(`https://firebasevertexai.googleapis.com/v1beta/projects/${PROJECT}/templates/${TEMPLATE}:templateGenerateContent?key=${KEY}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-firebase-appcheck": await appCheck() },
    body: JSON.stringify({ inputs: vars }),
  });
  const j = (await r.json()) as { candidates?: { content: { parts: { text?: string }[] } }[]; error?: { status: string; message: string } };
  const text = j.candidates?.[0]?.content.parts.map((p) => p.text ?? "").join("");
  return { text, error: j.error ? `${j.error.status}: ${j.error.message.slice(0, 120)}` : undefined, ms: Date.now() - t0 };
}

test("mission validator stats", async () => {
  const configs = Object.entries(ROOMS).flatMap(([room, items], ri) =>
    themes.flatMap((theme, ti) => (["es", "fr", "de"] as Language[]).map((language, li) => ({ room, items, theme, language, level: LEVELS[(ri + ti + li) % 3] as Level }))),
  );
  // EVAL_THEME=clinic runs one theme only; EVAL_SEATED=1 runs in seated mode (prompt rule + validator rule).
  const seated = process.env.EVAL_SEATED === "1";
  const pool = process.env.EVAL_THEME ? configs.filter((c) => c.theme.id === process.env.EVAL_THEME) : configs;
  const limit = Number(process.env.EVAL_N ?? pool.length);
  const runs: unknown[] = [];
  const golden: unknown[] = [];
  const partial = `../eval/results/validator-stats-partial.json`;

  for (const c of pool.slice(0, limit)) {
    const inventory: InventoryItem[] = c.items.map((o) => ({ id: o.id, name_en: o.en, name_target: o.names[c.language], movable: o.movable }));
    const base = templateVars({ inventory, theme: c.theme, language: c.language, level: c.level, seated });
    const attempts: { ms: number; errors: string[]; transientRetries: number }[] = [];
    let feedback: string[] = [];
    let passed = false;
    for (let a = 1; a <= 3 && !passed; a++) {
      const res = await callWithRetry(feedback.length ? { ...base, feedback } : base);
      if (!res.text) {
        attempts.push({ ms: res.ms, errors: [`call failed: ${res.error}`], transientRetries: res.transientRetries });
        break;
      }
      let errors: string[];
      const keep = (verdict: string[]) =>
        golden.push({ room: c.room, theme: c.theme.id, language: c.language, level: c.level, seated, attempt: a, inventory, feedback, raw: res.text, errors: verdict });
      try {
        const draft = repairDraft(JSON.parse(res.text) as MissionDraft);
        errors = validateMission(draft, { language: c.language, inventory, castIds: c.theme.cast.map((x) => x.id), level: c.level, lexicon: lexicon(c.language), seated }).errors;
      } catch (e) {
        errors = [`invalid JSON (${String(e).slice(0, 60)})`];
      }
      keep(errors);
      attempts.push({ ms: res.ms, errors, transientRetries: res.transientRetries });
      passed = errors.length === 0;
      feedback = errors.slice(0, 12);
    }
    runs.push({ room: c.room, theme: c.theme.id, language: c.language, level: c.level, seated, passed, attempts });
    fs.mkdirSync("../eval/results", { recursive: true });
    fs.writeFileSync(partial, JSON.stringify({ partial: true, runs }, null, 2)); // never lose finished runs
    console.log(`${c.room}/${c.theme.id}/${c.language}/${c.level}: ${passed ? `pass on attempt ${attempts.length}` : "FAIL → safe fallback"}`);
  }

  type Run = { language: string; passed: boolean; attempts: { ms: number; errors: string[] }[] };
  const rs = runs as Run[];
  const failed = (a: { errors: string[] }) => a.errors[0]?.startsWith("call failed") ?? false;
  const firstValid = rs.filter((r) => r.attempts[0] && !failed(r.attempts[0]));
  const ok = rs.filter((r) => !r.attempts.some(failed));
  const kinds = new Map<string, number>();
  for (const r of rs) for (const a of r.attempts.filter((x) => !failed(x))) for (const e of a.errors) {
    const k = e.replace(/^Step \d+: /, "").replace(/\(.*?\)|".*?"|\d+/g, "_").replace(/the [a-z ]+? is furniture/, "the _ is furniture").replace(/mention the [a-z ]+/, "mention the _").slice(0, 70);
    kinds.set(k, (kinds.get(k) ?? 0) + 1);
  }
  const pct = (n: number, d: number) => (d ? Math.round((100 * n) / d) : 0);
  const summary = {
    template: TEMPLATE,
    runs: rs.length,
    interruptedByCallFailure: rs.length - ok.length,
    firstTryPass: pct(firstValid.filter((r) => r.attempts[0]?.errors.length === 0).length, firstValid.length),
    firstTryN: firstValid.length,
    within3N: ok.length,
    passWithin3: pct(ok.filter((r) => r.passed).length, ok.length),
    fallback: pct(ok.filter((r) => !r.passed).length, ok.length),
    medianCallMs: [...ok.flatMap((r) => r.attempts.map((a) => a.ms))].sort((a, b) => a - b)[Math.floor(ok.reduce((s, r) => s + r.attempts.length, 0) / 2)] ?? null,
    byLanguage: Object.fromEntries(["es", "fr", "de"].map((l) => [l, { firstTry: pct(ok.filter((r) => r.language === l && r.attempts[0]?.errors.length === 0).length, ok.filter((r) => r.language === l).length), within3: pct(ok.filter((r) => r.language === l && r.passed).length, ok.filter((r) => r.language === l).length) }])),
    topRejections: [...kinds.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8),
  };
  fs.mkdirSync("../eval/results", { recursive: true });
  const out = `../eval/results/validator-stats-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  fs.writeFileSync(out, JSON.stringify({ at: new Date().toISOString(), summary, runs }, null, 2));
  fs.rmSync(partial, { force: true });
  if (process.env.EVAL_GOLDEN) {
    const g = `../tests/golden/fixtures/template-replies-${TEMPLATE}${seated ? "-seated" : ""}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
    fs.mkdirSync("../tests/golden/fixtures", { recursive: true });
    fs.writeFileSync(g, JSON.stringify({ capturedAt: new Date().toISOString(), template: TEMPLATE, source: "eval/validator-stats.eval.ts (real calls)", replies: golden }, null, 2));
    console.log("golden fixtures ->", g);
  }
  console.log(JSON.stringify(summary, null, 2), "\n->", out);
}, 3_600_000);
