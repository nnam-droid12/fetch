// Mirrors prompts/*.prompt (Dotprompt) to Firebase AI Logic server prompt templates (REST, location
// "global" so they work with the Gemini Developer API). Template ID = file name. Creates the template,
// or updates it if it exists and is unlocked. Uses your gcloud login.
//
// Usage: node web/scripts/deploy-templates.mjs [--validate-only]
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const PROJECT = "fetch-hybrid-2026";
const BASE = `https://firebasevertexai.googleapis.com/v1beta/projects/${PROJECT}/locations/global/templates`;
const validateOnly = process.argv.includes("--validate-only");
const token = execSync("gcloud auth print-access-token", { encoding: "utf8" }).trim();
const headers = { authorization: `Bearer ${token}`, "x-goog-user-project": PROJECT, "content-type": "application/json" };

for (const file of fs.readdirSync("prompts").filter((f) => f.endsWith(".prompt"))) {
  const id = path.basename(file, ".prompt");
  const templateString = fs.readFileSync(path.join("prompts", file), "utf8");
  const body = JSON.stringify({ displayName: id, templateString });
  const q = validateOnly ? "&validateOnly=true" : "";
  let r = await fetch(`${BASE}?promptTemplateId=${id}${q}`, { method: "POST", headers, body });
  if (r.status === 409) {
    r = await fetch(`${BASE}/${id}?updateMask=templateString,displayName${q}`, { method: "PATCH", headers, body });
  }
  const j = await r.json();
  if (!r.ok) {
    console.error(`✗ ${id}: ${r.status} ${j.error?.message ?? JSON.stringify(j)}`);
    process.exitCode = 1;
  } else {
    console.log(`✓ ${id}${validateOnly ? " (validated)" : ""}: model ${j.model ?? j.response?.model ?? "?"}, locked=${j.locked ?? false}`);
  }
}
