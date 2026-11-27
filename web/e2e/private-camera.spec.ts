import { expect, test } from "@playwright/test";
import mission from "../../shared/missions/demo-heist-es.json" with { type: "json" };

/**
 * Private camera mode (ONLY_ON_DEVICE for camera stages): no camera frame may ever reach the cloud. In
 * this browser the on-device model is unusable (headless Chromium's stub), so nothing can check the
 * camera: the player confirms each step themselves, and the receipt shows 0 KB sent.
 */
const json = (body: unknown) => ({ contentType: "application/json", body: JSON.stringify(body) });

test("private camera mode never sends a frame to the cloud", async ({ page }) => {
  let framesToCloud = 0;
  await page.addInitScript(() =>
    localStorage.setItem(
      "fetch.progress.v1",
      JSON.stringify({ settings: { onboarded: true, language: "es", level: "A1", voiceRate: 1, proofFrames: true, privateCamera: true, speakBack: false }, vocab: {}, playDays: [], history: [] }),
    ),
  );
  await page.route(/firebaseappcheck\.googleapis\.com/, (r) => r.fulfill(json({ token: "e2e", ttl: "3600s" })));
  await page.route("https://firebasevertexai.googleapis.com/**", (r) => {
    if (/inlineData|inline_data/.test(r.request().postData() ?? "")) framesToCloud++;
    return r.fulfill(json({ candidates: [{ content: { role: "model", parts: [{ text: '{"done":true,"confidence":0.95,"seen":"x","problem":""}' }] }, finishReason: "STOP" }] }));
  });
  await page.route("https://identitytoolkit.googleapis.com/**", (r) => r.abort());

  await page.goto("/");
  await page.getByRole("button", { name: "Play the demo mission" }).click();

  for (let i = 0; i < mission.steps.length; i++) {
    const confirm = page.getByRole("button", { name: "I did it (not checked)" });
    await expect(confirm).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole("region", { name: "Where the AI runs" }).getByText(/private camera mode/).first()).toBeVisible();
    await confirm.click();
  }

  await expect(page.getByRole("heading", { name: "Misión cumplida." })).toBeVisible({ timeout: 60_000 });
  expect(framesToCloud).toBe(0);
  await expect(page.getByRole("region", { name: "What left your device" }).locator(".receipt-big b")).toHaveText("0.0 KB");
  // Self-confirmed steps are never counted as proven by the camera.
  await expect(page.getByRole("heading", { name: "Proved by doing" })).toHaveCount(0);
});
