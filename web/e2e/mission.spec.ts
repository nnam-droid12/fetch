import { expect, test, type Route } from "@playwright/test";
import mission from "../../shared/missions/demo-heist-es.json" with { type: "json" };

/**
 * Full mission flow with the model's answers stubbed at the network layer (no quota, runs in CI):
 * camera (Chrome fake device) → character speaks → frame checks → 2-of-3 vote → success → … → complete.
 * The real Firebase AI Logic SDK still builds and sends every request; only the HTTP replies are fake.
 */
const DONE = JSON.stringify({ done: true, confidence: 0.95, seen: "test frame", problem: "" });

const DEBRIEF = JSON.stringify({
  summary: "You understood almost every instruction straight away.",
  practice: "Pon las llaves en la mesa.",
  practice_en: "Put the keys on the table.",
  focus: ["llaves"],
});

async function fakeModel(route: Route) {
  // The debrief prompt gets a debrief; everything else is a camera check that says "done".
  const text = /finished a listening mission/.test(route.request().postData() ?? "") ? DEBRIEF : DONE;
  await route.fulfill({
    contentType: "application/json",
    body: JSON.stringify({ candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason: "STOP" }] }),
  });
}

test("a player completes the demo mission", async ({ page }) => {
  let modelCalls = 0;
  await page.route(/firebaseappcheck.googleapis.com/, (r) =>
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ token: "e2e", ttl: "3600s" }) }),
  );
  await page.route("https://firebasevertexai.googleapis.com/**", (r) => {
    modelCalls++;
    return fakeModel(r);
  });

  await page.route("https://identitytoolkit.googleapis.com/**", (r) => r.abort());
  // Speaking practice ("Say what you did") is tested in speak-back.spec.ts; skip it here.
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Say what you did" }), (d) => d.getByRole("button", { name: "Skip" }).click());
  await page.goto("/");
  // First run: onboarding (what Fetch is → language + placement → privacy).
  await page.getByRole("button", { name: "Let's set you up" }).click();
  await page.getByRole("radio", { name: "Spanish" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Your camera stays yours." })).toBeVisible();
  await page.getByRole("button", { name: /let's play/ }).click();
  await expect(page.getByRole("heading", { name: /Understand what you hear by doing it/ })).toBeVisible();
  await page.getByRole("button", { name: "Play the demo mission" }).click();

  // Five steps, each needs 2 agreeing checks; cloud cadence is 3 s, voice lines are ~3 s each.
  await expect(page.getByRole("heading", { name: "Misión cumplida." })).toBeVisible({ timeout: 150_000 });
  await expect(page.locator(".proof img")).toHaveCount(mission.steps.length);
  // Coach's debrief (PREFER_IN_CLOUD), verified in code before it is shown.
  const debrief = page.getByRole("region", { name: "Coach's debrief" });
  await expect(debrief.getByText("Pon las llaves en la mesa.")).toBeVisible({ timeout: 30_000 });
  await expect(debrief.getByText("CLOUD")).toBeVisible();
  // The privacy receipt lists where every model call ran during this mission.
  const receipt = page.getByRole("region", { name: "What left your device" });
  await expect(receipt).toBeVisible();
  await expect(receipt.getByRole("row", { name: /Watching you/ })).toBeVisible();
  if (process.env.SHOT_DIR) await receipt.screenshot({ path: `${process.env.SHOT_DIR}/receipt.png` });
  await expect(page.locator(".words li")).toHaveCount(new Set(mission.steps.flatMap((s) => s.new_words)).size);
  expect(modelCalls).toBeGreaterThanOrEqual(10);

  // Progress: every taught word was recorded with a review schedule.
  await page.getByRole("button", { name: "Home" }).click();
  await page.getByRole("button", { name: /day streak/ }).click();
  await expect(page.locator(".vocab tbody tr")).toHaveCount(new Set(mission.steps.flatMap((s) => s.new_words)).size);
});
