# Tests

One command runs every suite:

```bash
npm ci
npm run test:all      # everything (needs Java 21 for the emulators, Playwright Chromium, Android SDK)
npm run test:quick    # unit + property + golden tests, typecheck, lint (about 30 s, no setup)
```

No suite calls a real model or needs an account. Model replies are stubbed or replayed from recorded output, and Firebase runs in the local Emulator Suite. CI runs all of them on every push (`.github/workflows/ci.yml`).

## What is tested

| Suite | Where | What it proves |
|---|---|---|
| Unit | `web/src/**/*.test.ts` | Each module on its own: frame-check parser, 2-of-3 vote, cadence, help ladder, mission validator, level checks, hybrid policy, router logging, prompt renderer, mission generation loop (template, on-device and fallback writers), voice splitter, replay, spaced repetition, co-op speaking check, on-device coach. |
| Property (fuzz) | `tests/fuzz/` | Invariants over thousands of random inputs ([fast-check](https://fast-check.dev)): model-output parsers never throw and treat anything malformed as "not done"; one lucky frame can never pass a step; flip-flopping votes always go to a cloud tie-break; a mutated mission with a denied object, an unknown object, a disallowed verb or a forbidden action is always rejected; English hints are never accepted; help and spaced-repetition rules hold for any sequence. |
| Golden | `tests/golden/` | Real replies from the deployed mission template (`fixtures/`, captured with `EVAL_GOLDEN=1 npm run eval:validator`) are replayed offline through today's repair + validator and must get the same verdict. Every accepted real mission must obey the hard safety rules. |
| Hybrid policy | `web/src/ai/policy.test.ts` | All 80 combinations of connectivity × on-device model state × distrust × cloud quota, for every stage: never calls the cloud when offline or out of quota, never uses the device unless its model is ready and trusted, always gives a reason. |
| Firestore rules | `web/rules/` | Security rules in the emulator: per-user data, the rules-enforced daily generation cap, co-op room membership and turn order. |
| End to end | `web/e2e/` | The real app in Chromium with model replies stubbed: onboarding and the demo mission, creating a mission from room photos, the help ladder, offline play after one visit, Replay mode (no model calls), and a two-player co-op game under the Auth + Firestore emulators. |
| Android | `android/app/src/test/` | Kotlin versions of the vote, frame-check parser, help ladder, spaced repetition, speaking check and Remote Config defaults (kept in sync with web by a test). |

## Coverage

`npm run test:coverage -w web` reports coverage. The code that decides what a model may do and where it runs (policy, parsers, vote, validator, router, coach, speaking check, prompt renderer, mission loop, replay) has an enforced minimum of 90% lines and 80% branches; the build fails below that. Browser and Firebase glue (camera, UI hooks, `firebase.ts`) is exercised by the end-to-end suites instead.

## After changing a validator rule

The golden tests will show which real model replies now get a different verdict. If the change is intended:

```bash
UPDATE_GOLDEN=1 npm test -w web -- golden
git diff tests/golden/fixtures   # review every changed verdict before committing
```
