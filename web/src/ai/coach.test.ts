import { describe, expect, it, vi } from "vitest";

vi.mock("./models", () => ({ ai: {} }));
vi.mock("./situation", () => ({ choose: () => ({ mode: "skip", reason: "no on-device model" }) }));
const { checkHint, coachPrompt, coach } = await import("./coach");

const ctx = { line: "Pon las llaves dentro del zapato.", language: "es" as const, level: "A1" as const, exempt: ["llaves", "zapato", "calcetín"] };

describe("checkHint (code verifies the on-device coach)", () => {
  it("accepts a short Spanish hint", () => {
    expect(checkHint("¡Casi! Eso es un calcetín, no un zapato.", ctx)).toEqual({ ok: true });
  });
  it("rejects English, over-long hints, and hints that give the instruction away", () => {
    expect(checkHint("Almost! That is a sock, not a shoe.", ctx)).toMatchObject({ ok: false });
    expect(checkHint("Mira bien porque creo que todavía no has puesto nada en el sitio correcto de la casa hoy", ctx)).toEqual({ ok: false, why: "too long" });
    expect(checkHint("Pon las llaves dentro del zapato", ctx)).toEqual({ ok: false, why: "gives the instruction away" });
    expect(checkHint("", ctx)).toEqual({ ok: false, why: "empty" });
  });
});

describe("coachPrompt", () => {
  it("states the language, level, instruction and the camera's note", () => {
    const p = coachPrompt({ line: ctx.line, problem: "that is a sock", seen: "a sock", language: "es", level: "A1" });
    expect(p).toContain("Spanish learner (CEFR A1)");
    expect(p).toContain("that is a sock");
    expect(p).toContain('{"hint": "..."}');
  });
});

describe("coach", () => {
  it("never calls a model when the hybrid policy says skip", async () => {
    expect(await coach({ ...ctx, problem: "sock", seen: "sock" })).toEqual({ skipped: "no on-device model" });
  });
});
