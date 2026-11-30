# Trying Fetch

No account, no setup, no debug token: sign-in is anonymous and App Check runs in the background.

## Web (fastest)

Open **https://fetch-hybrid-2026.web.app** in Chrome on a laptop or phone.

1. First run: pick a language, tick the sentences you understand, read the camera note (you can choose **private
   camera mode** here: frames never leave the device).
2. **Start German A1 practice** (about 3 minutes; no German needed). It uses a computer mouse, a pen and a notebook
   on a table; if you don't have one, wait a few seconds and tap **I don't have this — skip**. The Spanish demo
   mission is just below it.
3. **Start speaking practice** (just under the German card): Frau Weber asks the seven questions that open the A1
   speaking test (name, age, country…); answer out loud in German (you can invent the answers). On the web she asks
   one question at a time and each answer is judged on the device when Gemini Nano is ready. In the Android app
   it's a live conversation on the Gemini Live API.
4. **Point and learn**: hold up any everyday object, hear its name, then do the command it gives you.
5. Or **Create a mission**: take 1–5 photos of your room and Fetch writes and voices a mission around your objects
   (tick **Seated** to keep every step within arm's reach).

While you play, the **engine bar** at the top shows where the AI runs right now (ON DEVICE · Gemini Nano or CLOUD · Gemini, via Firebase AI Logic), the inference mode and the reason, the last check as reported by the SDK, and a banner on every handoff. Try turning Wi-Fi off mid-mission to watch it hand over. Open **How it works** (top right while playing) to see every AI feature with its inference mode, the live hybrid
policy decisions and their reasons, and the counters. Every scorecard ends with **What left your device**.

### Getting on-device mode (Gemini Nano 4 in Chrome)

| Device | Camera checks run | Badge |
|---|---|---|
| Chrome desktop with Gemini Nano available | On the device (or in the cloud if Nano is measured too slow here; the app says why) | ON-DEVICE |
| Any other modern browser | Gemini in the cloud | CLOUD |

To turn Gemini Nano on: open `chrome://flags`, search for **Gemma 4 for Built-in AI**, set it to **Enabled**, and
relaunch Chrome. The home screen then says "On-device AI can be downloaded": press **Download** (the model is large;
keep the tab open). It needs a graphics card with more than 4 GB of memory, or 16 GB of RAM and 4+ CPU cores.

Two pages measure it on your computer: **`/#/speed`** times Gemini Nano with different image sizes and answer
lengths, and **`/#/bench`** compares Gemini Nano and the cloud on frames you label by holding up objects (you can
share the numbers anonymously — never images).

## Android

1. On your Android phone, open https://github.com/nnam-droid12/fetch/releases/latest and download the APK (currently `fetch-0.9.5.apk`).
2. Open it and allow "Install unknown apps" for your browser when asked.
3. Open Fetch, allow the camera, and play. Try **Start speaking practice** (a live voice conversation with Frau
   Weber; allow the microphone, headphones help), **Point and learn** and the **Private camera mode** switch on Home.

On phones with Gemini Nano (e.g. recent Pixel and Galaxy models) checks run on the device; the app starts the model
download at launch and shows its progress. Other phones use the cloud. Android uses the same hybrid policy as the
web app (tested to make the same decision in all 1,760 situations).

The APK is signed by us and uses App Check with reCAPTCHA, so no setup or debug token is needed.
