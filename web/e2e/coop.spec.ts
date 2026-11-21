import { expect, test, type BrowserContext, type Page } from "@playwright/test";

/**
 * Two-player co-op ("Relay") end to end: two browsers, two anonymous users, a real room in the local
 * Firestore emulator (same security rules as production). Model replies and speech recognition are
 * stubbed; everything else — room creation/join, realtime sync, role swaps, speaking check, frame vote,
 * step transactions — is the real code.
 *
 * Runs only under the emulators: npm run e2e:coop (repo root).
 */
test.skip(!process.env.FETCH_EMULATORS, "needs the Firebase emulators (npm run e2e:coop)");

const json = (body: unknown) => ({ contentType: "application/json", body: JSON.stringify(body) });

async function player(context: BrowserContext): Promise<Page> {
  await context.addInitScript(() => {
    localStorage.setItem(
      "fetch.progress.v1",
      JSON.stringify({ settings: { onboarded: true, language: "es", level: "A1", voiceRate: 1, proofFrames: true }, vocab: {}, playDays: [], history: [] }),
    );
    // Fake speech recognition: "hears" exactly the line shown on the Handler's card.
    class FakeRecognition {
      // Reports an installed on-device speech pack, so Fetch uses this recognizer (not a recording for Gemini).
      static available = async () => "available";
      lang = "es-ES";
      continuous = true;
      interimResults = true;
      maxAlternatives = 1;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        const line = (document.querySelector(".brief-line")?.textContent ?? "").replace(/[“”]/g, "");
        setTimeout(() => {
          // Like Android Chrome: cumulative pieces, then the recognizer ends at a pause.
          const words = line.split(" ");
          words.forEach((_, i) =>
            this.onresult?.({ resultIndex: 0, results: [{ 0: { transcript: words.slice(0, i + 1).join(" ") }, isFinal: true, length: 1 }] }),
          );
          this.onend?.();
        }, 300);
      }
      stop() {}
    }
    for (const name of ["SpeechRecognition", "webkitSpeechRecognition"]) {
      Object.defineProperty(window, name, { value: FakeRecognition, configurable: true, writable: true });
    }
  });
  await context.route(/firebaseappcheck\.googleapis\.com/, (r) => r.fulfill(json({ token: "e2e", ttl: "3600s" })));
  await context.route("https://firebasevertexai.googleapis.com/**", (r) =>
    r.fulfill(json({ candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify({ done: true, confidence: 0.95, seen: "test", problem: "" }) }] }, finishReason: "STOP" }] })),
  );
  const page = await context.newPage();
  await page.goto("/?emulators");
  await page.getByRole("button", { name: "Play together" }).click();
  return page;
}

test("two players finish a co-op mission, taking turns to say and do", async ({ browser }) => {
  const opts = { permissions: ["camera"] };
  const host = await player(await browser.newContext(opts));
  const guest = await player(await browser.newContext(opts));

  await host.getByRole("button", { name: "Create room" }).click();
  const code = (await host.locator(".room-code").textContent({ timeout: 20_000 }))?.trim() ?? "";
  expect(code).toMatch(/^[A-Z0-9]{5}$/);

  await guest.getByLabel("Room code").fill(code);
  await guest.getByRole("button", { name: "Join" }).click();
  await expect(host.getByText("Partner", { exact: true })).toBeVisible({ timeout: 20_000 });
  await host.getByRole("button", { name: "Start" }).click();

  // Five rounds; roles swap every round: the host gives the order on even rounds, the guest on odd ones.
  for (let round = 0; round < 5; round++) {
    const mic = (p: Page) => p.getByRole("button", { name: /Say it to your partner/ });
    const [handler, agent] = round % 2 === 0 ? [host, guest] : [guest, host];
    await expect(mic(handler)).toBeVisible({ timeout: 60_000 });
    await expect(agent.getByText("Your turn to act")).toBeVisible();
    await mic(handler).click();
    // The recognizer ended at a pause; the app keeps listening until the player taps when finished.
    await handler.getByRole("button", { name: /Listening/ }).click({ timeout: 10_000 });
    await expect(handler.getByText(/Said!/)).toBeVisible({ timeout: 30_000 });
    if (round < 4) await expect(handler.locator(".progress li.done")).toHaveCount(round + 1, { timeout: 60_000 });
  }

  await expect(host.getByRole("heading", { name: "Misión cumplida." })).toBeVisible({ timeout: 60_000 });
  await expect(guest.getByRole("heading", { name: "Misión cumplida." })).toBeVisible({ timeout: 60_000 });
});
