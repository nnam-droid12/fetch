import { deleteField, doc, getDoc, onSnapshot, runTransaction, serverTimestamp, setDoc, updateDoc, type Unsubscribe } from "firebase/firestore";
import { auth, ensureSignedIn } from "../firebase";
import { firestore } from "../progress/sync";

/**
 * Co-op rooms (Firestore realtime). Shape is shared with Android (android/.../coop/Room.kt);
 * firestore.rules enforces who may read and change what.
 */
export type Phase = "brief" | "said" | "done";
export interface Device {
  platform: "web" | "android";
  onDevice: boolean;
  label: string;
}
export interface Room {
  code: string;
  host: string;
  guest: string | null;
  status: "lobby" | "playing" | "done";
  language: string;
  missionId: string;
  step: number;
  phase: Phase;
  heard?: string;
  devices: Record<string, Device>;
}

/** Who gives the instruction this round: the host on even steps, the guest on odd ones. */
export const handlerOf = (r: Pick<Room, "host" | "guest" | "step">) => (r.step % 2 === 0 ? r.host : (r.guest ?? r.host));

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I: easy to read aloud
export function newCode(rand: () => number = Math.random): string {
  return Array.from({ length: 5 }, () => ALPHABET[Math.floor(rand() * ALPHABET.length)]).join("");
}

async function uid(): Promise<string> {
  const { user, error } = await ensureSignedIn();
  if (!user) throw new Error(`Couldn't sign in (${error ?? "unknown"})`);
  return user.uid;
}

export async function createRoom(language: string, missionId: string, device: Device): Promise<string> {
  const me = await uid();
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newCode();
    const ref = doc(firestore(), "rooms", code);
    const exists = await getDoc(ref).then((s) => s.exists()).catch(() => false);
    if (exists) continue;
    await setDoc(ref, {
      host: me,
      guest: null,
      status: "lobby",
      language,
      missionId,
      step: 0,
      phase: "brief",
      devices: { [me]: device },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return code;
  }
  throw new Error("Couldn't find a free room code; try again.");
}

export async function joinRoom(code: string, device: Device): Promise<void> {
  const me = await uid();
  const ref = doc(firestore(), "rooms", code.toUpperCase());
  const snap = await getDoc(ref).catch(() => null);
  if (!snap?.exists()) throw new Error("No room with that code. Check the letters with your partner.");
  const r = snap.data() as Omit<Room, "code">;
  if (r.host === me || r.guest === me) return;
  if (r.guest) throw new Error("That room already has two players.");
  await updateDoc(ref, { guest: me, [`devices.${me}`]: device, updatedAt: serverTimestamp() });
}

export function watchRoom(code: string, onRoom: (r: Room | null) => void, onError: (e: Error) => void): Unsubscribe {
  return onSnapshot(
    doc(firestore(), "rooms", code),
    (s) => onRoom(s.exists() ? ({ code, ...(s.data() as Omit<Room, "code">) } as Room) : null),
    (e) => onError(e),
  );
}

const ref = (code: string) => doc(firestore(), "rooms", code);

export const startGame = (code: string, missionId: string, language: string) =>
  updateDoc(ref(code), { status: "playing", missionId, language, step: 0, phase: "brief", heard: deleteField(), updatedAt: serverTimestamp() });

export const markSaid = (code: string, heard: string) => updateDoc(ref(code), { phase: "said", heard: heard.slice(0, 300), updatedAt: serverTimestamp() });

/** The Agent's camera verified the step: advance exactly once even if both devices race. */
export async function markDone(code: string, step: number, lastStep: number): Promise<void> {
  await runTransaction(firestore(), async (tx) => {
    const snap = await tx.get(ref(code));
    const r = snap.data() as Room | undefined;
    if (!r || r.step !== step) return;
    if (step >= lastStep) tx.update(ref(code), { status: "done", phase: "done", updatedAt: serverTimestamp() });
    else tx.update(ref(code), { step: step + 1, phase: "brief", heard: deleteField(), updatedAt: serverTimestamp() });
  });
}

export const leaveRoom = async (r: Room) => {
  if (auth.currentUser?.uid === r.host) await updateDoc(ref(r.code), { status: "done", updatedAt: serverTimestamp() }).catch(() => {});
};
