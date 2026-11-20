# Trying Fetch

## Web (fastest)

Open **https://fetch-hybrid-2026.web.app** in Chrome on a laptop or phone.

1. First run: pick a language, tick the sentences you understand, read the camera note.
2. **Play the demo mission** (Spanish, about 3 minutes). Have a cup, a book, a table, keys and a shoe nearby.
3. Or **Create a mission**: take 1–5 photos of your room and Fetch writes and voices a mission around your objects.

Which mode you get depends on your device:

| Device | Frame checks run | Badge |
|---|---|---|
| Chrome desktop with Gemini Nano available (see below) | On the device | ON-DEVICE |
| Any other modern browser | Gemini in the cloud (slower, one frame at a time) | CLOUD |

Gemini Nano in Chrome needs Chrome 139+ on desktop and supported hardware; the app tells you on the home screen
whether this device can run it, and starts the model download when you begin a mission.

The **How it works** button on the play screen shows live counters: on-device checks, cloud calls, latency,
and how many kilobytes of camera images went to the cloud.

## Android

1. Download `fetch-<version>.apk` from the repository's **Releases** page on your Android phone.
2. Open it and allow "Install unknown apps" for your browser when asked.
3. Open Fetch, allow the camera, and play.

On phones with Gemini Nano (AICore — e.g. recent Pixel and Galaxy S models) frame checks run on the device;
the app starts the model download at launch and shows its progress. Other phones use the cloud.

The APK is signed by us and uses App Check with reCAPTCHA, so no setup or debug token is needed.
