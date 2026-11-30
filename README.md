# Fetch

**Understand what you hear by doing it.** Listening practice for language exams and real life: a character gives
you a short instruction in German, French or Spanish, you do it with things on your table, and the camera, checked by
an AI model on your own device when it can be, confirms you understood. Built for the listening part of exams like
the German A1 certificate that Germany's family-reunion visa asks for.

Built for #BuildHybridAI 2026 with Firebase AI Logic hybrid inference, on **web (Chrome)** and **Android**.

<!-- Hero GIF: the keys-in-the-shoe moment (added with the demo video). -->

## Try it in 2 minutes

- **Web:** https://fetch-hybrid-2026.web.app — open in Chrome, answer three onboarding screens, tap
  **Start German A1 practice** (about 3 minutes; have a computer mouse, a pen and a notebook on a table — or
  skip a step you have no object for). No German needed: you can show the words or the English when stuck.
  There's also a Spanish demo, and **Point and learn**: hold up anything and hear its name.
- **Android:** download the latest APK ([`fetch-0.9.6.apk`](https://github.com/nnam-droid12/fetch/releases/latest)) on your phone, open it, allow
  "Install unknown apps", then the camera. Android 8.0+.
- **No login.** Anonymous sign-in; App Check runs in the background.

| Mode | Where | What happens |
|---|---|---|
| **On-device** | Chrome desktop with the **"Gemma 4 for Built-in AI"** flag on (`chrome://flags`, then relaunch) on a capable computer, or an Android phone with Gemini Nano | Gemini Nano checks the camera, writes hints and judges speech on the device. Badge: ON-DEVICE. |
| **Cloud** | Any other modern browser or phone | Same game; single still frames are checked by Gemini in the cloud. Badge: CLOUD. |
| **Private camera** | Your choice (onboarding or Settings) | Camera frames are checked only on the device (`ONLY_ON_DEVICE`) and never sent anywhere. |
| **Replay** | Any browser, no camera | A recorded real session played through the real game logic. Badge and banner: REPLAY. *(Recording: TBD)* |

The home screen says which mode your device gets, shows how to turn on Gemini Nano if Chrome doesn't have it,
and starts the model download when you begin.
More detail: [docs/JUDGES.md](docs/JUDGES.md).

## The problem

Apps usually test listening with written options: pick the right answer, tap the words in order. That rewards
guessing and reading, and multiple-choice listening scores depend on test strategy and question format, not only
on comprehension ([O'Grady 2023](https://doi.org/10.1177/1362168820985367)). Real life gives no options: someone
says something once and you act on it.

**Total Physical Response** (Asher, 1969) teaches listening by having learners carry out spoken commands, and
acting on language helps memory (a meta-analysis of 145 behavioural studies found a large average effect;
[Roberts et al. 2022](https://uwaterloo.ca/memory-attention-cognition-lab/sites/default/files/uploads/files/enact22.pdf)).
But TPR needs a teacher to give the commands and check the actions. Fetch does both.

**Who it's for:** adult beginners to lower-intermediate learners (A1–B1), especially people preparing for a
language exam with a listening part. Two examples from official sources: Germany's family-reunion visa generally needs
a German A1 certificate whose exam includes listening ([German embassy information](https://hongkong.diplo.de/blob/2002414/619dfa857f03d1206a43266cdda78f76/family-reunion-german-knowledge-data.pdf),
[Goethe-Institut](https://www.goethe.de/ins/us/en/spr/prf/gzsd1.cfm)), and Canada's French tests for Express Entry
must include listening comprehension ([IRCC](https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada/express-entry/documents/language-requirements/language-testing.html)).
Fetch's **Exam Ready: German A1** mission practises that skill; it isn't an exam simulator and makes no claim about
exam scores. Sources and caveats: [docs/PROBLEM.md](docs/PROBLEM.md).

## How it works

1. **Set the stage.** Take 1–5 photos of your room (or play the built-in demo). Gemini lists the safe, everyday
   objects; you untick anything you don't want used.
2. **Get a mission.** Pick a story (*The Heist*, *Kitchen Rush*, *Market Day*), a language (Spanish, French,
   German) and a level. Gemini writes a short mission around *your* objects and voices every line.
3. **Listen.** A character gives you an order. No subtitles at first — it's a listening game.
4. **Do it.** Put the keys in the shoe. Lift the cup. The camera is checked until two of the last three checks agree.
5. **Proven.** "¡Perfecto!", the next character comes in, and every word you acted out goes into spaced repetition.

Stuck? After about 12 s you hear a slower version (and can skip a step whose object you don't have), after 25 s
you can show the words, after 40 s the English. Gemini Nano writes a short hint in the target language while you try.

Also in the app:
- **Speaking practice with Frau Weber.** The A1 speaking test starts with introducing yourself, so Frau Weber
  asks the seven usual questions (name, age, country, home, languages, job, hobby). On Android it's a **live voice
  conversation** on the Gemini Live API: she reports each answer to the app through a tool call, and code checks it
  before ticking the topic. On the web it's the same interview one question at a time, with each answer judged by
  Gemini Nano on the device when it's ready.
- **Say what you did.** After some steps the character asks *"¿Qué has hecho?"*; you answer out loud and get a
  more natural sentence back. Speaking, not just listening.
- **Point and learn.** Hold up any everyday object; hear its name in Spanish, French or German, then do a
  one-line command with it, verified by the camera.
- **Hands-free play.** Your hands are busy holding the keys, so say "again", "slower", "words", "English" or
  "skip" (or *"otra vez"*, *"más despacio"*…) instead of tapping. Heard only by the on-device speech recognizer.
- **Accessibility settings:** captions from the start with no points penalty (for hard-of-hearing learners),
  larger text, high contrast, less motion.
- **Seated mode** keeps every step within arm's reach (wheelchair users, older learners, small rooms), and the
  **First Visit** story practises a newcomer's first appointment at a doctor's practice.
- **What left your device:** every scorecard ends with a receipt of each AI call, where it ran and why, and what
  a cloud-only design would have sent. A **coach's debrief** follows each mission.
- **Relay** (co-op): two people on any mix of phones and laptops take turns saying an order out loud and acting it out.

<img src="docs/images/android-home-galaxy-s24.png" alt="Fetch on a Galaxy S24 (Firebase Test Lab)" width="260">

## Hybrid architecture

Everything creative and expensive happens **once, in the cloud**: listing your objects, writing the mission,
voicing it. Everything continuous and private happens **on the device** when it can: watching the camera, hints,
judging what you said. A **hybrid policy** ([`policy.ts`](web/src/ai/policy.ts), [`Policy.kt`](android/app/src/main/java/com/fetch/app/ai/Policy.kt))
chooses the engine for every call from the live situation — connectivity, whether Gemini Nano is ready, its
**measured speed on this device**, unusable answers, cloud quota, and your privacy choice — and the app shows the
choice and the reason. Web and Android decide identically in all 1,760 situations
([shared test cases](shared/policy-cases.json)).

| Feature | Default inference mode | Why |
|---|---|---|
| Watching you do it (frame check) | `PREFER_ON_DEVICE` | Every 1.5 s: free, private, offline. Cloud only when Nano can't — or is measured too slow for live play here. |
| Private camera mode | `ONLY_ON_DEVICE` | Your choice: camera frames never leave the device, whatever Remote Config says. |
| Point and learn: naming what you hold up | `PREFER_ON_DEVICE` | A camera frame; one cloud retry if Nano's answer is unusable, never in private mode. |
| Hints when you're stuck | `ONLY_ON_DEVICE` | Frequent and optional: never worth a cloud call. |
| Speaking checks (say what you did, interview answers, co-op) | `PREFER_ON_DEVICE` | Short text, so even text-only on-device models can judge it. |
| Speaking practice, live (Android) | `ONLY_IN_CLOUD` (Gemini Live API) | A live voice conversation; live models don't run on devices. Answers come back as tool calls that code verifies. |
| Turning your voice into text | Chrome's on-device recognizer, else a server prompt template | On-device models don't take audio yet; then Gemini transcribes the recording through the [`fetch-transcribe`](prompts/fetch-transcribe-v1-0-0.prompt) template. |
| Final-step double-check | Server prompt template (cloud only) | One frame, a second opinion; the prompt lives on the server ([`fetch-tiebreak`](prompts/fetch-tiebreak-v1-0-0.prompt)). |
| Coach's debrief | `PREFER_IN_CLOUD` | Writing quality first; Gemini Nano writes it offline. |
| Reading your room photos | `PREFER_IN_CLOUD` | Several photos read best in the cloud; if the network drops (or offline, or in private mode) Gemini Nano reads them on the device, one photo at a time, and code merges the lists. |
| Writing your mission | Server prompt template | Creative and long; the prompt lives on the server. Offline: Gemini Nano, same prompt and validator. |
| Character voices | Gemini TTS (cloud) | No on-device text-to-speech; made once, then kept for offline play. |

```mermaid
flowchart LR
  P[Room photos] -->|once| I[Gemini: inventory<br/>PREFER_IN_CLOUD]
  I --> V{Code: safety filter<br/>+ you untick}
  V --> T[Server prompt template:<br/>mission JSON]
  T --> C{Code: validator<br/>retry ≤2 / safe fallback}
  C --> S[Gemini TTS:<br/>two takes]
  S --> K{Code: split + verify<br/>offline pack}
  K --> G((Play))
  G -->|every 1.5 s| N[Gemini Nano<br/>PREFER_ON_DEVICE]
  N --> W{Code: 2-of-3 vote}
  W -->|final step| X[Cloud tie-break]
  W --> G
```

**Why hybrid?** A cloud-only version would send a frame of someone's home every 1.5 seconds — about 600 frames,
~21 MB, in a 15-minute session ([below](#results)). A device-only version couldn't write a mission around your
room or voice it. Fetch uses each side for what it's good at.

**The download problem.** On-device models need a download first. Fetch checks availability at launch, starts the
download during onboarding and mission creation (when you're busy anyway), shows progress, and plays in cloud
mode until the model is ready.

**The speed problem.** Running on the device doesn't make a model fast. On our CPU-only laptop Gemini Nano took
23–65 s per frame check ([speed lab](eval/results/speedlab-2026-11-21.json)). Fetch keeps the median of its recent
on-device calls; above a Remote Config limit (8 s) the stages you wait for move to the cloud, hints stay on the
device, private mode stays private, and on-device checks ask for a short answer (31.6 s → 22.7 s on that laptop).

### Where Firebase AI Logic is called

| Call site | Stage | Mode |
|---|---|---|
| [`web/src/ai/models.ts`](web/src/ai/models.ts), [`game/useFrameChecker.ts`](web/src/game/useFrameChecker.ts) | Frame check, tie-break | from the policy: `PREFER_ON_DEVICE` / `ONLY_ON_DEVICE` / `ONLY_IN_CLOUD` |
| [`web/src/ai/nameObject.ts`](web/src/ai/nameObject.ts) | Point and learn | `PREFER_ON_DEVICE` / `ONLY_ON_DEVICE` |
| [`web/src/ai/coach.ts`](web/src/ai/coach.ts) | Hints | `ONLY_ON_DEVICE` |
| [`web/src/ai/speakBack.ts`](web/src/ai/speakBack.ts), [`ai/interview.ts`](web/src/ai/interview.ts), [`coop/speakCheck.ts`](web/src/coop/speakCheck.ts) | Speaking checks, interview answers | `PREFER_ON_DEVICE` / `ONLY_IN_CLOUD` |
| [`web/src/ai/transcribe.ts`](web/src/ai/transcribe.ts), [`ai/checkFrame.ts`](web/src/ai/checkFrame.ts) | Voice to text (no on-device recognizer), final-step double-check | Server prompt templates `fetch-transcribe`, `fetch-tiebreak` (IDs in Remote Config) |
| [`web/src/ai/debrief.ts`](web/src/ai/debrief.ts) | Coach's debrief | `PREFER_IN_CLOUD` |
| [`web/src/gen/inventory.ts`](web/src/gen/inventory.ts) | Room inventory | `PREFER_IN_CLOUD`; offline / private `ONLY_ON_DEVICE` per photo |
| [`web/src/gen/mission.ts`](web/src/gen/mission.ts), [`onDeviceWriter.ts`](web/src/gen/onDeviceWriter.ts) | Mission writing | Server prompt template [`fetch-mission-v1-2-0`](prompts/fetch-mission-v1-2-0.prompt); offline `ONLY_ON_DEVICE` |
| [`web/src/gen/voice.ts`](web/src/gen/voice.ts) | Voices | Gemini TTS, multi-speaker |
| [`android/.../ai/Models.kt`](android/app/src/main/java/com/fetch/app/ai/Models.kt), [`game/FrameChecker.kt`](android/app/src/main/java/com/fetch/app/game/FrameChecker.kt) | Frame check, tie-break, model download | from the policy (`OnDeviceConfig(mode)`) |
| [`android/.../ai/NameObject.kt`](android/app/src/main/java/com/fetch/app/ai/NameObject.kt), [`Debrief.kt`](android/app/src/main/java/com/fetch/app/ai/Debrief.kt), [`coop/Speak.kt`](android/app/src/main/java/com/fetch/app/coop/Speak.kt) | Point and learn, debrief, co-op speaking | from the policy |
| [`android/.../ai/LiveTalk.kt`](android/app/src/main/java/com/fetch/app/ai/LiveTalk.kt) | Speaking practice, live | Gemini Live API (`liveModel`, `startAudioConversation` with a function-call handler) |
| [`android/.../ai/Transcribe.kt`](android/app/src/main/java/com/fetch/app/ai/Transcribe.kt), [`Models.kt`](android/app/src/main/java/com/fetch/app/ai/Models.kt) | Voice to text, double-check | Server prompt templates (`templateGenerativeModel`) |

While you play, an **engine bar** shows the policy's current choice and reason, where the last call actually ran (the SDK's `inferenceSource`), the bytes that left the device, and a banner on every device ⇄ cloud handoff ([`EngineBar.tsx`](web/src/ui/EngineBar.tsx), [`EngineBar.kt`](android/app/src/main/java/com/fetch/app/ui/EngineBar.kt)).

Every call goes through one router per platform ([`router.ts`](web/src/ai/router.ts), [`Router.kt`](android/app/src/main/java/com/fetch/app/ai/Router.kt))
that records the stage, where it actually ran (the SDK's `inferenceSource`), latency and bytes. That feeds the
in-game **How it works** panel, the evals, and one **Firebase Performance Monitoring** trace per call
([`perf.ts`](web/src/ai/perf.ts), [`PerfTraces.kt`](android/app/src/main/java/com/fetch/app/ai/PerfTraces.kt)):
`ai_<stage>` with where it ran, whether the SDK fell back (to the cloud or to the device), the result (ok, quota,
App Check, error) and Gemini Nano's status on that device. Numbers only, never prompts, images or words.

Also used: **App Check** (reCAPTCHA Enterprise on web, reCAPTCHA on Android so sideloaded APKs work, limited-use
tokens), **Anonymous Auth**, **Firestore** (progress sync with offline persistence, co-op rooms, a daily
generation cap enforced by [security rules](firestore.rules)), **Remote Config** (models, cadence, thresholds,
help timings, kill switch, cap, per-stage policy overrides, the on-device speed limit, template IDs, each
character's voice and delivery, the live model and its time limit — [template](remoteconfig.template.json)),
**Server prompt templates** ([`prompts/`](prompts/README.md)), **Performance Monitoring**, **Hosting**.

## Model proposes, code verifies

- **Missions** are checked by a [validator](web/src/mission/validate.ts) before anyone plays them: only objects
  from your approved list, nothing on the deny list (knives, cables, the stove…), furniture is only ever a place
  (never lifted), allowed verbs only, no climbing or leaving the room, camera questions name their objects,
  sentence length and vocabulary fit the level ([word lists](data/lexicon)), no English mixed into the target
  language, and words that are vulgar in some regions (Spanish *coger*) are blocked. Errors go back to the
  model for up to two rewrites; after that you get a safe gesture-only mission.
- **Frame checks** must return valid JSON; invalid output counts as "not done". A step passes only when **2 of
  the last 3** confident checks agree, and the final step gets one cloud confirmation. If the on-device model
  gives unusable answers three times in a row, checks move to the cloud and the screen says so.
- **Voices** are generated in one take per mission and cut into clips in code; each clip's length is checked
  against its text, and anything that fails falls back to the device's own voice.
- **Co-op speech** passes only with enough of the right words, even if the model says "close enough".
- **Speaking practice:** Frau Weber's tool calls only tick a topic if it's one of the seven known ones; words are
  cleaned and capped, her closing tip is length- and link-checked, and an interview answer can't count from
  silence. Her instructions forbid asking for real addresses, numbers or documents, and you're told you can invent
  your answers.
- **Hints, debriefs and suggested sentences** must be in the target language, at your level, and must not give the
  answer away. **Point and learn** refuses anything on the deny list and checks the word, the command and the
  camera question.

## Results

All numbers come from scripts in [`/eval`](eval); each links to its raw output.

| What | Result | Source |
|---|---|---|
| Missions passing every check, first try | **70%** of 27 (Spanish 89%, German 78%, French 44%) | [`eval:validator`](eval/validator-stats.eval.ts) → [results](eval/results/validator-stats-2026-11-20T14-21-46-082Z.json) |
| Missions passing within 3 attempts | **100%** of 27 (0 safe fallbacks); median template call 8.4 s | same |
| Most common rejection | Moving furniture (7), camera question missing its object (3) | same |
| Per 15-min session, cloud-only design | 600 frames, ~21 MB of camera data off the device, ~$0.126 | [`session-cost.mjs`](eval/session-cost.mjs) → [results](eval/results/session-cost-2026-11-20.json) |
| Per 15-min session, Fetch on-device | 1 frame (~36 KB), ~$0.005 | same (prices: Gemini API pricing page, 2026-11-20) |
| Cloud frame-check latency (developer's laptop and home connection) | median ~10 s (2.1–20 s, n=10) | [`web-latency.mjs`](eval/web-latency.mjs) → [results](eval/results/web-latency-2026-11-19T13-48-21-344Z.json) |
| On-device frame check, CPU-only laptop (Chrome 158, Gemini Nano 4 flag, i7-6500U, 16 GB, no GPU) | **31.6 s** full answer, **22.7 s** short answer, 8.9 s text-only; image size barely matters (n=1 each). In-game checks: 47 s and 65 s. Too slow for live play, hence the speed-aware policy; slow devices now ask for the short answer | [speed lab](web/src/ui/SpeedLab.tsx) → [results](eval/results/speedlab-2026-11-21.json) |
| Live speaking practice end to end (Gemini Live API with Fetch's instruction and tools; a synthetic learner's German answers, made with TTS, streamed as the microphone) | **7 of 7** topics reported through verified tool calls, plus the closing tip, in 2 of 2 runs | [`live-rehearsal.mjs`](eval/live-rehearsal.mjs) → [results](eval/results/live-rehearsal-2026-11-24T12-05-38-946Z.json) |
| On-device vs cloud accuracy on labelled frames | **TBD** (shared runs from the in-app benchmark) | [`#/bench`](web/src/ui/Bench.tsx) → [`bench-report.mjs`](eval/bench-report.mjs) |
| Small learner trial (n≈5) | **TBD** | [`docs/TRIAL.md`](docs/TRIAL.md), [`trial-analysis.mjs`](eval/trial-analysis.mjs) |

The 10-second cloud check is the strongest argument for on-device: watching someone act out a sentence needs a
check every second or two, not every ten.

Tests ([`tests/`](tests/README.md); one command: `npm run test:all`): 217 web unit tests, including property-based
fuzzing and golden tests on real model replies; 35 Android unit tests (the Kotlin policy is checked against the same
1,440 cases); 18 Firestore security-rule tests; and 11 Playwright end-to-end tests (demo mission, creating a
mission, help ladder, offline, record-then-replay, private camera mode with no frame reaching the cloud, speaking
on the device and through Gemini, point and learn, the benchmark, and two-player co-op on the emulator), all in
[CI](.github/workflows/ci.yml). The decision code has a 90% coverage floor.

## Platforms

| | Web (Chrome) | Android |
|---|---|---|
| Solo missions, help ladder, scorecard | ✓ | ✓ |
| Hybrid policy (identical decisions) | ✓ | ✓ |
| Private camera mode, receipt, debrief, point and learn | ✓ | ✓ |
| Say what you did, on-device hints | ✓ | ✓ |
| Hands-free voice commands, captions from the start | ✓ | ✓ (text size and contrast follow the phone) |
| Speaking practice with Frau Weber | ✓ one question at a time, answers judged on the device | ✓ live conversation (Gemini Live API) |
| Speed lab, benchmark | ✓ | — |
| Create a mission from your room | ✓ | — (play web-created missions on web) |
| Co-op Relay (web ↔ Android) | ✓ | ✓ |
| Frame checks on-device | Gemini Nano in Chrome | Gemini Nano via AICore |
| Offline after one visit | ✓ (installable PWA) | ✓ (voices bundled) |
| Progress + spaced repetition | ✓ (synced) | ✓ (local) |

## Run it locally

```bash
npm install
npm run dev                 # web app at http://localhost:5173
npm test                    # unit tests
npm run e2e -w web          # end-to-end (Playwright, stubbed model replies)
npm run test:rules          # Firestore rules on the emulator (needs Java 21+)
```

A local App Check debug token goes in `web/.env.local` (see [`web/.env.example`](web/.env.example)); register it in
the Firebase console under App Check.

Android: open `android/` in Android Studio, or `./gradlew :app:assembleDebug` (JDK 21, Android SDK platform 37.2).

## Honest limits

- **On-device AI is slow on our hardware.** Gemini Nano 4 ran for real in Chrome on the developer's CPU-only
  laptop (frame checks and hints), but took 47–65 s per frame check, so live checks there go to the cloud. The
  developer's phone can't run Nano, and Firebase Test Lab phones report it unavailable
  ([details](eval/results/testlab-2026-11-20)). On-device accuracy is TBD.
- **The live conversation is Android-only.** The Live API needs the App Check token as an HTTP header; the web
  SDK opens its WebSocket without it, so with App Check enforced the browser can't connect (we tested both). The
  web app runs the same interview one question at a time instead. The live model is a preview model, and the
  conversation has only been tested with a synthetic learner voice, not with people.
- **Frame checks can be fooled** — by a photo of keys in a shoe, for example. The 2-of-3 vote stops single
  lucky frames, not determined cheating.
- **Cloud mode is slow** (~10 s per check) and the free tier limits voices to about 10 requests per model per
  day; when they run out, the device's own voice is used.
- **French and German** missions are generated and validated but haven't been reviewed by native speakers.
- **Speech:** on-device recognition needs Chrome's language pack; without it, a short recording goes to Gemini
  through Firebase AI Logic. On Android, co-op speech uses the phone's own recognizer.
- **Developer tooling:** [`split_takes.py`](web/scripts/split_takes.py) uses the open-source Whisper model on the
  developer's machine to check the pre-made demo voice clips. It is not part of the app.
- **Missions are 5–8 steps**, not longer, to keep a first game under 3 minutes and within free quotas.
- **Small trial** (n≈5, when run) can describe, not prove.

## Built during the hackathon

Started from an empty folder on 19 Nov 2026; no pre-existing code ([docs/PRIOR_WORK.md](docs/PRIOR_WORK.md)). The
commit history shows the work as it happened. Coding agents were used.

Licensed under [Apache-2.0](LICENSE). Third-party data and assets: [docs/ATTRIBUTION.md](docs/ATTRIBUTION.md).
