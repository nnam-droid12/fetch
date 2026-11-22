import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { parseVoiceCommand } from "./voiceCommands";

describe("parseVoiceCommand", () => {
  it("understands the commands in English and the target languages", () => {
    expect(parseVoiceCommand("again")).toBe("again");
    expect(parseVoiceCommand("Otra vez, por favor")).toBe("again");
    expect(parseVoiceCommand("encore")).toBe("again");
    expect(parseVoiceCommand("noch einmal")).toBe("again");
    expect(parseVoiceCommand("Más despacio")).toBe("slower");
    expect(parseVoiceCommand("plus lentement")).toBe("slower");
    expect(parseVoiceCommand("show words")).toBe("words");
    expect(parseVoiceCommand("en inglés")).toBe("english");
    expect(parseVoiceCommand("I don't have it")).toBe("skip");
    expect(parseVoiceCommand("überspringen")).toBe("skip");
  });

  it("ignores long sentences and words that only contain a command", () => {
    expect(parseVoiceCommand("I put the keys in the shoe again and again today")).toBeNull();
    expect(parseVoiceCommand("nextdoor")).toBeNull();
    expect(parseVoiceCommand("")).toBeNull();
    expect(parseVoiceCommand("hola")).toBeNull();
  });

  it("never throws, whatever is heard", () => {
    fc.assert(
      fc.property(fc.string(), (s) => {
        parseVoiceCommand(s);
      }),
      { numRuns: 2000 },
    );
  });
});
