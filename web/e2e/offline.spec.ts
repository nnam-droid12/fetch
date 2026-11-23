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
  const cached = await page.evaluate(async () => (await (await caches.open("fetch-v1")).keys()).map((r) => new URL(r.url).pathname));
  expect(cached).toContain("/missions/demo-heist-es/s1.mp3");
});
