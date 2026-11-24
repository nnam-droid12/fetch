import {
  collection,
  doc,
  getDocs,
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  type Firestore,
} from "firebase/firestore";
import { app, auth, useEmulators } from "../firebase";
import { getProgress, mergeRemoteWords, onChange, wordId } from "./store";
import type { WordState } from "./srs";

/**
 * Firestore sync (brief §7): users/{uid}, users/{uid}/vocab/{word}, users/{uid}/missions/{id}.
 * Offline persistence is on, so writes made in airplane mode sync later. Proof frames are never sent.
 */
let db: Firestore | undefined;
export function firestore(): Firestore {
  if (!db) {
    db = initializeFirestore(app, { localCache: persistentLocalCache() });
    if (useEmulators) connectFirestoreEmulator(db, "127.0.0.1", 8080);
  }
  return db;
}

export function startSync(): () => void {
  let pulledFor: string | undefined;
  const unsubAuth = auth.onAuthStateChanged(async (user) => {
    if (!user || pulledFor === user.uid) return;
    pulledFor = user.uid;
    try {
      const snap = await getDocs(collection(firestore(), "users", user.uid, "vocab"));
      mergeRemoteWords(snap.docs.map((d) => d.data() as WordState));
    } catch (e) {
      console.warn("Progress pull failed (offline?)", e);
    }
  });
  const unsubChange = onChange((p, words, mission) => {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    const fs = firestore();
    for (const w of words) void setDoc(doc(fs, "users", uid, "vocab", wordId(w.language, w.lemma)), clean(w)).catch(warn);
    if (mission) {
      void setDoc(doc(fs, "users", uid, "missions", `${mission.missionId}-${mission.finishedAt}`), {
        title: mission.title.slice(0, 120),
        language: mission.language,
        level: mission.level,
        theme: mission.theme,
        finishedAt: Timestamp.fromMillis(mission.finishedAt),
        seconds: mission.seconds,
        proven: mission.proven.slice(0, 20),
        shaky: mission.shaky.slice(0, 20),
        missed: mission.missed.slice(0, 20),
        onDeviceChecks: mission.onDeviceChecks,
        cloudCalls: mission.cloudCalls,
      }).catch(warn);
    }
    void p;
  });
  return () => {
    unsubAuth();
    unsubChange();
  };
}

const warn = (e: unknown) => console.warn("Sync write failed; will retry from the offline cache", e);
const clean = (w: WordState) => Object.fromEntries(Object.entries(w).filter(([, v]) => v !== undefined));

export class CapReachedError extends Error {
  constructor(public readonly cap: number) {
    super(`You've made ${cap} missions today — the free daily limit. Replay a saved mission, or come back tomorrow.`);
  }
}

/**
 * Reserve one mission generation against the daily cap. The counter lives in users/{uid} and the
 * security rules enforce it server-side (+1 per write, max 10, 24 h windows). If Firestore can't be
 * reached, generation is allowed (App Check and AI Logic's per-user limits still apply).
 */
export async function reserveGeneration(cap: number): Promise<void> {
  const uid = auth.currentUser?.uid;
  // The cap protects cloud quota; offline, missions are written on the device and cost nothing.
  if (!uid || (typeof navigator !== "undefined" && navigator.onLine === false)) return;
  const ref = doc(firestore(), "users", uid);
  const { language, level } = getProgress().settings;
  try {
    await runTransaction(firestore(), async (tx) => {
      const snap = await tx.get(ref);
      const d = snap.data() as { genWindowStart?: Timestamp; genCount?: number } | undefined;
      const windowAge = d?.genWindowStart ? Date.now() - d.genWindowStart.toMillis() : Infinity;
      if (!d || windowAge >= 24 * 3_600_000) {
        tx.set(ref, { language, level, genWindowStart: serverTimestamp(), genCount: 1 }, { merge: true });
        return;
      }
      if ((d.genCount ?? 0) >= cap) throw new CapReachedError(cap);
      tx.update(ref, { genCount: (d.genCount ?? 0) + 1 });
    });
  } catch (e) {
    if (e instanceof CapReachedError) throw e;
    console.warn("Couldn't check the daily cap; continuing", e);
  }
}
