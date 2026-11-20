import { describe, expect, it } from "vitest";
import { mergeTranscript } from "./speech";

describe("mergeTranscript (Android Chrome reports speech differently from desktop)", () => {
  it("joins separate pieces", () => {
    expect(["saluda", "con la mano"].reduce(mergeTranscript, "")).toBe("saluda con la mano");
  });

  it("replaces with growing cumulative pieces instead of repeating them", () => {
    expect(["saluda", "saluda con", "saluda con la mano"].reduce(mergeTranscript, "")).toBe("saluda con la mano");
    expect(mergeTranscript("Saluda con", "saluda con la mano")).toBe("saluda con la mano");
  });

  it("ignores a piece that's already there", () => {
    expect(mergeTranscript("saluda con la mano", "la mano")).toBe("saluda con la mano");
    expect(mergeTranscript("saluda con la mano", "")).toBe("saluda con la mano");
  });

  it("handles the first piece", () => {
    expect(mergeTranscript("", " Toca tu cabeza ")).toBe("Toca tu cabeza");
  });
});
