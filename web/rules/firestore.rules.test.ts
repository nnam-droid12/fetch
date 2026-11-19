import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, getDoc, serverTimestamp, setDoc, Timestamp, updateDoc } from "firebase/firestore";

let env: RulesTestEnvironment;
const HOUR = 3_600_000;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-fetch",
    firestore: { rules: readFileSync("../firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 },
  });
});
afterAll(() => env.cleanup());
beforeEach(() => env.clearFirestore());

const alice = () => env.authenticatedContext("alice").firestore();
const bob = () => env.authenticatedContext("bob").firestore();
const anon = () => env.unauthenticatedContext().firestore();
const profile = (extra: Record<string, unknown> = {}) => ({ language: "es", level: "A1", genWindowStart: serverTimestamp(), genCount: 1, ...extra });

/** Seed a profile whose counter window started `hoursAgo` hours ago (bypassing rules). */
async function seed(uid: string, hoursAgo: number, genCount: number) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "users", uid), {
      language: "es",
      level: "A1",
      genWindowStart: Timestamp.fromMillis(Date.now() - hoursAgo * HOUR),
      genCount,
    });
  });
}

describe("users/{uid}", () => {
  it("only the owner can read and write their profile", async () => {
    await assertSucceeds(setDoc(doc(alice(), "users/alice"), profile()));
    await assertSucceeds(getDoc(doc(alice(), "users/alice")));
    await assertFails(getDoc(doc(bob(), "users/alice")));
    await assertFails(setDoc(doc(bob(), "users/alice"), profile()));
    await assertFails(getDoc(doc(anon(), "users/alice")));
  });

  it("rejects unknown fields and bad values", async () => {
    await assertFails(setDoc(doc(alice(), "users/alice"), profile({ isAdmin: true })));
    await assertFails(setDoc(doc(alice(), "users/alice"), profile({ language: "xx" })));
    await assertFails(setDoc(doc(alice(), "users/alice"), profile({ genCount: 99 })));
  });

  it("a new counter window must start now", async () => {
    await assertFails(setDoc(doc(alice(), "users/alice"), profile({ genWindowStart: Timestamp.fromMillis(Date.now() - 48 * HOUR) })));
  });
});

describe("daily generation cap (enforced by rules)", () => {
  it("counts up by exactly one inside the window", async () => {
    await seed("alice", 1, 3);
    await assertSucceeds(updateDoc(doc(alice(), "users/alice"), { genCount: 4 }));
    await assertFails(updateDoc(doc(alice(), "users/alice"), { genCount: 9 }));
    await assertFails(updateDoc(doc(alice(), "users/alice"), { genCount: 3 }));
  });

  it("cannot reset the window early to dodge the cap", async () => {
    await seed("alice", 2, 10);
    await assertFails(updateDoc(doc(alice(), "users/alice"), { genWindowStart: serverTimestamp(), genCount: 1 }));
    await assertFails(updateDoc(doc(alice(), "users/alice"), { genCount: 11 }));
  });

  it("starts a new window once the old one is 24 h old", async () => {
    await seed("alice", 25, 10);
    await assertSucceeds(updateDoc(doc(alice(), "users/alice"), { genWindowStart: serverTimestamp(), genCount: 1 }));
  });

  it("allows profile edits that leave the counter alone", async () => {
    await seed("alice", 2, 10);
    await assertSucceeds(updateDoc(doc(alice(), "users/alice"), { level: "A2" }));
  });
});

describe("vocab and missions", () => {
  const word = { lemma: "taza", language: "es", box: 2, status: "proven", seen: 1, lastSeen: 1, due: 2 };
  const result = (extra: Record<string, unknown> = {}) => ({
    title: "The Breakfast Heist",
    language: "es",
    level: "A1",
    theme: "heist",
    finishedAt: serverTimestamp(),
    seconds: 180,
    proven: ["taza"],
    shaky: [],
    missed: [],
    onDeviceChecks: 0,
    cloudCalls: 12,
    ...extra,
  });

  it("owner writes valid words; strangers and bad boxes are rejected", async () => {
    await assertSucceeds(setDoc(doc(alice(), "users/alice/vocab/es_taza"), word));
    await assertFails(setDoc(doc(bob(), "users/alice/vocab/es_taza"), word));
    await assertFails(setDoc(doc(alice(), "users/alice/vocab/es_taza"), { ...word, box: 9 }));
    await assertFails(setDoc(doc(alice(), "users/alice/vocab/es_taza"), { ...word, status: "great" }));
  });

  it("mission results are owner-only and can't carry images", async () => {
    await assertSucceeds(setDoc(doc(alice(), "users/alice/missions/m1"), result()));
    await assertFails(setDoc(doc(alice(), "users/alice/missions/m2"), result({ proofFrame: "data:image/jpeg;base64,..." })));
    await assertFails(getDoc(doc(bob(), "users/alice/missions/m1")));
  });

  it("everything outside users/ is closed", async () => {
    await assertFails(setDoc(doc(alice(), "rooms/ABCD"), { host: "alice" }));
    await assertFails(getDoc(doc(alice(), "anything/else")));
  });
});
