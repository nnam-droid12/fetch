import { describe, expect, it } from "vitest";
import { listen, mergeTranscript, speechUsesSince, speechWhere } from "./speech";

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

describe("on-device speech recognition", () => {
  const install = (available?: (o: { langs: string[]; processLocally: boolean }) => Promise<string>) => {
    class Fake {
      lang = "";
      processLocally?: boolean;
      continuous = false;
      interimResults = false;
      maxAlternatives = 1;
      onresult = null;
      onerror = null;
      onend: (() => void) | null = null;
      static last?: Fake;
      static available = available;
      start() {
        Fake.last = this;
      }
      stop() {
        this.onend?.();
      }
    }
    (globalThis as Record<string, unknown>).SpeechRecognition = Fake;
    return Fake;
  };

  it("reports where recognition would run", async () => {
    install(async (o) => (o.processLocally && o.langs[0] === "es-ES" ? "available" : "unavailable"));
    expect(await speechWhere("es")).toBe("on-device");
    expect(await speechWhere("fr")).toBe("none"); // no microphone recording in this test environment
    install(async () => "downloadable");
    expect(await speechWhere("de")).toBe("downloadable");
    install(undefined);
    expect(await speechWhere("es")).toBe("none");
    delete (globalThis as Record<string, unknown>).SpeechRecognition;
    expect(await speechWhere("es")).toBe("none");
  });

  it("asks the recognizer to stay on the device and logs each use for the receipt", async () => {
    const Fake = install(async () => "available");
    const t = Date.now();
    const l = listen("es", undefined, () => 0, { local: true });
    expect(Fake.last?.processLocally).toBe(true);
    l.stop();
    expect(await l.result).toBe("");
    expect(speechUsesSince(t).at(-1)).toMatchObject({ local: true });
    delete (globalThis as Record<string, unknown>).SpeechRecognition;
  });
});
