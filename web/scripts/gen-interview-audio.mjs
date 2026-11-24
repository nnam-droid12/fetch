// Voices the speaking-practice interview (shared/interview/a1-de.json) in ONE Gemini TTS call through
// Firebase AI Logic (free tier: ~10 TTS requests/day/model). Output: web/scripts/.takes/<id>/take.wav;
// web/scripts/split_lines.py cuts it into one verified clip per line.
// Usage: node web/scripts/gen-interview-audio.mjs [shared/interview/a1-de.json]
import fs from "node:fs";
import path from "node:path";

const API_KEY = "AIzaSyDjeTdoKOVWTT1rvg5C2zGNvjn-vCBR6tg"; // public web config key
const PROJECT = "fetch-hybrid-2026";
const APP_ID = "1:634868590389:web:e7cc56e750439a1aaa4e7c";
const MODEL = process.env.TTS_MODEL ?? "gemini-3.8-flash-tts";
const file = process.argv[2] ?? "shared/interview/a1-de.json";
const script = JSON.parse(fs.readFileSync(file, "utf8"));
const out = path.join("web/scripts/.takes", script.id, "take.wav");
if (fs.existsSync(out)) {
  console.log("exists:", out);
  process.exit(0);
}
fs.mkdirSync(path.dirname(out), { recursive: true });
const debugToken = /VITE_APPCHECK_DEBUG_TOKEN=(.+)/.exec(fs.readFileSync("web/.env.local", "utf8"))?.[1]?.trim();
const ex = await fetch(`https://firebaseappcheck.googleapis.com/v1/projects/${PROJECT}/apps/${APP_ID}:exchangeDebugToken?key=${API_KEY}`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ debugToken, limitedUse: true }),
});
const token = (await ex.json()).token;
const text = script.lines.map((l) => `${script.speaker.tts_tag} ${l.text} [long pause]`).join("\n\n");
const r = await fetch(`https://firebasevertexai.googleapis.com/v1beta/projects/${PROJECT}/models/${MODEL}:generateContent?key=${API_KEY}`, {
  method: "POST",
  headers: { "content-type": "application/json", "x-firebase-appcheck": token },
  body: JSON.stringify({
    contents: [{ role: "user", parts: [{ text }] }],
    generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: script.speaker.voice } } } },
  }),
});
const j = await r.json();
const part = j.candidates?.[0]?.content?.parts?.find((p) => p.inlineData);
if (!part) throw new Error(`TTS failed: ${j.error?.status} ${j.error?.message?.slice(0, 200)}`);
fs.writeFileSync(out, Buffer.from(part.inlineData.data, "base64"));
console.log("wrote", out, part.inlineData.mimeType);
