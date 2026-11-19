import { describe, expect, it } from "vitest";
import template from "../../remoteconfig.template.json";
import { DEFAULTS } from "./configDefaults";

describe("Remote Config defaults", () => {
  it("match remoteconfig.template.json exactly (same keys, same values)", () => {
    const fromTemplate = Object.fromEntries(
      Object.entries(template.parameters).map(([k, p]) => {
        const v = p.defaultValue.value;
        return [k, p.valueType === "NUMBER" ? Number(v) : p.valueType === "BOOLEAN" ? v === "true" : v];
      }),
    );
    expect(fromTemplate).toEqual(DEFAULTS);
  });
});
