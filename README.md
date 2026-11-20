# Fetch

**Learn a language by doing what the voices tell you.** A character speaks to you in the language you're
learning. You do what they said, with real things in your room. The camera, checked by an AI model on your own
device, confirms you understood.

Built for #BuildHybridAI 2026 with Firebase AI Logic hybrid inference, on **web (Chrome)** and **Android**.

<!-- Hero GIF: the keys-in-the-shoe moment (added with the demo video). -->

## Try it in 2 minutes

- **Web:** https://fetch-hybrid-2026.web.app — open in Chrome, answer three onboarding screens, tap
  **Play the demo mission** (Spanish, about 3 minutes; have a cup, a book, a table, keys and a shoe nearby).
- **Android:** download the APK from [Releases](https://github.com/nnam-droid12/fetch/releases), open it, allow
  "Install unknown apps", then the camera. Android 8.0+.

| Mode | Where | What happens |
|---|---|---|
| **Live (on-device)** | Chrome desktop 139+ with Gemini Nano available, or an Android phone with AICore | Frame checks run on the device. Badge: ON-DEVICE. |
| **Cloud** | Any other modern browser or phone | Same game; single still frames are checked by Gemini in the cloud, one at a time. Badge: CLOUD. |
| **Replay** | Any browser, no camera | A recorded real session played through the real game logic. Badge and banner: REPLAY. *(Recording: TBD)* |

The home screen says which mode your device gets, and starts the on-device model download when you begin.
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

**Who it's for:** adult beginners to lower-intermediate learners (A1–B1), especially people who have moved to
a new country or are preparing for a language certificate. Sources and caveats: [docs/PROBLEM.md](docs/PROBLEM.md).

## How it works

1. **Set the stage.** Take 1–5 photos of your room (or play the built-in demo). Gemini lists the safe, everyday
   objects; you untick anything you don't want used.
2. **Get a mission.** Pick a story (*The Heist*, *Kitchen Rush*, *Market Day*), a language (Spanish, French,
   German) and a level. Gemini writes a short mission around *your* objects and voices every line.
3. **Listen.** A character gives you an order. No subtitles at first — it's a listening game.
4. **Do it.** Put the keys in the shoe. Lift the cup. The camera is checked until two of the last three checks agree.
5. **Proven.** "¡Perfecto!", the next character comes in, and every word you acted out goes into spaced repetition.

Stuck? After about 12 s you hear a slower version, after 25 s you can show the words, after 40 s the English.
**Relay** (co-op) lets two people on any mix of phones and laptops take turns saying an order out loud and acting it out.

<img src="docs/images/android-home-galaxy-s24.png" alt="Fetch on a Galaxy S24 (Firebase Test Lab)" width="260">

## Hybrid architecture

Everything creative and expensive happens **once, in the cloud**: listing your objects, writing the mission,
voicing it. Everything continuous and private happens **on the device**: watching the camera, check after check,
for the whole mission. Then the cloud is only a fallback and a tie-breaker.

| Stage | Where | Inference mode | Why |
|---|---|---|---|
| Room inventory from photos | Cloud | `ONLY_IN_CLOUD` | Multi-image understanding; runs once per room. |
| Mission writing (structured JSON) | Cloud, **server prompt template** | template | Long, creative output; prompt tuned without app releases. |
| Voicing every line (normal + slow) | Cloud, Gemini TTS | TTS | Directed, two-character voices; cached so play works offline. |
| **Frame check** ("Are there keys inside a shoe?") | **On-device**, cloud fallback | `PREFER_ON_DEVICE` | Every 1.5 s for minutes: free, private, offline, fast. |
| Final-step confirmation | Cloud | `ONLY_IN_CLOUD` | One frame confirms the last step when the on-device vote passed. |
| Co-op speaking check | On-device, cloud fallback | `PREFER_ON_DEVICE` (text only) | Short text judgement; fits text-only on-device models. |

```mermaid
flowchart LR
  P[Room photos] -->|once| I[Gemini: inventory<br/>ONLY_IN_CLOUD]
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

### Where Firebase AI Logic is called

| Call site | Stage | Mode |
|---|---|---|
| [`web/src/ai/models.ts`](web/src/ai/models.ts), [`game/useFrameChecker.ts`](web/src/game/useFrameChecker.ts) | Frame check, tie-break | `PREFER_ON_DEVICE`, `ONLY_IN_CLOUD` |
| [`web/src/gen/inventory.ts`](web/src/gen/inventory.ts) | Room inventory | `ONLY_IN_CLOUD` |
| [`web/src/gen/mission.ts`](web/src/gen/mission.ts) | Mission writing | Server prompt template [`fetch-mission-v1-1-0`](prompts/fetch-mission-v1-1-0.prompt) |
| [`web/src/gen/voice.ts`](web/src/gen/voice.ts) | Voices | Gemini TTS, multi-speaker |
| [`web/src/coop/speakCheck.ts`](web/src/coop/speakCheck.ts) | Co-op speaking check | `PREFER_ON_DEVICE` |
| [`android/.../ai/Models.kt`](android/app/src/main/java/com/fetch/app/ai/Models.kt), [`game/FrameChecker.kt`](android/app/src/main/java/com/fetch/app/game/FrameChecker.kt) | Frame check, tie-break, model download | `OnDeviceConfig(PREFER_ON_DEVICE)`, `ONLY_IN_CLOUD` |
| [`android/.../coop/Speak.kt`](android/app/src/main/java/com/fetch/app/coop/Speak.kt) | Co-op speaking check | `PREFER_ON_DEVICE` |

Every call goes through one router per platform ([`router.ts`](web/src/ai/router.ts), [`Router.kt`](android/app/src/main/java/com/fetch/app/ai/Router.kt))
that records the stage, where it actually ran (the SDK's `inferenceSource`), latency and bytes. That feeds the
in-game **How it works** panel and the evals.

Also used: **App Check** (reCAPTCHA Enterprise on web, reCAPTCHA on Android so sideloaded APKs work, limited-use
tokens), **Anonymous Auth**, **Firestore** (progress sync with offline persistence, co-op rooms, a daily
generation cap enforced by [security rules](firestore.rules)), **Remote Config** (models, cadence, thresholds,
help timings, kill switch, cap — [template](remoteconfig.template.json)), **Hosting**.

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

## Results

All numbers come from scripts in [`/eval`](eval); each links to its raw output.

| What | Result | Source |
|---|---|---|
| Missions passing every check, first try | **70%** of 27 (Spanish 89%, German 78%, French 44%) | [`eval:validator`](eval/validator-stats.eval.ts) → [results](eval/results/validator-stats-2026-11-20T14-21-46-082Z.json) |
| Missions passing within 3 attempts | **100%** of 27 (0 safe fallbacks); median template call 8.4 s | same |
| Most common rejection | Moving furniture (7), camera question missing its object (3) | same |
| Per 15-min session, cloud-only design | 600 frames, ~21 MB of camera data off the device, ~$0.126 | [`session-cost.mjs`](eval/session-cost.mjs) → [results](eval/results/session-cost-2026-11-20.json) |
| Per 15-min session, Fetch on-device | 1 frame (~36 KB), ~$0.005 | same (prices: Gemini API pricing page, 2026-11-20) |
| Cloud frame-check latency (laptop, Lagos) | median ~10 s (2.1–20 s, n=10) | [`web-latency.mjs`](eval/web-latency.mjs) → [results](eval/results/web-latency-2026-11-19T13-48-21-344Z.json) |
| On-device frame-check latency and accuracy | **TBD** — see limits | [`eval:accuracy`](eval/frame-accuracy.eval.ts), [Test Lab probe](eval/results/testlab-2026-11-20) |
| Small learner trial (n≈5) | **TBD** | [`docs/TRIAL.md`](docs/TRIAL.md), [`trial-analysis.mjs`](eval/trial-analysis.mjs) |

The 10-second cloud check is the strongest argument for on-device: watching someone act out a sentence needs a
check every second or two, not every ten.

Tests: 90 web unit tests, 23 Android unit tests, 15 Firestore security-rule tests (emulator), and 6 Playwright
end-to-end tests — the demo mission, creating a mission, the help ladder, offline play, record-then-replay, and a
two-player co-op game on the Firestore emulator — all in [CI](.github/workflows/ci.yml).

## Platforms

| | Web (Chrome) | Android |
|---|---|---|
| Solo missions, help ladder, scorecard | ✓ | ✓ |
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

- **On-device AI hasn't run on real hardware yet.** The developer's laptop and phone can't run Gemini Nano, and
  Firebase Test Lab's Pixel 9 Pro and Galaxy S24 report it unavailable (lab phones have account sync off, so
  AICore is never configured — [details](eval/results/testlab-2026-11-20)). The on-device path is built and
  tested with stubs; real on-device latency and accuracy are TBD.
- **Frame checks can be fooled** — by a photo of keys in a shoe, for example. The 2-of-3 vote stops single
  lucky frames, not determined cheating.
- **Cloud mode is slow** (~10 s per check) and the free tier limits voices to about 10 requests per model per
  day; when they run out, the device's own voice is used.
- **French and German** missions are generated and validated but haven't been reviewed by native speakers.
- **Speech recognition in Chrome** may send audio to Google's speech service; Fetch only uses the text.
- **Missions are 5–8 steps**, not longer, to keep a first game under 3 minutes and within free quotas.
- **Small trial** (n≈5, when run) can describe, not prove.

## Built during the hackathon

Started from an empty folder on 19 Nov 2026; no pre-existing code ([docs/PRIOR_WORK.md](docs/PRIOR_WORK.md)). The
commit history shows the work as it happened. Coding agents were used.

Licensed under [Apache-2.0](LICENSE). Third-party data and assets: [docs/ATTRIBUTION.md](docs/ATTRIBUTION.md).
