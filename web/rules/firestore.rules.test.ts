import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, Timestamp, updateDoc } from "firebase/firestore";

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

  it("everything outside users/ and rooms/ is closed", async () => {
    await assertFails(getDoc(doc(alice(), "anything/else")));
  });
});

describe("rooms/{code} (co-op)", () => {
  const carol = () => env.authenticatedContext("carol").firestore();
  const room = (extra: Record<string, unknown> = {}) => ({
    host: "alice",
    guest: null,
    status: "lobby",
    language: "es",
    missionId: "fallback-gestures-es",
    step: 0,
    phase: "brief",
    devices: { alice: { platform: "web", onDevice: false } },
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...extra,
  });
  const seed = async (extra: Record<string, unknown> = {}) =>
    env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "rooms/AB12C"), { ...room(), createdAt: Timestamp.now(), updatedAt: Timestamp.now(), ...extra });
    });

  it("the host creates a well-formed room; bad codes and fake hosts are rejected", async () => {
    await assertSucceeds(setDoc(doc(alice(), "rooms/AB12C"), room()));
    await assertFails(setDoc(doc(alice(), "rooms/ab"), room()));
    await assertFails(setDoc(doc(bob(), "rooms/ZZ99Z"), room()));
    await assertFails(setDoc(doc(alice(), "rooms/QQ11Q"), room({ step: 3 })));
  });

  it("one guest can claim the empty seat; a third person can't get in", async () => {
    await seed();
    await assertSucceeds(getDoc(doc(bob(), "rooms/AB12C")));
    await assertSucceeds(updateDoc(doc(bob(), "rooms/AB12C"), { guest: "bob", "devices.bob": { platform: "android", onDevice: true } }));
    await assertFails(getDoc(doc(carol(), "rooms/AB12C")));
    await assertFails(updateDoc(doc(carol(), "rooms/AB12C"), { guest: "carol" }));
  });

  it("a joining guest can't change the game", async () => {
    await seed();
    await assertFails(updateDoc(doc(bob(), "rooms/AB12C"), { guest: "bob", status: "done" }));
  });

  it("members play: the step moves forward by one at most; outsiders can't touch it", async () => {
    await seed({ guest: "bob", status: "playing" });
    await assertSucceeds(updateDoc(doc(bob(), "rooms/AB12C"), { phase: "said", heard: "saluda con la mano" }));
    await assertSucceeds(updateDoc(doc(alice(), "rooms/AB12C"), { step: 1, phase: "brief" }));
    await assertFails(updateDoc(doc(alice(), "rooms/AB12C"), { step: 5 }));
    await assertFails(updateDoc(doc(alice(), "rooms/AB12C"), { host: "bob" }));
    await assertFails(updateDoc(doc(carol(), "rooms/AB12C"), { phase: "said" }));
  });

  it("only the host deletes the room", async () => {
    await seed({ guest: "bob" });
    await assertFails(deleteDoc(doc(bob(), "rooms/AB12C")));
    await assertSucceeds(deleteDoc(doc(alice(), "rooms/AB12C")));
  });
});

describe("benchmarks/{id} (anonymous on-device benchmark results)", () => {
  const eng = (o: Record<string, unknown> = {}) => ({ n: 8, correct: 7, falseDone: 1, failed: 0, medianMs: 900, ...o });
  const bench = (o: Record<string, unknown> = {}) => ({
    uid: "alice",
    createdAt: serverTimestamp(),
    app: "web",
    chrome: 157,
    availability: "available",
    device: eng(),
    cloud: eng({ medianMs: 2600 }),
    ...o,
  });

  it("a signed-in user can share well-formed numbers, once, as themselves", async () => {
    await assertSucceeds(setDoc(doc(alice(), "benchmarks/b1"), bench()));
    await assertFails(setDoc(doc(bob(), "benchmarks/b2"), bench())); // uid isn't bob
    await assertFails(setDoc(doc(anon(), "benchmarks/b3"), bench()));
  });
  it("nobody can read, change or delete results from the app", async () => {
    await assertSucceeds(setDoc(doc(alice(), "benchmarks/b1"), bench()));
    await assertFails(getDoc(doc(alice(), "benchmarks/b1")));
    await assertFails(updateDoc(doc(alice(), "benchmarks/b1"), { app: "x" }));
    await assertFails(deleteDoc(doc(alice(), "benchmarks/b1")));
  });
  it("rejects images, extra fields and impossible numbers", async () => {
    await assertFails(setDoc(doc(alice(), "benchmarks/b1"), bench({ frame: "data:image/jpeg;base64,..." })));
    await assertFails(setDoc(doc(alice(), "benchmarks/b2"), bench({ device: eng({ correct: 9 }) })));
    await assertFails(setDoc(doc(alice(), "benchmarks/b3"), bench({ device: eng({ answers: [true] }) })));
    await assertFails(setDoc(doc(alice(), "benchmarks/b4"), bench({ availability: "fast" })));
  });
});

