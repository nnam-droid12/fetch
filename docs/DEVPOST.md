# Fetch — Devpost text

## Tagline
Learn a language by doing what the voices tell you.

## Inspiration
Most language apps check listening with written options. You can pass by guessing or by reading, and real life
never gives you options: someone says something once and you have to act on it. Teachers have long used Total
Physical Response for this — say a command, the learner does it — but it needs a teacher to give the commands and
check the actions. We wanted a phone or laptop to do both.

## What it does
A character speaks to you in Spanish, French or German. You do what they said with real things in your room: put
the keys in the shoe, lift the cup. Your camera, checked by an AI model on your own device, confirms you
understood, and the story moves on.

- **Missions from your own room:** take a few photos; Gemini lists the safe, everyday objects; you untick
  anything you don't want used; Gemini writes a short story-driven mission at your level and voices it with two
  characters.
- **A listening game:** no subtitles at first. Stuck? A slower version plays, then you can show the words, then
  the English — and the words you needed help with come back in your next mission (spaced repetition).
- **Relay (co-op):** two people on any mix of phones and laptops take turns saying an order out loud and acting
  it out, so it trains speaking too.
- **Replay:** a recorded real session played through the real game logic, for anyone without a camera — always
  labelled REPLAY.
- Works offline once a mission is prepared (installable web app; voices bundled on Android).

## How we built it with Firebase AI Logic
Fetch splits the work by what each side is good at.

**Once, in the cloud:** room inventory from photos (`ONLY_IN_CLOUD`), mission writing through a **server prompt
template** (tuned without app releases), and voices with **Gemini TTS** — one multi-speaker take per mission, cut
into clips and verified in code, then cached for offline play.

**Continuously, on the device:** the frame check. Every ~1.5 s the camera frame and a yes/no question ("Are
there keys inside a shoe?") go to Gemini Nano with `PREFER_ON_DEVICE`, on web (Chrome) and Android (AICore).
The SDK's `inferenceSource` is shown on screen as an ON-DEVICE or CLOUD badge, and a live panel counts on-device
checks, cloud calls, latency and the kilobytes of camera images sent to the cloud. The cloud is used for the
last step's confirmation, for devices without Nano, and — as a text-only `PREFER_ON_DEVICE` check — to judge
what a co-op player said.

**Model proposes, code verifies.** A validator rejects missions that use objects you didn't approve, unsafe
objects, lifting furniture, climbing or leaving the room, off-level vocabulary, English mixed into the target
language, or regionally vulgar words; it sends its errors back for up to two rewrites, then falls back to a safe
mission. A step only passes when 2 of the last 3 checks agree. Invalid model output never counts as "done".

Also: App Check (reCAPTCHA Enterprise on web, reCAPTCHA on Android so sideloaded APKs work, limited-use
tokens), anonymous Auth, Firestore (progress sync, co-op rooms, a daily generation cap enforced by security
rules), Remote Config (models, timings, thresholds, kill switch), and Hosting.

## Results so far
- 27 real missions generated across 3 rooms, 3 stories and 3 languages: 70% passed every check on the first try,
  100% within three attempts. The most common rejection was the model asking the player to move furniture.
- Per 15-minute session, a cloud-only design would send ~600 frames (~21 MB) of a person's home; Fetch's
  on-device design sends one.
- A cloud frame check took ~10 s (median) on our connection — too slow to watch someone act, which is why the
  checks belong on the device.
- On-device latency and accuracy on real Nano hardware: not yet measured (see limits).

## Challenges
- Our own laptop and phone can't run Gemini Nano, and Firebase Test Lab's phones report it unavailable. We built
  the on-device path to the SDK docs, tested it with stubs, and made every fallback visible instead of hidden.
- Free-tier TTS allows about 10 requests per model per day, so we voice a whole mission in one call and split it
  in code.
- Validating a model's mission turned out to matter: our own hand-written demo failed the validator (a word that
  is vulgar in much of Latin America).

## What's next
Measure on-device accuracy on real Nano hardware; a native-speaker review of French and German; an honest small
learner trial (protocol in `docs/TRIAL.md`).

## Built with
Firebase AI Logic (hybrid inference, server prompt templates, Gemini TTS), Gemini Nano, Gemini 3.5 Flash-Lite,
App Check, Firebase Auth, Cloud Firestore, Remote Config, Firebase Hosting, React, TypeScript, Vite, Kotlin,
Jetpack Compose, CameraX, Playwright, GitHub Actions.
