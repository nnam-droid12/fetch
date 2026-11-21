import { describe, expect, it } from "vitest";
import { checkPrompt, parseStepCheck } from "./frameCheck";

describe("parseStepCheck", () => {
  it("accepts valid JSON", () => {
    expect(parseStepCheck('{"done":true,"confidence":0.9,"seen":"keys in a shoe","problem":""}')).toEqual({
      ok: true,
      value: { done: true, confidence: 0.9, seen: "keys in a shoe", problem: "" },
    });
  });

  it("strips markdown code fences", () => {
    const r = parseStepCheck('```json\n{"done":false,"confidence":0.2,"seen":"a sock","problem":"sock, not a shoe"}\n```');
    expect(r.ok && r.value.problem).toBe("sock, not a shoe");
  });

  it("clamps confidence and tolerates a missing problem", () => {
    const r = parseStepCheck('{"done":true,"confidence":7,"seen":""}');
    expect(r.ok && r.value).toEqual({ done: true, confidence: 1, seen: "", problem: "" });
  });

  it.each([
    ["not json", "Yes, the keys are in the shoe"],
    ["array", "[true]"],
    ["string done", '{"done":"yes","confidence":0.9}'],
    ["missing confidence", '{"done":true,"seen":""}'],
    ["NaN-like confidence", '{"done":true,"confidence":"high"}'],
  ])("rejects %s", (_name, text) => {
    expect(parseStepCheck(text).ok).toBe(false);
  });
});

describe("checkPrompt", () => {
  it("embeds the step's visual question", () => {
    expect(checkPrompt("Are there keys inside a shoe?")).toContain("Question: Are there keys inside a shoe?");
  });
});

describe("short answers for slow devices", () => {
  it("the short prompt asks only for the verdict, and the parser accepts it", async () => {
    const { checkPromptShort } = await import("./frameCheck");
    expect(checkPromptShort("Is there a cup?")).toContain('{"done": boolean, "confidence": number from 0 to 1}');
    expect(parseStepCheck('{"done": true, "confidence": 0.9}')).toEqual({ ok: true, value: { done: true, confidence: 0.9, seen: "", problem: "" } });
  });
});
