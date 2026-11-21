import { expect, test } from "@playwright/test";

/** Help ladder through the real UI: a stuck player gets the slow line, then the words; the word counts as shaky. */
test("a stuck player climbs the help ladder and the word is recorded as shaky", async ({ page }) => {
  let wordsShown = false;
  await page.route("https://identitytoolkit.googleapis.com/**", (r) => r.abort());
  await page.route(/firebaseappcheck.googleapis.com/, (r) =>
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ token: "e2e", ttl: "3600s" }) }),
  );
  await page.route("https://firebasevertexai.googleapis.com/**", (r) => {
    const done = wordsShown; // step 1 stays "not yet" until the player asks for help
    const text = JSON.stringify({ done, confidence: 0.95, seen: "a room", problem: done ? "" : "no hand is visible" });
    return r.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason: "STOP" }] }),
    });
  });
  await page.addInitScript(() =>
    localStorage.setItem(
      "fetch.progress.v1",
      JSON.stringify({ settings: { onboarded: true, language: "es", level: "A1", voiceRate: 1, proofFrames: true }, vocab: {}, playDays: [], history: [] }),
    ),
  );

  // Speaking practice ("Say what you did") is tested in speak-back.spec.ts; skip it here.

  await page.addLocatorHandler(page.getByRole("dialog", { name: "Say what you did" }), (d) => d.getByRole("button", { name: "Skip" }).click());

  await page.goto("/");
  await page.getByRole("button", { name: "Play the demo mission" }).click();
  await expect(page.getByText("Not yet — no hand is visible")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("That was the slow version")).toBeVisible({ timeout: 30_000 }); // rung 1 at ~12 s
  await page.getByRole("button", { name: /Show words/ }).click({ timeout: 30_000 }); // rung 2 at ~25 s
  wordsShown = true;
  await expect(page.getByText("“Hola, agente. Muestra tu mano a la cámara.”")).toBeVisible();

  await expect(page.getByRole("heading", { name: "Misión cumplida." })).toBeVisible({ timeout: 150_000 });
  await expect(page.locator(".words.shaky li", { hasText: "mano" })).toBeVisible();
  await expect(page.getByText(/13\/15 points/)).toBeVisible(); // 1 (shaky) + 4 × 3 (proven)
});
