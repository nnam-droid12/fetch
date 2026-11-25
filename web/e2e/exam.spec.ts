import { expect, test } from "@playwright/test";
import visa from "../../shared/missions/visa-a1-de.json" with { type: "json" };

/**
 * Exam Ready: German A1, the home screen's main path. Recorded German voices, seven steps, the German
 * scorecard heading and the German words saved for review. Camera checks are stubbed as "done".
 */
const json = (body: unknown) => ({ contentType: "application/json", body: JSON.stringify(body) });

test("a learner practises the German A1 exam mission from the home screen", async ({ page }) => {
  const clips = new Set<string>();
  page.on("response", (r) => {
    const m = /\/missions\/visa-a1-de\/([\w-]+)\.mp3$/.exec(r.url());
    if (m && r.ok()) clips.add(m[1]!);
  });
  await page.addInitScript(() =>
    localStorage.setItem(
      "fetch.progress.v1",
      JSON.stringify({ settings: { onboarded: true, language: "de", level: "A1", voiceRate: 1, proofFrames: true, speakBack: false }, vocab: {}, playDays: [], history: [] }),
    ),
  );
  await page.route(/firebaseappcheck\.googleapis\.com/, (r) => r.fulfill(json({ token: "e2e", ttl: "3600s" })));
  await page.route("https://firebasevertexai.googleapis.com/**", (r) =>
    r.fulfill(json({ candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify({ done: true, confidence: 0.95, seen: "x", problem: "" }) }] }, finishReason: "STOP" }] })),
  );
  await page.route("https://identitytoolkit.googleapis.com/**", (r) => r.abort());

  await page.goto("/");
  // The German A1 course leads the home screen (lesson 1 is next); the extras are still one tap away.
  await expect(page.getByRole("heading", { name: /Understand what you hear by doing it/ })).toBeVisible();
  const card = page.getByRole("region", { name: "German A1 exam practice" });
  await expect(page.getByRole("region", { name: "Your course" }).getByRole("heading", { name: "German A1 · exam practice" })).toBeVisible();
  await expect(card.getByText(/Lesson 1 · Listening/i)).toBeVisible();
  await expect(card.getByText(/a few coins, a pen, a book, a cup and keys/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Point and learn" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Play together" })).toBeVisible();

  await card.getByRole("button", { name: "Start German A1 practice" }).click();
  await expect(page.getByText("Frau Weber · Your German teacher").first()).toBeVisible({ timeout: 30_000 });

  await expect(page.getByRole("heading", { name: "Mission erfüllt." })).toBeVisible({ timeout: 240_000 });
  // Every step's recorded German line was played (no device-voice fallback).
  for (const s of visa.steps) expect(clips.has(s.id)).toBe(true);
  await expect(page.locator(".words li")).toHaveCount(new Set(visa.steps.flatMap((s) => s.new_words)).size);

  await page.getByRole("button", { name: "Home" }).click();
  await page.getByRole("button", { name: /day streak/ }).click();
  await expect(page.locator(".vocab tbody tr").filter({ hasText: "schlüssel" })).toHaveCount(1);
});
