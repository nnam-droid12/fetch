import { expect, test } from "@playwright/test";

/** The on-device benchmark page: four objects, labelled by the person, checked by each engine. */
const json = (body: unknown) => ({ contentType: "application/json", body: JSON.stringify(body) });

test("the benchmark labels four frames and reports accuracy per engine", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem("fetch.progress.v1", JSON.stringify({ settings: { onboarded: true, language: "es", level: "A1", voiceRate: 1, proofFrames: true }, vocab: {}, playDays: [], history: [] })),
  );
  await page.route(/firebaseappcheck\.googleapis\.com/, (r) => r.fulfill(json({ token: "e2e", ttl: "3600s" })));
  // The cloud model answers "yes" only when asked about a cup (the stub can't see).
  await page.route("https://firebasevertexai.googleapis.com/**", (r) => {
    const done = (r.request().postData() ?? "").includes("holding up a cup?");
    return r.fulfill(json({ candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify({ done, confidence: 0.9, seen: "x", problem: "" }) }] }, finishReason: "STOP" }] }));
  });
  await page.route("https://identitytoolkit.googleapis.com/**", (r) => r.abort());

  await page.goto("/#/bench");
  for (const o of ["cup", "book", "shoe", "pen"]) {
    await page.getByRole("button", { name: `I'm holding a ${o} — Ready` }).click();
  }
  const cloud = page.getByRole("row", { name: /Gemini \(cloud\)/ });
  await expect(cloud).toBeVisible({ timeout: 60_000 });
  // cup: yes ✓, book: no ✓ | book: yes ✗, shoe: no ✓ | shoe: yes ✗, pen: no ✓ | pen: yes ✗, cup: no ✗ (said done) → 4/8, 1 false done
  await expect(cloud.getByRole("cell").nth(1)).toHaveText("4/8 (50%)");
  await expect(cloud.getByRole("cell").nth(2)).toHaveText("1");
  await expect(page.getByRole("button", { name: /Share these numbers/ })).toBeVisible();
});
