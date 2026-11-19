import { describe, expect, it } from "vitest";
import { parseCupCheck } from "./frameCheck";

describe("parseCupCheck", () => {
  it("accepts valid JSON", () => {
    expect(parseCupCheck('{"cup":true,"confidence":0.9,"seen":"a mug"}')).toEqual({
      ok: true,
      value: { cup: true, confidence: 0.9, seen: "a mug" },
    });
  });

  it("strips markdown code fences", () => {
    const r = parseCupCheck('```json\n{"cup":false,"confidence":0.2,"seen":"desk"}\n```');
    expect(r.ok && r.value.cup).toBe(false);
  });

  it("clamps confidence into 0..1", () => {
    const r = parseCupCheck('{"cup":true,"confidence":7,"seen":""}');
    expect(r.ok && r.value.confidence).toBe(1);
  });

  it.each([
    ["not json", "Yes there is a cup"],
    ["array", "[true]"],
    ["string cup", '{"cup":"yes","confidence":0.9,"seen":""}'],
    ["missing confidence", '{"cup":true,"seen":""}'],
  ])("rejects %s", (_name, text) => {
    expect(parseCupCheck(text).ok).toBe(false);
  });
});
