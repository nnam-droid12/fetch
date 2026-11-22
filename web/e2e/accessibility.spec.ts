import { expect, test } from "@playwright/test";
import mission from "../../shared/missions/demo-heist-es.json" with { type: "json" };

/**
 * Accessibility: hands-free voice commands (recognised on the device), captions from the start, text size
 * and contrast. Speech recognition is faked as Chrome's on-device recognizer; the camera checks always say
 * "not yet", so only the voice can move the game on.
 */
const json = (body: unknown) => ({ contentType: "application/json", body: JSON.stringify(body) });
const NOT_YET = JSON.stringify({ done: false, confidence: 0.9, seen: "a room", problem: "nothing in the hand" });

test("hands-free commands, captions and display settings", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "fetch.progress.v1",
      JSON.stringify({
        settings: { onboarded: true, language: "es", level: "A1", voiceRate: 1, proofFrames: true, speakBack: false, handsFree: true, captionsAlways: true, textSize: "large", highContrast: true },
        vocab: {},
        playDays: [],
        history: [],
      }),
    );
    const w = window as unknown as { __say: (t: string) => void; __local: boolean[] };
    const live: { onresult: ((e: unknown) => void) | null }[] = [];
    w.__local = [];
    w.__say = (t) => live.at(-1)?.onresult?.({ resultIndex: 0, results: [{ 0: { transcript: t }, isFinal: true, length: 1 }] });
    class FakeRecognition {
      static available = async () => "available";
      lang = "es-ES";
      processLocally = false;
      continuous = false;
      interimResults = false;
      maxAlternatives = 1;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        w.__local.push(this.processLocally);
        live.push(this);
      }
      stop() {}
    }
    for (const name of ["SpeechRecognition", "webkitSpeechRecognition"]) {
      Object.defineProperty(window, name, { value: FakeRecognition, configurable: true, writable: true });
    }
  });
  await page.route(/firebaseappcheck\.googleapis\.com/, (r) => r.fulfill(json({ token: "e2e", ttl: "3600s" })));
  await page.route("https://firebasevertexai.googleapis.com/**", (r) =>
    r.fulfill(json({ candidates: [{ content: { role: "model", parts: [{ text: NOT_YET }] }, finishReason: "STOP" }] })),
  );
  await page.route("https://identitytoolkit.googleapis.com/**", (r) => r.abort());

  await page.goto("/");
  // Display settings apply to the whole page.
  await expect(page.locator("html")).toHaveAttribute("data-text", "large");
  await expect(page.locator("html")).toHaveAttribute("data-contrast", "high");

  await page.getByRole("button", { name: "Play the demo mission" }).click();
  // Captions from the start (no penalty), and hands-free listening on the device.
  await expect(page.getByText(`“${mission.steps[0]!.line}”`)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/Hands-free · Say "again"/)).toBeVisible({ timeout: 20_000 });
  expect(await page.evaluate(() => (window as unknown as { __local: boolean[] }).__local.every(Boolean))).toBe(true);

  await page.evaluate(() => (window as unknown as { __say: (t: string) => void }).__say("otra vez"));
  await expect(page.getByText("Heard: again")).toBeVisible();

  // Skip only works once the skip button would be offered (after the slow version, ~12 s)…
  await page.evaluate(() => (window as unknown as { __say: (t: string) => void }).__say("saltar"));
  await expect(page.getByText("Skip unlocks after a few seconds")).toBeVisible();
  await expect(page.getByRole("button", { name: /I don't have this — skip/ })).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => (window as unknown as { __say: (t: string) => void }).__say("saltar"));
  // …and then moves the game on by voice alone (the camera never said "done").
  await expect(page.getByRole("list", { name: "Step 2 of 5" })).toBeVisible({ timeout: 30_000 });
});
