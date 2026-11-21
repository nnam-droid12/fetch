import { expect, test } from "@playwright/test";
import mission from "../../shared/missions/demo-heist-es.json" with { type: "json" };

/**
 * "Say what you did": after steps 3 and 5 of the demo, the character asks what the player did. Speech
 * recognition is faked as an on-device recognizer (Chrome's processLocally) that hears the step's own
 * line; model replies are stubbed. Everything else (asking, judging, scoring, the receipt) is real.
 */
const DONE = JSON.stringify({ done: true, confidence: 0.95, seen: "test frame", problem: "" });
const json = (body: unknown) => ({ contentType: "application/json", body: JSON.stringify(body) });

test("the player says what they did, recognised on the device, and it counts", async ({ page }) => {
  const heard = [mission.steps[2]!.line, mission.steps[4]!.line];
  await page.addInitScript((lines: string[]) => {
    localStorage.setItem(
      "fetch.progress.v1",
      JSON.stringify({ settings: { onboarded: true, language: "es", level: "A1", voiceRate: 1, proofFrames: true }, vocab: {}, playDays: [], history: [] }),
    );
    let n = 0;
    const w = window as unknown as { __processLocally: boolean[] };
    w.__processLocally = [];
    class FakeRecognition {
      static available = async () => "available";
      lang = "es-ES";
      processLocally = false;
      continuous = true;
      interimResults = true;
      maxAlternatives = 1;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        w.__processLocally.push(this.processLocally);
        const line = lines[n++] ?? "";
        // Like desktop Chrome in continuous mode: results arrive, and it ends when stopped.
        setTimeout(() => this.onresult?.({ resultIndex: 0, results: [{ 0: { transcript: line }, isFinal: true, length: 1 }] }), 300);
      }
      stop() {
        setTimeout(() => this.onend?.(), 50);
      }
    }
    for (const name of ["SpeechRecognition", "webkitSpeechRecognition"]) {
      Object.defineProperty(window, name, { value: FakeRecognition, configurable: true, writable: true });
    }
  }, heard);
  await page.route(/firebaseappcheck\.googleapis\.com/, (r) => r.fulfill(json({ token: "e2e", ttl: "3600s" })));
  await page.route("https://firebasevertexai.googleapis.com/**", (r) =>
    r.fulfill(json({ candidates: [{ content: { role: "model", parts: [{ text: DONE }] }, finishReason: "STOP" }] })),
  );
  await page.route("https://identitytoolkit.googleapis.com/**", (r) => r.abort());

  await page.goto("/");
  await page.getByRole("button", { name: "Play the demo mission" }).click();

  const dialog = page.getByRole("dialog", { name: "Say what you did" });
  for (let i = 0; i < 2; i++) {
    await expect(dialog).toBeVisible({ timeout: 120_000 });
    await expect(dialog.getByText("SPEECH: ON THIS DEVICE")).toBeVisible();
    await dialog.getByRole("button", { name: /Answer/ }).click();
    await expect(dialog.getByText(heard[i]!)).toBeVisible();
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(dialog.getByText("✓ That's what you did!")).toBeVisible({ timeout: 20_000 });
    await dialog.getByRole("button", { name: "Continue" }).click();
    await expect(dialog).toBeHidden();
  }

  await expect(page.getByRole("heading", { name: "Misión cumplida." })).toBeVisible({ timeout: 120_000 });
  await expect(page.getByText(/You said what you did\s*2\s*of 2 times/)).toBeVisible();
  // The voice stayed on the device, and the receipt says so.
  expect(await page.evaluate(() => (window as unknown as { __processLocally: boolean[] }).__processLocally)).toEqual([true, true]);
  const voice = page.getByRole("region", { name: "What left your device" }).getByRole("row", { name: /Your voice/ });
  await expect(voice.getByRole("cell").nth(1)).toHaveText("2");
  await expect(voice.getByRole("cell").nth(2)).toHaveText("0");
});
