// Voices a whole mission in TWO Gemini TTS calls (multi-speaker): one for the normal lines,
// one for the slow "simple" lines. The free tier allows ~10 TTS requests/day/model, so one call
// per line (≈25 per mission) is not viable. Output: raw takes in web/scripts/.takes/ (git-ignored);
// web/scripts/split_takes.py then cuts them into per-line clips using Whisper word timings.
//
// Usage: node web/scripts/gen-mission-audio.mjs shared/missions/demo-heist-es.json [normal|simple|all]
// Needs: VITE_APPCHECK_DEBUG_TOKEN in web/.env.local. Existing takes are never regenerated.
import fs from "node:fs";
import path from "node:path";

const API_KEY = "AIzaSyDjeTdoKOVWTT1rvg5C2zGNvjn-vCBR6tg"; // public web config key
const PROJECT = "fetch-hybrid-2026";
const APP_ID = "1:634868590389:web:e7cc56e750439a1aaa4e7c";
const MODEL = process.env.TTS_MODEL ?? "gemini-3.8-flash-tts";

const [missionPath, which = "all"] = process.argv.slice(2);
if (!missionPath) throw new Error("usage: gen-mission-audio.mjs <mission.json> [normal|simple|all]");
const mission = JSON.parse(fs.readFileSync(missionPath, "utf8"));
const debugToken = /VITE_APPCHECK_DEBUG_TOKEN=(.+)/.exec(fs.readFileSync("web/.env.local", "utf8"))?.[1]?.trim();
if (!debugToken) throw new Error("VITE_APPCHECK_DEBUG_TOKEN missing in web/.env.local");

const cast = Object.fromEntries(mission.cast.map((c) => [c.id, c]));
const takesDir = path.join("web/scripts/.takes", mission.id);
fs.mkdirSync(takesDir, { recursive: true });

/** Ordered [clipId, speakerId, text] per take. The split script relies on this order. */
export function takeLines(m, kind) {
  if (kind === "simple") return m.steps.map((s) => [`${s.id}-simple`, s.speaker, s.line_simple]);
  return [
    ...m.steps.map((s) => [s.id, s.speaker, s.line]),
    ...m.praise.map((p) => [p.id, p.speaker, p.line]),
    [m.finale.id, m.finale.speaker, m.finale.line],
  ];
}

// Gemini 3.8 TTS multi-speaker: one text part per line, each tagged with speechMetadata.speaker.
// Style goes in inline tags ([whispers], [slowly], [pause]); never as prose, or it gets read aloud.
function parts(kind, lines) {
  return lines.map(([, sp, text]) => {
    const c = cast[sp];
    const tag = kind === "simple" ? "[slowly]" : c.tts_tag;
    return { text: `${tag} ${text} [pause]`, speechMetadata: { speaker: c.name } };
  });
}

async function appCheckToken() {
  const r = await fetch(
    `https://firebaseappcheck.googleapis.com/v1/projects/${PROJECT}/apps/${APP_ID}:exchangeDebugToken?key=${API_KEY}`,
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ debugToken, limitedUse: true }) },
  );
  const j = await r.json();
  if (!j.token) throw new Error("App Check exchange failed: " + JSON.stringify(j));
  return j.token;
}

async function tts(textParts) {
  const body = {
    contents: [{ role: "user", parts: textParts }],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: {
        multiSpeakerVoiceConfig: {
          speakerVoiceConfigs: mission.cast.map((c) => ({
            speaker: c.name,
            voiceConfig: { prebuiltVoiceConfig: { voiceName: c.voice } },
          })),
        },
      },
    },
  };
  const r = await fetch(
    `https://firebasevertexai.googleapis.com/v1beta/projects/${PROJECT}/models/${MODEL}:generateContent?key=${API_KEY}`,
    { method: "POST", headers: { "content-type": "application/json", "x-firebase-appcheck": await appCheckToken() }, body: JSON.stringify(body) },
  );
  const j = await r.json();
  const part = j.candidates?.[0]?.content?.parts?.find((p) => p.inlineData);
  if (!part) throw new Error(`TTS failed: ${j.error?.status} ${j.error?.message?.slice(0, 200)}`);
  return { audio: Buffer.from(part.inlineData.data, "base64"), mimeType: part.inlineData.mimeType };
}

for (const kind of which === "all" ? ["normal", "simple"] : [which]) {
  const lines = takeLines(mission, kind);
  const meta = path.join(takesDir, `${kind}.json`);
  const wav = path.join(takesDir, `${kind}.wav`);
  if (fs.existsSync(wav)) {
    console.log(`= ${kind} take cached`);
    continue;
  }
  const textParts = parts(kind, lines);
  const { audio, mimeType } = await tts(textParts);
  fs.writeFileSync(wav, audio);
  fs.writeFileSync(meta, JSON.stringify({ model: MODEL, mimeType, parts: textParts, lines, voices: Object.fromEntries(mission.cast.map((c) => [c.id, c.voice])) }, null, 2));
  console.log(`+ ${kind} take: ${lines.length} lines, ${audio.length} bytes (${mimeType}) via ${MODEL}`);
}
