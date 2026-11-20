import { describe, expect, it, vi } from "vitest";

vi.mock("../firebase", () => ({ auth: {}, ensureSignedIn: async () => ({ user: null }) }));
vi.mock("../progress/sync", () => ({ firestore: () => ({}) }));
const { handlerOf, newCode } = await import("./room");

describe("co-op room helpers", () => {
  it("alternates the Handler: host on even steps, guest on odd steps", () => {
    expect([0, 1, 2, 3].map((step) => handlerOf({ host: "h", guest: "g", step }))).toEqual(["h", "g", "h", "g"]);
    expect(handlerOf({ host: "h", guest: null, step: 1 })).toBe("h");
  });

  it("makes 5-character codes without look-alike characters", () => {
    for (let i = 0; i < 200; i++) expect(newCode()).toMatch(/^[A-HJ-NP-Z2-9]{5}$/);
    expect(newCode(() => 0)).toBe("AAAAA");
  });
});
