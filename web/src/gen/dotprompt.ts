/**
 * A tiny renderer for the Dotprompt subset our mission template uses, so the exact prompt file deployed as
 * a server prompt template (prompts/fetch-mission-v1-2-0.prompt) can also drive Gemini Nano on the device:
 * one prompt, two inference engines. Supports frontmatter, {{role "x"}}, {{#each list}}…{{/each}},
 * {{#if key}}…{{/if}}, {{this}} and {{field}} (looked up in the loop item, then the root variables).
 */
export interface RenderedPrompt {
  system: string;
  user: string;
}

type Vars = Record<string, unknown>;

/** The prompt body without the YAML frontmatter. */
export function promptBody(source: string): string {
  const m = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/.exec(source);
  return m ? source.slice(m[0].length) : source;
}

const truthy = (v: unknown) => (Array.isArray(v) ? v.length > 0 : Boolean(v));

function lookup(name: string, scopes: unknown[]): unknown {
  if (name === "this") return scopes[0];
  for (const s of scopes) if (s && typeof s === "object" && name in (s as Vars)) return (s as Vars)[name];
  return undefined;
}

/** Find the {{/tag}} that closes the block opened just before `from`, skipping nested blocks of the same kind. */
function closing(src: string, tag: "each" | "if", from: number): { start: number; end: number } {
  const re = new RegExp(`\\{\\{(#${tag}\\b[^}]*|/${tag})\\}\\}`, "g");
  re.lastIndex = from;
  let depth = 1;
  for (let m = re.exec(src); m; m = re.exec(src)) {
    depth += (m[1] ?? "").startsWith("#") ? 1 : -1;
    if (depth === 0) return { start: m.index, end: m.index + m[0].length };
  }
  throw new Error(`Unclosed {{#${tag}}}`);
}

function render(src: string, scopes: unknown[]): string {
  let out = "";
  let i = 0;
  const open = /\{\{(#each|#if)\s+([\w.]+)\s*\}\}|\{\{\s*([\w.]+)\s*\}\}/g;
  for (let m = open.exec(src); m; m = open.exec(src)) {
    out += src.slice(i, m.index);
    if (m[1]) {
      const tag = m[1] === "#each" ? "each" : "if";
      const body = closing(src, tag, open.lastIndex);
      const inner = src.slice(open.lastIndex, body.start);
      const value = lookup(m[2] ?? "", scopes);
      if (tag === "if") out += truthy(value) ? render(inner, scopes) : "";
      else if (Array.isArray(value)) out += value.map((item) => render(inner, [item, ...scopes])).join("");
      i = body.end;
      open.lastIndex = body.end;
    } else {
      const value = lookup(m[3] ?? "", scopes);
      out += value === undefined || value === null ? "" : String(value);
      i = open.lastIndex;
    }
  }
  return out + src.slice(i);
}

/** Render the template with the same variables the server template receives; split into system and user turns. */
export function renderPrompt(source: string, vars: Vars): RenderedPrompt {
  const text = render(promptBody(source), [vars]);
  const parts: Record<string, string> = {};
  const re = /\{\{role\s+"(\w+)"\}\}/g;
  const marks = [...text.matchAll(re)];
  if (marks.length === 0) return { system: "", user: text.trim() };
  marks.forEach((m, k) => {
    const role = m[1] ?? "user";
    const end = marks[k + 1]?.index ?? text.length;
    parts[role] = ((parts[role] ?? "") + text.slice(m.index + m[0].length, end)).trim();
  });
  return { system: parts.system ?? "", user: parts.user ?? "" };
}
