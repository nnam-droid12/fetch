# On-device probe on real phones (Firebase Test Lab, 2026-11-20)

Run: `android/app/src/androidTest/.../OnDeviceProbeTest.kt` on a Pixel 9 Pro (API 35) and a Galaxy S24 (API 34).

| Device | On-device model status (Firebase AI Logic) | On-device checks run |
|---|---|---|
| Google Pixel 9 Pro, API 35 | UNAVAILABLE | 0 |
| Samsung Galaxy S24 (SM-S921U), API 34 | UNAVAILABLE | 0 |

Why: AICore is installed on both lab phones, but its configuration is never applied. Logcat shows
`did not write settings for prefix 'aicore/' because sync is disabled` and
`Retried propagating for com.google.android.platform.aicore 5 times without succeeding. Giving up.`
Test Lab phones have account sync disabled, so Gemini Nano is never set up there.
This is a limit of the lab devices, not a measurement of Gemini Nano on these phones.

The app handled it as designed: it reported the model as unavailable and kept frame checks in the cloud.
`*-home.png` are screenshots of the real app on each phone; `*.json` are the raw probe outputs.

Rerun: build `:app:assembleDebug :app:assembleDebugAndroidTest`, then
`gcloud firebase test android run --type instrumentation --app <app apk> --test <test apk> --device model=caiman,version=35 --directories-to-pull /sdcard/Android/data/com.fetch.app/files`.
