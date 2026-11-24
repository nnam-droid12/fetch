# Fetch — Devpost text

## Tagline
Understand what you hear by doing it: listening practice for language exams and real life.

## Inspiration
When you move to a new country you have to understand people from day one: at the doctor's, at the shop, at
work. For some people the deadline comes earlier: Germany's family-reunion visa generally asks for a German A1
certificate, and its exam includes listening. Most language apps check listening with written options; you can pass by guessing or reading, and real
life never gives you options. Teachers have long used Total Physical Response for this — say a command, the
learner does it — but it needs a teacher to give the commands and check the actions. We wanted a phone or laptop
to do both, without streaming anyone's home to a server.

## What it does
A character speaks to you in Spanish, French or German. You do what they said with real things in your room: put
the keys in the shoe, lift the cup. Your camera, checked by an AI model on your own device when it can be,
confirms you understood, and the story moves on.

- **Exam Ready: German A1:** seven short, clearly spoken everyday instructions on A1 topics (numbers, objects at home,
  the body), voiced by a teacher and a study partner. Practice for the listening skill, not an exam simulator.
- **Speaking practice with Frau Weber:** the A1 speaking test opens with introducing yourself, so she asks the
  seven usual questions. On Android it's a live voice conversation on the Gemini Live API; she reports each answer
  to the app through a tool call and code checks it before ticking the topic. On the web the same interview runs one
  question at a time, each answer judged by Gemini Nano on the device when it's ready.
- **Missions from your own room:** take a few photos; Gemini lists the safe, everyday objects; you untick
  anything you don't want used; Gemini writes a short story at your level and voices it with two characters.
  Stories include **First Visit**, a newcomer's first appointment at a doctor's practice. **Seated mode** keeps
  every step within arm's reach.
- **A listening game:** no subtitles at first. Stuck? A slower version plays, Gemini Nano writes a short hint in
  the target language, then you can show the words, then the English, and the words you needed help with come back
  in your next mission (spaced repetition).
- **Say what you did:** after some steps the character asks what you did; you answer out loud and get a more
  natural sentence back. Speaking, not just listening.
- **Point and learn:** hold up any everyday object, hear its name, then do a one-line command with it.
- **Private camera mode:** camera frames are checked only on the device, never in the cloud.
- **What left your device:** every scorecard ends with a receipt of each AI call, where it ran and why, plus a
  coach's debrief.
- **Relay (co-op):** two people on any mix of phones and laptops take turns giving an order out loud and acting it out.
- Works offline once a mission is prepared (installable web app; voices bundled on Android).

## How we built it with Firebase AI Logic
Every AI call in Fetch goes through Firebase AI Logic, and every feature uses the inference mode that fits it.
All four modes are used:

| Feature | Mode |
|---|---|
| Watching you act (a frame and a yes/no question, every ~1.5 s) | `PREFER_ON_DEVICE` |
| Private camera mode, hints | `ONLY_ON_DEVICE` |
| Coach's debrief, reading your room photos | `PREFER_IN_CLOUD` (Gemini Nano offline; photos one at a time) |
| Live speaking practice (Android) | `ONLY_IN_CLOUD`, Gemini Live API with tool calls |
| Mission writing | Server prompt template (Gemini Nano offline, same prompt) |
| Final-step double-check, voice transcription when there's no on-device recognizer | Server prompt templates (cloud only) |
| Voices | Gemini TTS, one multi-speaker take per mission, cut and verified in code |

**A hybrid policy decides per call**, on web and Android alike (tested to agree in all 1,760 situations): is
Gemini Nano ready, trusted, and fast enough here; are we online; is the cloud quota used up; did the player choose
private mode? The app shows each decision and its reason. When we first ran Gemini Nano 4 in Chrome on our
CPU-only laptop, a frame check took 47–65 seconds, too slow to watch someone act. So Fetch now measures Nano's
speed on each device and, above a Remote Config limit, moves the stages you wait for to the cloud, keeps hints on
the device, and never moves anything in private mode.

**Model proposes, code verifies.** A validator rejects missions that use objects you didn't approve, unsafe
objects, lifting furniture, climbing or leaving the room, standing up in seated mode, off-level vocabulary, English
mixed into the target language, or regionally vulgar words. It sends its errors back for up to two rewrites, then
falls back to a safe mission. A step only passes when 2 of the last 3 checks agree; invalid model output never
counts as "done". Hints, debriefs and suggested sentences are checked for language and level; point and learn
refuses anything on the deny list.

Every call goes through one router per platform that also writes a **Performance Monitoring** trace: where it
ran, whether the SDK fell back, the result, and Gemini Nano's status on that device (numbers only).

Also: App Check (reCAPTCHA Enterprise on web, reCAPTCHA on Android so sideloaded APKs work, limited-use tokens),
anonymous Auth, Firestore (progress sync, co-op rooms, a daily generation cap and anonymous benchmark results,
all enforced by security rules), Remote Config (models, timings, thresholds, per-stage policy overrides, the
on-device speed limit, template IDs, each character's voice, the live model, kill switches), and Hosting.

## Results so far
- 27 real missions across 3 rooms, 3 stories and 3 languages: 70% passed every check on the first try, 100%
  within three attempts.
- Per 15-minute session, a cloud-only design would send ~600 frames (~21 MB) of a person's home; Fetch's
  on-device design sends one.
- A cloud frame check took ~10 s (median) on our connection; Gemini Nano on our CPU-only laptop took 47–65 s.
  On-device accuracy: being measured with the in-app benchmark.
- Tests: 217 web and 35 Android unit tests (property-based and golden tests included), 18 security-rule tests and
  11 end-to-end tests, in CI.

## Challenges
- Gemini Nano was unavailable on our phone and on Firebase Test Lab's phones, and very slow on our laptop. Instead
  of hiding that, Fetch measures it and adapts, and every fallback is visible.
- The Live API needs the App Check token as an HTTP header, which a browser can't put on a WebSocket, so with App
  Check enforced the live conversation runs in the Android app and the web app runs the interview turn by turn.
- Free-tier TTS allows about 10 requests per model per day, so a whole mission is voiced in one call and split in code.
- Validating a model's mission turned out to matter: our own hand-written demo failed the validator (a word that
  is vulgar in much of Latin America), and our property-based tests caught English slipping into Spanish lines.

## What's next
On-device accuracy across more hardware (the benchmark page lets anyone contribute numbers); a native-speaker
review of French and German; an honest small learner trial (protocol in `docs/TRIAL.md`).

## Built with
Firebase AI Logic (hybrid inference, server prompt templates, Gemini TTS, Gemini Live API), Gemini Nano, Gemini 3.5 Flash-Lite,
App Check, Firebase Auth, Cloud Firestore, Remote Config, Performance Monitoring, Firebase Hosting, React, TypeScript, Vite, Kotlin,
Jetpack Compose, CameraX, Playwright, fast-check, GitHub Actions.
