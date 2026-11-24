import { expect, test, type Route } from "@playwright/test";
import demo from "../../shared/missions/demo-heist-es.json" with { type: "json" };

/**
 * Create-a-mission flow end to end with stubbed HTTP replies (no quota, runs in CI). The real code
 * runs everywhere else: SDK requests, inventory cleaning, template call, repair + validation, the
 * browser WAV splitter on a synthetic multi-speaker take, Cache Storage pack, and the play loop.
 */
const reply = (route: Route, body: unknown) => route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
const text = (t: string) => ({ candidates: [{ content: { role: "model", parts: [{ text: t }] }, finishReason: "STOP" }] });

/** A 24 kHz mono WAV with one tone per line (length ∝ text length) separated by 0.6 s of silence. */
function syntheticTake(lineLengths: number[]): string {
  const rate = 24000;
  const samples: number[] = [];
  const gap = () => samples.push(...new Array(Math.round(rate * 0.6)).fill(0));
  gap();
  for (const len of lineLengths) {
    const n = Math.round(rate * (0.4 + len * 0.05));
    for (let i = 0; i < n; i++) samples.push(Math.round(9000 * Math.sin(i / 6)));
    gap();
  }
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + samples.length * 2, 4);
  buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((s, i) => buf.writeInt16LE(s, 44 + i * 2));
  return buf.toString("base64");
}

test("a player creates a mission from their room and completes it", async ({ page }) => {
  const calls: string[] = [];
  await page.route(/firebaseappcheck.googleapis.com/, (r) => reply(r, { token: "e2e", ttl: "3600s" }));
  await page.route("https://firebasevertexai.googleapis.com/**", async (route) => {
    const url = route.request().url();
    const body = route.request().postDataJSON() as { contents?: { parts: { text?: string }[] }[] };
    const parts = body.contents?.[0]?.parts ?? [];
    if (url.includes("fetch-tiebreak") && url.includes(":templateGenerateContent")) {
      calls.push("tie-break");
      return reply(route, text(JSON.stringify({ done: true, confidence: 0.95, seen: "test", problem: "" })));
    }
    if (url.includes(":templateGenerateContent")) {
      calls.push("template");
      return reply(route, text(JSON.stringify({ title: "Kitchen test", steps: demo.steps, praise: demo.praise, finale: demo.finale })));
    }
    if (url.includes("-tts:generateContent")) {
      calls.push("tts");
      const lengths = parts.map((p) => (p.text ?? "").replace(/\[[^\]]+\]/g, "").trim().length);
      return reply(route, { candidates: [{ content: { role: "model", parts: [{ inlineData: { mimeType: "audio/wav", data: syntheticTake(lengths) } }] } }] });
    }
    const prompt = parts.map((p) => p.text ?? "").join(" ");
    if (prompt.includes("object list for Fetch")) {
      calls.push("inventory");
      const objects = ["cup:taza", "book:libro", "table:mesa", "keys:llaves", "shoe:zapato", "hand:mano", "kettle:hervidor"].map((s) => {
        const [en, es] = s.split(":");
        return { id: en, name_en: en === "kettle" ? "electric kettle" : en, name_target: es, location: "on the desk", confidence: 0.9, movable: en !== "table" };
      });
      return reply(route, text(JSON.stringify({ objects })));
    }
    calls.push("check");
    return reply(route, text(JSON.stringify({ done: true, confidence: 0.95, seen: "test", problem: "" })));
  });

  await page.route("https://identitytoolkit.googleapis.com/**", (r) => r.abort());
  await page.addInitScript(() => localStorage.setItem("fetch.progress.v1", JSON.stringify({ settings: { onboarded: true, language: "es", level: "A1", voiceRate: 1, proofFrames: true }, vocab: {}, playDays: [], history: [] })));
  // Speaking practice ("Say what you did") is tested in speak-back.spec.ts; skip it here.
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Say what you did" }), (d) => d.getByRole("button", { name: "Skip" }).click());
  await page.goto("/");
  await page.getByRole("button", { name: "Create a mission" }).click();
  await page.waitForFunction(() => (document.querySelector(".snap video") as HTMLVideoElement | null)?.videoWidth);
  await page.getByRole("button", { name: /Take photo/ }).click();
  await page.getByRole("button", { name: "Find objects" }).click();

  await expect(page.getByRole("heading", { name: "Here's what I found." })).toBeVisible();
  await expect(page.locator(".inventory li")).toHaveCount(6); // the kettle was filtered out by code
  await page.getByRole("button", { name: "Use 6 objects" }).click();
  await page.getByRole("button", { name: /The Heist/ }).click();
  await page.getByRole("button", { name: "Create my mission" }).click();

  await expect(page.getByText("Voices recorded and saved for offline play")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Mission written and checked")).toBeVisible();
  await page.getByRole("button", { name: "Start mission" }).click();
  await expect(page.getByRole("heading", { name: "Misión cumplida." })).toBeVisible({ timeout: 150_000 });

  expect(calls.filter((c) => c === "inventory")).toHaveLength(1);
  expect(calls.filter((c) => c === "template")).toHaveLength(1);
  expect(calls.filter((c) => c === "tts")).toHaveLength(2); // one take for normal lines, one for slow lines

  await page.getByRole("button", { name: "Home" }).click();
  await expect(page.getByText("voiced, plays offline")).toBeVisible();
});
