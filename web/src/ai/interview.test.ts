import { describe, expect, it, vi } from "vitest";

vi.mock("./models", () => ({ ai: {} }));
let decision = { mode: "skip", reason: "no model" };
vi.mock("./situation", () => ({ choose: () => decision }));
vi.mock("../config", async () => {
  const { DEFAULTS } = await import("../configDefaults");
  return { cfg: (k: keyof typeof DEFAULTS) => DEFAULTS[k] };
});
let reply = "";
vi.mock("firebase/ai", async (orig) => ({
  ...(await orig<typeof import("firebase/ai")>()),
  getGenerativeModel: () => ({ generateContent: async () => ({ response: { text: () => reply, inferenceSource: "on_device" } }) }),
}));
const { cleanWords, judgeAnswer, keywordAnswered, parseInterview, TOPICS, LINES, line } = await import("./interview");
const { nextTopic } = await import("../ui/Interview");
const manifest = (await import("../../public/interview/interview-a1-de/manifest.json")).default as { clips: Record<string, { verified_score: number }> };

describe("speaking practice interview", () => {
  it("has a question for every topic, plus intro and outro, each with a verified recording", () => {
    for (const t of [...TOPICS, "intro", "outro"]) {
      expect(line(t).text.length).toBeGreaterThan(5);
      expect(manifest.clips[t]?.verified_score).toBeGreaterThanOrEqual(0.75);
    }
    expect(LINES).toHaveLength(TOPICS.length + 2);
    expect(nextTopic(undefined)).toBe("name");
    expect(nextTopic("hobby")).toBeUndefined();
  });

  it("keyword check: an on-topic word and at least two words", () => {
    expect(keywordAnswered("age", "Ich bin dreißig Jahre alt")).toBe(true);
    expect(keywordAnswered("country", "Ich komme aus Kanada")).toBe(true);
    expect(keywordAnswered("country", "Kanada")).toBe(false);
    expect(keywordAnswered("hobby", "Ich bin müde")).toBe(false);
    expect(cleanWords(["Ich", "Ich", "heiße", "<x>", 3, "Anna"])).toEqual(["ich", "heiße", "anna"]);
    // As the Live model really sent them (eval/results/live-rehearsal-*.json):
    expect(cleanWords(["Ich", "heiße", "Anna."])).toEqual(["ich", "heiße", "anna"]);
    expect(cleanWords(["Mein", "Hobby ist Musik."])).toEqual(["mein", "hobby", "ist", "musik"]);
  });

  it("code verifies the model: no answer from silence, the suggestion must be simple German", () => {
    expect(parseInterview('{"answered": true, "full_sentence": true, "words": ["Anna"], "better": "Ich heiße Anna."}', "name", "Anna")?.answered).toBe(false);
    const ok = parseInterview('{"answered": true, "full_sentence": true, "words": ["ich","heiße","Anna"], "better": "Ich heiße Anna."}', "name", "ich heiße Anna");
    expect(ok).toEqual({ answered: true, fullSentence: true, words: ["ich", "heiße", "anna"], better: "Ich heiße Anna." });
    expect(parseInterview('{"answered": true, "full_sentence": false, "words": [], "better": "My name is Anna and I like the weather today."}', "name", "Anna hier")?.better).toBeUndefined();
    expect(parseInterview("not json", "name", "x")).toBeUndefined();
  });

  it("judges with the model when the policy allows, with keywords otherwise", async () => {
    decision = { mode: "skip", reason: "offline and no on-device model" };
    expect((await judgeAnswer("home", "Ich wohne in Berlin")).verdict).toMatchObject({ answered: true, by: "keywords" });
    decision = { mode: "prefer_on_device", reason: "Gemini Nano ready" };
    reply = '{"answered": true, "full_sentence": true, "words": ["ich","wohne","in","Berlin"], "better": "Ich wohne in Berlin."}';
    const r = await judgeAnswer("home", "ich wohne in Berlin");
    expect(r.verdict).toMatchObject({ answered: true, fullSentence: true, by: "model" });
    expect(r.log?.stage).toBe("interview");
    expect((await judgeAnswer("home", "")).verdict.answered).toBe(false);
  });
});
