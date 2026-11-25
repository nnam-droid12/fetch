import { expect, test } from "@playwright/test";

/** Offline: after one online visit, the installed app shell and the demo's voices load in airplane mode. */
test.use({ serviceWorkers: "allow" });

test("the app and the demo mission's voices load offline after one visit", async ({ page, context }) => {
  await page.route("https://identitytoolkit.googleapis.com/**", (r) => r.abort());
  await page.addInitScript(() =>
    localStorage.setItem(
      "fetch.progress.v1",
      JSON.stringify({ settings: { onboarded: true, language: "es", level: "A1", voiceRate: 1, proofFrames: true }, vocab: {}, playDays: [], history: [] }),
    ),
  );
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload(); // now controlled by the service worker
  // Warm the cache the way a player does: open the demo once (voices preload).
  await page.getByRole("button", { name: "Play the demo mission" }).click();
  await expect(page.getByText("Lola")).toBeVisible();
  await page.waitForTimeout(4000);

  await context.setOffline(true);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Understand what you hear by doing it/ })).toBeVisible();
  await page.getByRole("button", { name: "Play the demo mission" }).click();
  await expect(page.getByText("Lola")).toBeVisible();
  await page.waitForTimeout(3000);
  await expect(page.getByText(/Couldn't play the voice line/)).toHaveCount(0);
  const cached = await page.evaluate(async () => (await (await caches.open("fetch-v2")).keys()).map((r) => new URL(r.url).pathname));
  expect(cached).toContain("/missions/demo-heist-es/s1.mp3");
});

test("one visit saves every built-in voice, so the German A1 practice plays offline without being played online first", async ({ page, context }) => {
  await page.route("https://identitytoolkit.googleapis.com/**", (r) => r.abort());
  await page.addInitScript(() =>
    localStorage.setItem(
      "fetch.progress.v1",
      JSON.stringify({ settings: { onboarded: true, language: "de", level: "A1", voiceRate: 1, proofFrames: true }, vocab: {}, playDays: [], history: [] }),
    ),
  );
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload(); // the offline helper controls pages from the next load on
  // No mission played: just wait for the background save of the built-in voices.
  await expect
    .poll(async () => page.evaluate(async () => (await (await caches.open("fetch-v2")).keys()).map((r) => new URL(r.url).pathname)), { timeout: 60_000 })
    .toEqual(expect.arrayContaining(["/missions/visa-a1-de/s7.mp3", "/missions/visa-a1-de/s4-simple.mp3", "/interview/interview-a1-de/outro.mp3"]));

  await context.setOffline(true);
  await page.goto("/");
  await page.getByRole("button", { name: "Start German A1 practice" }).click();
  await expect(page.getByText("Frau Weber · Your German teacher").first()).toBeVisible();
  await page.waitForTimeout(3000);
  await expect(page.getByText(/Couldn't play the voice line/)).toHaveCount(0);
});
