import { expect, test } from "@playwright/test";

/**
 * Point and learn: the player holds something up, the model names it in Spanish and gives a command, the
 * camera checker verifies it, and the word joins the review list. AI replies stubbed at the network layer.
 */
const json = (body: unknown) => ({ contentType: "application/json", body: JSON.stringify(body) });
const CUP = { object_en: "cup", word: "la taza", command: "Levanta la taza.", command_en: "Lift the cup.", visual_check: "Is the person lifting a cup?", confidence: 0.9 };

test("hold up an object, hear its name, do the command, and the word is saved", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "fetch.progress.v1",
      JSON.stringify({ settings: { onboarded: true, language: "es", level: "A1", voiceRate: 1, proofFrames: true }, vocab: {}, playDays: [], history: [] }),
    ),
  );
  await page.route(/firebaseappcheck\.googleapis\.com/, (r) => r.fulfill(json({ token: "e2e", ttl: "3600s" })));
  await page.route("https://firebasevertexai.googleapis.com/**", (r) => {
    const naming = (r.request().postData() ?? "").includes("holding up or pointing at");
    const text = naming ? JSON.stringify(CUP) : JSON.stringify({ done: true, confidence: 0.95, seen: "a cup held up", problem: "" });
    return r.fulfill(json({ candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason: "STOP" }] }));
  });
  await page.route("https://identitytoolkit.googleapis.com/**", (r) => r.abort());

  await page.goto("/");
  await page.getByRole("button", { name: "Point and learn", exact: true }).click();
  await page.getByRole("button", { name: "What's this?" }).click();
  await expect(page.getByText("la taza", { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Levanta la taza\./)).toBeVisible();
  await expect(page.getByText("✓ ¡Perfecto!")).toBeVisible({ timeout: 60_000 });

  await page.getByRole("button", { name: "Leave point and learn" }).click();
  await page.getByRole("button", { name: /day streak/ }).click();
  await expect(page.locator(".vocab tbody tr").filter({ hasText: "taza" })).toHaveCount(1);
});
