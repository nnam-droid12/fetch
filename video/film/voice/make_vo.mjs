// The narrator: one Gemini TTS take of every line in lines.json (through Firebase AI Logic's endpoint,
// with an App Check debug token from web/.env.local), saved to video/film/public/voice/take-<voice>.wav.
// split.py then cuts it into one clip per line with Whisper word timings.
// Usage (from the repo root): node video/film/voice/make_vo.mjs [voice=Charon]
import fs from "node:fs";
import path from "node:path";

const API_KEY = "AIzaSyDjeTdoKOVWTT1rvg5C2zGNvjn-vCBR6tg"; // public web config key
const PROJECT = "fetch-hybrid-2026";
const APP_ID = "1:634868590389:web:e7cc56e750439a1aaa4e7c";
const MODEL = process.env.TTS_MODEL ?? "gemini-3.8-flash-tts";
const voice = process.argv[2] ?? "Charon";
// Optional: only these line ids, in their own take (take-<voice>-<ids>.wav), to redo a line.
const only = process.argv[3]?.split(",");

const lines = JSON.parse(fs.readFileSync("video/film/voice/lines.json", "utf8"));
const say = fs.existsSync("video/film/voice/say.json") ? JSON.parse(fs.readFileSync("video/film/voice/say.json", "utf8")) : {};
const debugToken = /VITE_APPCHECK_DEBUG_TOKEN=(.+)/.exec(fs.readFileSync("web/.env.local", "utf8"))?.[1]?.trim();
if (!debugToken) throw new Error("VITE_APPCHECK_DEBUG_TOKEN missing in web/.env.local");

const out = path.join("video/film/public/voice", `take-${voice}${only ? "-" + only.join("-") : ""}.wav`);
if (fs.existsSync(out)) {
  console.log("exists:", out);
  process.exit(0);
}
fs.mkdirSync(path.dirname(out), { recursive: true });

const r0 = await fetch(
  `https://firebaseappcheck.googleapis.com/v1/projects/${PROJECT}/apps/${APP_ID}:exchangeDebugToken?key=${API_KEY}`,
  { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ debugToken, limitedUse: true }) },
);
const token = (await r0.json()).token;
if (!token) throw new Error("App Check exchange failed");

// Style only as inline tags: prose instructions get read aloud.
const text = Object.entries(lines)
  .filter(([id]) => !only || only.includes(id))
  .map(([id, t]) => `[warmly] ${say[id] ?? t} [long pause]`)
  .join("\n\n");
const body = {
  contents: [{ role: "user", parts: [{ text }] }],
  generationConfig: {
    responseModalities: ["AUDIO"],
    speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
  },
};
const r = await fetch(
  `https://firebasevertexai.googleapis.com/v1beta/projects/${PROJECT}/models/${MODEL}:generateContent?key=${API_KEY}`,
  { method: "POST", headers: { "content-type": "application/json", "x-firebase-appcheck": token }, body: JSON.stringify(body) },
);
const j = await r.json();
const part = j.candidates?.[0]?.content?.parts?.find((p) => p.inlineData);
if (!part) throw new Error(`TTS failed: ${j.error?.status} ${j.error?.message?.slice(0, 300)}`);
const pcm = Buffer.from(part.inlineData.data, "base64");
if (pcm.subarray(0, 4).toString() === "RIFF") {
  fs.writeFileSync(out, pcm);
  console.log(`wrote ${out} (${part.inlineData.mimeType})`);
  process.exit(0);
}
// raw 24 kHz mono 16-bit PCM -> WAV
const h = Buffer.alloc(44);
h.write("RIFF", 0);
h.writeUInt32LE(36 + pcm.length, 4);
h.write("WAVEfmt ", 8);
h.writeUInt32LE(16, 16);
h.writeUInt16LE(1, 20);
h.writeUInt16LE(1, 22);
h.writeUInt32LE(24000, 24);
h.writeUInt32LE(48000, 28);
h.writeUInt16LE(2, 32);
h.writeUInt16LE(16, 34);
h.write("data", 36);
h.writeUInt32LE(pcm.length, 40);
fs.writeFileSync(out, Buffer.concat([h, pcm]));
console.log(`wrote ${out}: ${(pcm.length / 48000).toFixed(1)} s (${part.inlineData.mimeType})`);
