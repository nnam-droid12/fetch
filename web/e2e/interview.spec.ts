import { expect, test } from "@playwright/test";

/**
 * Speaking practice: Frau Weber's recorded questions, spoken answers transcribed by Gemini through the
 * transcription template (no on-device recognizer in headless Chromium), each answer judged by a
 * text model; the checklist fills only from verified verdicts. Model replies are stubbed at the network.
 */
const json = (o: unknown) => ({ contentType: "application/json", body: JSON.stringify(o) });

test("introduce yourself to Frau Weber: answers are transcribed, judged and ticked off", async ({ page }) => {
  const said = ["Ich heiße Anna.", "Ich bin dreißig Jahre alt."];
  let transcriptions = 0;
  let judged = 0;
  await page.addInitScript(() => {
    localStorage.setItem("fetch.progress.v1", JSON.stringify({ settings: { onboarded: true, language: "de", level: "A1", voiceRate: 1, proofFrames: true }, vocab: {}, playDays: [], history: [] }));
    for (const name of ["SpeechRecognition", "webkitSpeechRecognition"]) Object.defineProperty(window, name, { value: undefined, configurable: true });
  });
  await page.route(/firebaseappcheck\.googleapis\.com/, (r) => r.fulfill(json({ token: "e2e", ttl: "3600s" })));
  await page.route("https://firebasevertexai.googleapis.com/**", (r) => {
    const url = r.request().url();
    const body = r.request().postData() ?? "";
    let text: string;
    if (url.includes("fetch-transcribe")) text = JSON.stringify({ text: said[transcriptions++] ?? "" });
    else if (body.includes("was asked")) {
      judged++;
      const prompt = (JSON.parse(body) as { contents: { parts: { text?: string }[] }[] }).contents[0]?.parts.map((p) => p.text ?? "").join(" ") ?? "";
      const heard = /answer: "([^"]*)"/.exec(prompt)?.[1] ?? "";
      text = JSON.stringify({ answered: true, full_sentence: true, words: heard.replace(/[.!?]/g, "").split(" "), better: heard });
    } else text = JSON.stringify({ done: false, confidence: 0.1, seen: "", problem: "" });
    return r.fulfill(json({ candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason: "STOP" }] }));
  });
  await page.route("https://identitytoolkit.googleapis.com/**", (r) => r.abort());

  await page.goto("/");
  await page.getByRole("button", { name: "Start speaking practice" }).click();
  await expect(page.getByRole("heading", { name: "Introduce yourself to Frau Weber." })).toBeVisible();
  await expect(page.getByText("SPEECH: GEMINI, CLOUD")).toBeVisible();
  await page.getByRole("button", { name: "Start speaking practice" }).click();

  const topics = page.getByRole("region", { name: "Topics" });
  for (const answer of said) {
    await page.getByRole("button", { name: /Answer/ }).click({ timeout: 60_000 });
    await page.waitForTimeout(1000);
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByText("✓ A full answer.")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(`“${answer}”`)).toBeVisible();
    await page.getByRole("button", { name: "Next question" }).click();
  }
  await expect(topics.locator("li.done")).toHaveCount(2);
  await expect(topics.getByText("ich · heiße · anna")).toBeVisible();
  // Skip the remaining five questions.
  for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "Skip" }).click({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "2 of 7 questions answered, 2 in full sentences." })).toBeVisible({ timeout: 30_000 });
  expect(transcriptions).toBe(2);
  expect(judged).toBe(2);
});
