import { describe, expect, it, vi } from "vitest";

// The cloud-only stages go through server prompt templates named in Remote Config.
const cfgValues: Record<string, unknown> = {};
vi.mock("../config", async () => {
  const { DEFAULTS } = await import("../configDefaults");
  return { cfg: (k: keyof typeof DEFAULTS) => (k in cfgValues ? cfgValues[k] : DEFAULTS[k]) };
});
const templateCalls: { templateId: string; templateVariables: Record<string, string> }[] = [];
const inlineCalls: unknown[] = [];
const reply = (t: string) => ({ response: { text: () => t } });
vi.mock("firebase/ai", async (orig) => ({
  ...(await orig<typeof import("firebase/ai")>()),
  getTemplateGenerativeModel: () => ({
    generateContent: async (r: { templateId: string; templateVariables: Record<string, string> }) => {
      templateCalls.push(r);
      return reply(r.templateId.includes("transcribe") ? '{"text":" Leg drei Münzen auf den Tisch. "}' : '{"done":true,"confidence":0.9,"seen":"cup","problem":""}');
    },
  }),
  getGenerativeModel: () => ({ generateContent: async (p: unknown) => (inlineCalls.push(p), reply('{"text":"inline"}')) }),
}));
vi.mock("./models", () => ({ ai: {}, frameCheckModel: () => ({ generateContent: async (p: unknown) => (inlineCalls.push(p), reply('{"done":false,"confidence":0.2,"seen":"x","problem":"y"}')) }) }));
vi.mock("./situation", () => ({ choose: () => ({ mode: "only_in_cloud", reason: "test" }) }));

const { checkFrame } = await import("./checkFrame");
const { transcribe } = await import("./transcribe");
const frame = { base64: "QUJD", bytes: 3 };

describe("server prompt templates for cloud-only stages", () => {
  it("the final-step double-check sends the question and the frame to the tie-break template", async () => {
    const { log, parsed } = await checkFrame("tie_break", "only_in_cloud", "Is there a cup?", frame);
    expect(templateCalls.at(-1)).toEqual({ templateId: "fetch-tiebreak-v1-0-0", templateVariables: { question: "Is there a cup?", mimeType: "image/jpeg", imageData: "QUJD" } });
    expect(log.mode).toBe("template");
    expect(log.ranOn).toBe("in_cloud");
    expect(parsed).toEqual({ ok: true, value: { done: true, confidence: 0.9, seen: "cup", problem: "" } });
  });

  it("ordinary frame checks never use a template", async () => {
    const n = templateCalls.length;
    await checkFrame("frame_check", "only_in_cloud", "Is there a cup?", frame);
    expect(templateCalls).toHaveLength(n);
  });

  it("transcription sends the WAV to the transcribe template and trims the text", async () => {
    const r = await transcribe("UklGRg==", 6, "de");
    expect(templateCalls.at(-1)).toEqual({ templateId: "fetch-transcribe-v1-0-0", templateVariables: { language_name: "German", mimeType: "audio/wav", audioData: "UklGRg==" } });
    expect(r.text).toBe("Leg drei Münzen auf den Tisch.");
    expect(r.log?.mode).toBe("template");
  });

  it("an empty template id in Remote Config falls back to the inline prompt", async () => {
    cfgValues.transcribe_template_id = "";
    cfgValues.tiebreak_template_id = "";
    const n = templateCalls.length;
    expect((await transcribe("UklGRg==", 6, "es")).text).toBe("inline");
    expect((await checkFrame("tie_break", "only_in_cloud", "Is there a cup?", frame)).log.mode).toBe("only_in_cloud");
    expect(templateCalls).toHaveLength(n);
  });
});
