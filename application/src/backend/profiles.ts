import {
  doc,
  documentId,
  getDoc,
  getDocs,
  collection,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import { generateCode, isValidCode, normalizeCode } from '../domain/codes.ts';
import { EMPTY_STREAK } from '../domain/streaks.ts';
import { AppError, LIMITS, type Profile } from './types.ts';

export function cleanName(input: string): string {
  return input.replace(/\s+/g, ' ').trim().slice(0, LIMITS.name);
}

export function toProfile(uid: string, data: Record<string, unknown> | undefined): Profile | null {
  if (!data || typeof data.name !== 'string') return null;
  return {
    uid,
    name: data.name,
    friendCode: typeof data.friendCode === 'string' ? data.friendCode : '',
    streak: (data.streak as Profile['streak']) ?? EMPTY_STREAK,
    createdAt: (data.createdAt as Profile['createdAt']) ?? null,
  };
}

export async function getProfile(db: Firestore, uid: string): Promise<Profile | null> {
  const snap = await getDoc(doc(db, 'users', uid));
  return snap.exists() ? toProfile(uid, snap.data()) : null;
}

/**
 * Makes the profile and claims a friend code in one transaction. Codes are claimed by
 * creating friendCodes/{code}; a taken code is retried with a new one.
 */
export async function createProfile(db: Firestore, uid: string, rawName: string, random = Math.random): Promise<Profile> {
  const name = cleanName(rawName);
  if (!name) throw new AppError('Add your name so your group knows who read.');
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const code = generateCode(random);
    const made = await runTransaction(db, async (tx) => {
      const existing = await tx.get(doc(db, 'users', uid));
      if (existing.exists()) return toProfile(uid, existing.data());
      const codeRef = doc(db, 'friendCodes', code);
      if ((await tx.get(codeRef)).exists()) return null;
      tx.set(codeRef, { uid });
      tx.set(doc(db, 'users', uid), { name, friendCode: code, streak: EMPTY_STREAK, createdAt: serverTimestamp() });
      return { uid, name, friendCode: code, streak: EMPTY_STREAK } satisfies Profile;
    });
    if (made) return made;
  }
  throw new AppError('Could not set up your friend code. Try again.');
}

export async function renameProfile(db: Firestore, uid: string, rawName: string): Promise<void> {
  const name = cleanName(rawName);
  if (!name) throw new AppError('Your name can’t be empty.');
  await updateDoc(doc(db, 'users', uid), { name });
}

/** The uid behind a friend code, or null. */
export async function lookupFriendCode(db: Firestore, rawCode: string): Promise<string | null> {
  const code = normalizeCode(rawCode);
  if (!isValidCode(code)) return null;
  const snap = await getDoc(doc(db, 'friendCodes', code));
  const uid = snap.exists() ? snap.data().uid : null;
  return typeof uid === 'string' ? uid : null;
}

/** Profiles for a set of uids, read 30 at a time. Missing profiles are left out. */
export async function getProfiles(db: Firestore, uids: readonly string[]): Promise<Record<string, Profile>> {
  const unique = [...new Set(uids)].filter(Boolean);
  const out: Record<string, Profile> = {};
  for (let i = 0; i < unique.length; i += 30) {
    const chunk = unique.slice(i, i + 30);
    const snap = await getDocs(query(collection(db, 'users'), where(documentId(), 'in', chunk)));
    for (const d of snap.docs) {
      const p = toProfile(d.id, d.data());
      if (p) out[d.id] = p;
    }
  }
  return out;
}
