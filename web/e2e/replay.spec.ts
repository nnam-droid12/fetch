import { expect, test } from "@playwright/test";
import fs from "node:fs";
import mission from "../../shared/missions/demo-heist-es.json" with { type: "json" };

/**
 * Replay mode end to end (runs in CI, no hardware): record a session, then play it back.
 * 1. Record: turn on "Record my next mission", play the demo (fake camera, stubbed model), save the files.
 * 2. Replay: serve those files as the site's replay; it must finish through the real game logic,
 *    show REPLAY, and make no model calls at all.
 */
const json = (body: unknown) => ({ contentType: "application/json", body: JSON.stringify(body) });

test("a recorded session replays through the real game logic, labelled REPLAY, with no model calls", async ({ page }) => {
  let modelCalls = 0;
  await page.route("https://identitytoolkit.googleapis.com/**", (r) => r.abort());
  await page.route(/firebaseappcheck\.googleapis\.com/, (r) => r.fulfill(json({ token: "e2e", ttl: "3600s" })));
  await page.route("https://firebasevertexai.googleapis.com/**", (r) => {
    modelCalls++;
    return r.fulfill(json({ candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify({ done: true, confidence: 0.95, seen: "test", problem: "" }) }] }, finishReason: "STOP" }] }));
  });
  await page.addInitScript(() =>
    localStorage.setItem(
      "fetch.progress.v1",
      JSON.stringify({ settings: { onboarded: true, language: "es", level: "A1", voiceRate: 1, proofFrames: true, recordNext: true }, vocab: {}, playDays: [], history: [] }),
    ),
  );

  // 1. Record.
  // Speaking practice ("Say what you did") is tested in speak-back.spec.ts; skip it here.
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Say what you did" }), (d) => d.getByRole("button", { name: "Skip" }).click());
  await page.goto("/");
  await page.getByRole("button", { name: "Play the demo mission" }).click();
  await expect(page.getByText("● REC")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Misión cumplida." })).toBeVisible({ timeout: 150_000 });
  const [videoDl] = await Promise.all([page.waitForEvent("download"), page.getByText("Save session.webm").click()]);
  const [bundleDl] = await Promise.all([page.waitForEvent("download"), page.getByText("Save bundle.json").click()]);
  const video = fs.readFileSync((await videoDl.path()) as string);
  const bundle = JSON.parse(fs.readFileSync((await bundleDl.path()) as string, "utf8")) as { events: { step: number }[] };
  expect(video.length).toBeGreaterThan(1000);
  expect(new Set(bundle.events.map((e) => e.step)).size).toBe(mission.steps.length);

  // 2. Replay those files as the site's recorded session.
  await page.route("**/replay/demo/bundle.json", (r) => r.fulfill(json(bundle)));
  await page.route("**/replay/demo/session.webm", (r) => r.fulfill({ contentType: "video/webm", body: video }));
  modelCalls = 0;
  await page.goto("/");
  await page.getByRole("button", { name: "Watch the replay" }).click();
  await expect(page.getByText(/REPLAY — a recorded session/)).toBeVisible();
  await expect(page.locator(".badge.replay").first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("heading", { name: "Misión cumplida." })).toBeVisible({ timeout: 150_000 });
  expect(modelCalls).toBe(0);
});
