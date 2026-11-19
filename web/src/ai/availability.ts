/** Chrome Prompt API availability, plus "no-api" when the browser has no LanguageModel at all. */
export type DeviceAvailability = "unavailable" | "downloadable" | "downloading" | "available" | "no-api";

interface LanguageModelStatic {
  availability(options?: object): Promise<Exclude<DeviceAvailability, "no-api">>;
}

export async function deviceModelAvailability(): Promise<DeviceAvailability> {
  const lm = (globalThis as { LanguageModel?: LanguageModelStatic }).LanguageModel;
  if (!lm) return "no-api";
  try {
    return await lm.availability({
      expectedInputs: [{ type: "text", languages: ["en"] }, { type: "image" }],
      expectedOutputs: [{ type: "text", languages: ["en"] }],
    });
  } catch {
    return "unavailable";
  }
}
