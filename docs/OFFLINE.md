# Offline check

Automated: `web/e2e/offline.spec.ts` (runs in CI) — after one online visit, the app shell and the demo mission's
voices load with the network off.

By hand, for the video (about 2 minutes):

1. Online, open the hosted app in Chrome and play the demo mission once (or create a mission: its voices are saved
   on the device as an offline pack).
2. Turn on airplane mode (or DevTools → Network → Offline).
3. Reload. The home screen loads; "Saved on this device" lists your missions.
4. Start the demo mission. Voices play; the character card, help ladder and scorecard work.
5. Frame checks: on a device with Gemini Nano they keep running on-device (ON-DEVICE badge, 0 KB sent).
   Without Nano, cloud checks can't run offline — the app shows the check failing rather than pretending.
6. Back online: progress made offline syncs to Firestore (offline persistence).
