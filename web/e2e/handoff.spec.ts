import { expect, test } from "@playwright/test";

/**
 * The engine bar makes the on-device / cloud handoff visible. In the test browser the on-device model is a
 * stub that echoes its input, so Fetch distrusts it after three unusable answers and hands camera checks to
 * the cloud (banner); going offline then pauses checks (banner). Cloud replies are stubbed at the network.
 */
const json = (o: unknown) => ({ contentType: "application/json", body: JSON.stringify(o) });

test("the engine bar shows the plan, the SDK-reported result, and each handoff", async ({ page, context }) => {
  await page.route(/firebaseappcheck\.googleapis\.com/, (r) => r.fulfill(json({ token: "e2e", ttl: "3600s" })));
  await page.route("https://firebasevertexai.googleapis.com/**", (r) =>
    r.fulfill(json({ candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify({ done: false, confidence: 0.2, seen: "a table", problem: "no hand yet" }) }] }, finishReason: "STOP" }] })),
  );
  await page.route("https://identitytoolkit.googleapis.com/**", (r) => r.abort());
  await page.addInitScript(() =>
    localStorage.setItem("fetch.progress.v1", JSON.stringify({ settings: { onboarded: true, language: "de", level: "A1", voiceRate: 1, proofFrames: true }, vocab: {}, playDays: [], history: [] })),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Start German A1 practice" }).click();

  const bar = page.getByRole("region", { name: "Where the AI runs" });
  await expect(bar).toBeVisible();
  await expect(bar.getByText("via Firebase AI Logic")).toBeVisible();
  // The cloud takes over once the on-device answers are distrusted, and the bar says so.
  await expect(bar.getByRole("status")).toContainText("Switched to the cloud", { timeout: 90_000 });
  await expect(bar.getByText(/Last check: ONLY_IN_CLOUD → ran in the cloud · .* KB sent/)).toBeVisible({ timeout: 60_000 });

  await context.setOffline(true);
  await expect(bar.getByRole("status")).toContainText("Checks paused", { timeout: 30_000 });
  await expect(bar.getByText("NO MODEL CALL · offline and no on-device model", { exact: false }).first()).toBeVisible();
});

test("cloud unreachable while the browser still says online: Fetch treats it as offline, then hands back", async ({ page }) => {
  await page.route(/firebaseappcheck\.googleapis\.com/, (r) => r.fulfill(json({ token: "e2e", ttl: "3600s" })));
  // Like Wi-Fi off on a laptop with a virtual network adapter: requests fail, navigator.onLine stays true.
  let down = true;
  await page.route("https://firebasevertexai.googleapis.com/**", (r) =>
    down
      ? r.abort("internetdisconnected")
      : r.fulfill(json({ candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify({ done: false, confidence: 0.2, seen: "a table", problem: "no hand yet" }) }] }, finishReason: "STOP" }] })),
  );
  await page.route("https://identitytoolkit.googleapis.com/**", (r) => r.abort());
  await page.addInitScript(() =>
    localStorage.setItem("fetch.progress.v1", JSON.stringify({ settings: { onboarded: true, language: "de", level: "A1", voiceRate: 1, proofFrames: true }, vocab: {}, playDays: [], history: [] })),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Start German A1 practice" }).click();
  const bar = page.getByRole("region", { name: "Where the AI runs" });
  expect(await page.evaluate(() => navigator.onLine)).toBe(true);
  // The test browser's on-device model is a distrusted stub, so with the cloud unreachable checks pause.
  await expect(bar.getByText(/offline/).first()).toBeVisible({ timeout: 90_000 });

  down = false;
  await expect(bar.getByRole("status")).toContainText("Switched to the cloud", { timeout: 30_000 });
});
