import { expect, test } from "@playwright/test";
import mission from "../../shared/missions/demo-heist-es.json" with { type: "json" };

/**
 * "Say what you did" in a browser with no speech recognizer: the answer is recorded (Chrome's fake
 * microphone) and Gemini transcribes it through Firebase AI Logic, never a third-party speech service.
 * The AI replies are stubbed at the network layer; the recording, WAV encoding and request are real.
 */
const json = (body: unknown) => ({ contentType: "application/json", body: JSON.stringify(body) });
test.use({ permissions: ["camera", "microphone"] });

test("without an on-device recognizer, Gemini transcribes the recording via Firebase AI Logic", async ({ page }) => {
  const heard = [mission.steps[2]!.line, mission.steps[4]!.line];
  let transcriptions = 0;
  const audioMime: string[] = [];
  await page.addInitScript(() => {
    localStorage.setItem(
      "fetch.progress.v1",
      JSON.stringify({ settings: { onboarded: true, language: "es", level: "A1", voiceRate: 1, proofFrames: true }, vocab: {}, playDays: [], history: [] }),
    );
    for (const name of ["SpeechRecognition", "webkitSpeechRecognition"]) Object.defineProperty(window, name, { value: undefined, configurable: true });
  });
  await page.route(/firebaseappcheck\.googleapis\.com/, (r) => r.fulfill(json({ token: "e2e", ttl: "3600s" })));
  await page.route("https://firebasevertexai.googleapis.com/**", (r) => {
    const body = r.request().postData() ?? "";
    const url = r.request().url();
    let text = JSON.stringify({ done: true, confidence: 0.95, seen: "test frame", problem: "" });
    // Transcription goes through the server prompt template (inputs carry the WAV and its MIME type).
    if (url.includes("fetch-transcribe") && url.includes(":templateGenerateContent")) {
      audioMime.push(/"mimeType":"([^"]+)"/.exec(body)?.[1] ?? "");
      text = JSON.stringify({ text: heard[transcriptions++] ?? "" });
    }
    return r.fulfill(json({ candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason: "STOP" }] }));
  });
  await page.route("https://identitytoolkit.googleapis.com/**", (r) => r.abort());

  await page.goto("/");
  await page.getByRole("button", { name: "Play the demo mission" }).click();

  const dialog = page.getByRole("dialog", { name: "Say what you did" });
  for (let i = 0; i < 2; i++) {
    await expect(dialog).toBeVisible({ timeout: 120_000 });
    await expect(dialog.getByText("SPEECH: GEMINI, CLOUD")).toBeVisible();
    await dialog.getByRole("button", { name: /Answer/ }).click();
    await expect(dialog.getByText(/Recording/)).toBeVisible();
    await page.waitForTimeout(1200);
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(dialog.getByText("✓ That's what you did!")).toBeVisible({ timeout: 20_000 });
    await dialog.getByRole("button", { name: "Continue" }).click();
  }

  await expect(page.getByRole("heading", { name: "Misión cumplida." })).toBeVisible({ timeout: 120_000 });
  expect(transcriptions).toBe(2);
  expect(audioMime).toEqual(["audio/wav", "audio/wav"]);
  const row = page.getByRole("region", { name: "What left your device" }).getByRole("row", { name: /transcribed by Gemini/ });
  await expect(row.getByRole("cell").nth(2)).toHaveText("2");
});
