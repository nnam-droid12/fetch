// Speaking rehearsal, end to end against the real Gemini Live API (Firebase AI Logic endpoint, App Check
// debug token sent as a header the way the Android SDK sends it): Fetch's instruction and tools, with a
// synthetic learner's German answers streamed as the microphone. Records every tool call and what code
// accepted, to eval/results/live-rehearsal-<time>.json.
//
// The learner audio is made once with Gemini TTS (voice Leda) from this text and kept in eval/data/raw
// (git-ignored): "Guten Tag! Ich heiße Anna. Ich bin dreißig Jahre alt. Ich komme aus Kanada. Ich wohne in
// Berlin. Ich spreche Englisch und ein bisschen Deutsch. Ich bin Lehrerin. Mein Hobby ist Musik."
// Converted to 16 kHz mono s16le PCM with ffmpeg.
//
// Usage: node eval/live-rehearsal.mjs [eval/data/raw/learner-answer-de.pcm]
import fs from "node:fs";
const pcmPath = process.argv[2] ?? "eval/data/raw/learner-answer-de.pcm";
const record = { at: new Date().toISOString(), model: "gemini-3.1-flash-live-preview", voice: "Erinome", events: [] };
const API_KEY = "AIzaSyDjeTdoKOVWTT1rvg5C2zGNvjn-vCBR6tg", PROJECT = "fetch-hybrid-2026", APP_ID = "1:634868590389:web:e7cc56e750439a1aaa4e7c";
const debugToken = /VITE_APPCHECK_DEBUG_TOKEN=(.+)/.exec(fs.readFileSync("web/.env.local", "utf8"))[1].trim();
const token = (await (await fetch(`https://firebaseappcheck.googleapis.com/v1/projects/${PROJECT}/apps/${APP_ID}:exchangeDebugToken?key=${API_KEY}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ debugToken, limitedUse: true }) })).json()).token;
const src = fs.readFileSync("android/app/src/main/java/com/fetch/app/ai/LiveTalk.kt", "utf8");
const TOPICS = ["name", "age", "country", "home", "languages", "job", "hobby"];
const DE = { name: "Name", age: "Alter", country: "Land", home: "Wohnort", languages: "Sprachen", job: "Beruf", hobby: "Hobby" };
const sys = [
  "You are Frau Weber, a warm, patient German teacher. You are helping an adult practise the first part of the speaking test of a German A1 exam: introducing yourself.",
  "Speak only simple A1 German, slowly and clearly, in short sentences. One question at a time.",
  "Start by greeting the learner and saying in German that they may invent their answers (Sie können auch etwas erfinden).",
  "Ask about these topics in this order: " + TOPICS.map((t) => `${DE[t]} (${t})`).join(", ") + ".",
  "After each answer, call note_answer with the topic, the German words the learner actually said, and whether they answered in a full sentence. Do not wait for the function result to keep talking.",
  "If the learner doesn't understand, repeat more slowly or with easier words. Only if they ask for help, give one very short hint in English.",
  "Never ask for real addresses, phone numbers, passwords or documents. Keep everything friendly and light.",
  "When all topics are done, praise the learner briefly in German, call finish_rehearsal with one short, kind tip in English, and say goodbye.",
].join("\n");
if (!src.includes("Sie können auch etwas erfinden")) throw new Error("instruction drifted from the app");
const tools = [{ functionDeclarations: [
  { name: "note_answer", description: "Record the learner's answer to one topic of the A1 self-introduction.", parameters: { type: "OBJECT", properties: { topic: { type: "STRING", enum: TOPICS, format: "enum" }, words: { type: "ARRAY", items: { type: "STRING" } }, full_sentence: { type: "BOOLEAN" } }, required: ["topic", "words", "full_sentence"] } },
  { name: "finish_rehearsal", description: "Call once at the end with one short, kind tip in English.", parameters: { type: "OBJECT", properties: { tip_en: { type: "STRING" } }, required: ["tip_en"] } },
] }];
const ws = new WebSocket(`wss://firebasevertexai.googleapis.com/ws/google.firebase.vertexai.v1beta.GenerativeService/BidiGenerateContent?key=${API_KEY}`, { headers: { "X-Firebase-AppCheck": token } });
const t0 = Date.now(); const at = () => ((Date.now() - t0) / 1000).toFixed(1) + "s";
let audioOut = 0, transcript = "";
ws.onopen = () => ws.send(JSON.stringify({ setup: { model: `projects/${PROJECT}/models/gemini-3.1-flash-live-preview`, generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Erinome" } } } }, systemInstruction: { parts: [{ text: sys }] }, tools, outputAudioTranscription: {} } }));
ws.onmessage = async (m) => {
  const d = JSON.parse(typeof m.data === "string" ? m.data : Buffer.from(await m.data.arrayBuffer()).toString());
  if (d.setupComplete) {
    console.log(at(), "setupComplete");
    record.events.push({ t: at(), kind: "setupComplete" });
    ws.send(JSON.stringify({ realtimeInput: { text: "Hallo!" } }));
    // after she greets and asks, stream the learner's answers in real time
    setTimeout(async () => {
      const pcm = fs.readFileSync(pcmPath);
      for (let i = 0; i < pcm.length; i += 3200) {
        ws.send(JSON.stringify({ realtimeInput: { audio: { data: pcm.subarray(i, i + 3200).toString("base64"), mimeType: "audio/pcm;rate=16000" } } }));
        await new Promise((r) => setTimeout(r, 100));
      }
      const silence = Buffer.alloc(3200);
      for (let i = 0; i < 40; i++) { ws.send(JSON.stringify({ realtimeInput: { audio: { data: silence.toString("base64"), mimeType: "audio/pcm;rate=16000" } } })); await new Promise((r) => setTimeout(r, 100)); }
      console.log(at(), "learner audio sent");
    }, 8000);
  }
  if (d.serverContent?.modelTurn) for (const p of d.serverContent.modelTurn.parts ?? []) if (p.inlineData) audioOut += p.inlineData.data.length;
  if (d.serverContent?.outputTranscription?.text) transcript += d.serverContent.outputTranscription.text;
  if (d.serverContent?.turnComplete) { console.log(at(), "Frau Weber:", transcript.trim().slice(0, 160)); record.events.push({ t: at(), kind: "said", text: transcript.trim() }); transcript = ""; }
  if (d.toolCall) for (const c of d.toolCall.functionCalls) {
    console.log(at(), "TOOL", c.name, JSON.stringify(c.args));
    record.events.push({ t: at(), kind: "tool", name: c.name, args: c.args });
    ws.send(JSON.stringify({ toolResponse: { functionResponses: [{ id: c.id, name: c.name, response: { ok: true } }] } }));
  }
};
ws.onclose = (e) => {
  console.log(at(), "closed", e.code, e.reason);
  const tools = record.events.filter((x) => x.kind === "tool");
  const topics = [...new Set(tools.filter((x) => x.name === "note_answer" && TOPICS.includes(x.args.topic)).map((x) => x.args.topic))];
  record.summary = { topicsNoted: topics.length, ofTopics: TOPICS.length, finished: tools.some((x) => x.name === "finish_rehearsal"), audioOutBase64Bytes: audioOut };
  fs.mkdirSync("eval/results", { recursive: true });
  const out = `eval/results/live-rehearsal-${record.at.replace(/[:.]/g, "-")}.json`;
  fs.writeFileSync(out, JSON.stringify(record, null, 1));
  console.log("wrote", out, record.summary);
};
setTimeout(() => { ws.close(); }, 70000);
