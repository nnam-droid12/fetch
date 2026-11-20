import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { promptBody, renderPrompt } from "./dotprompt";
import { templateVars } from "./templateVars";
import themes from "../../../shared/themes.json";

const source = readFileSync(new URL("../../../prompts/fetch-mission-v1-2-0.prompt", import.meta.url), "utf8");
const theme = themes.find((t) => t.id === "heist")!;
const inventory = [
  { id: "keys", name_en: "keys", name_target: "llaves" },
  { id: "table", name_en: "table", name_target: "mesa", movable: false },
];

describe("renderPrompt (one prompt file, cloud template and on-device)", () => {
  it("strips the frontmatter", () => {
    expect(promptBody(source)).not.toContain("maxOutputTokens");
    expect(promptBody("no frontmatter")).toBe("no frontmatter");
  });

  it("renders the real mission prompt with the template's variables", () => {
    const { system, user } = renderPrompt(source, templateVars({ inventory, theme, language: "es", level: "A1" }));
    expect(system).toContain("in Spanish");
    expect(system).toContain("at most 10 words");
    expect(user).toContain("- keys: keys / llaves (movable)");
    expect(user).toContain("- table: table / mesa (furniture: only a place, never move it)");
    expect(user).toContain(`- ${theme.cast[0]!.id}: ${theme.cast[0]!.name}`);
    expect(user).toContain("Allowed verbs: show take lift ");
    expect(user).not.toMatch(/\{\{|\}\}/); // nothing left unrendered
    expect(user).not.toContain("missed last time"); // {{#if}} with no value
    expect(user).not.toContain("previous attempt");
  });

  it("includes missed words and validator feedback when given", () => {
    const vars = { ...templateVars({ inventory, theme, language: "es", level: "A1", missedWords: ["zapato", "taza"] }), feedback: ["Unknown object id: laptop."] };
    const { user } = renderPrompt(source, vars);
    expect(user).toContain("reuse at least two): zapato taza");
    expect(user).toContain("- Unknown object id: laptop.");
  });

  it("adds the seated rule only in seated mode", () => {
    const off = renderPrompt(source, templateVars({ inventory, theme, language: "es", level: "A1" }));
    const on = renderPrompt(source, templateVars({ inventory, theme, language: "es", level: "A1", seated: true }));
    expect(off.system).not.toContain("The player is seated");
    expect(on.system).toContain("Never ask them to stand up");
  });

  it("handles nested blocks and missing values", () => {
    const t = '{{role "user"}}{{#each a}}[{{#if on}}{{x}}{{/if}}{{#each b}}{{this}}{{/each}}]{{/each}}{{missing}}';
    expect(renderPrompt(t, { a: [{ on: true, x: 1, b: ["p", "q"] }, { on: false, x: 2, b: [] }] }).user).toBe("[1pq][]");
  });

  it("throws on an unclosed block instead of sending a broken prompt", () => {
    expect(() => renderPrompt("{{#each a}}x", { a: [1] })).toThrow(/Unclosed/);
  });
});
