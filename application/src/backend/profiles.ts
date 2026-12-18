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
import { isValidUsername, normalizeUsername, usernameProblem } from '../domain/usernames.ts';
import { EMPTY_STREAK } from '../domain/streaks.ts';
import { syncMyName } from './groups.ts';
import { AppError, LIMITS, refuseBlockedLanguage, type Profile } from './types.ts';

export function cleanName(input: string): string {
  return input.replace(/\s+/g, ' ').trim().slice(0, LIMITS.name);
}

export function toProfile(uid: string, data: Record<string, unknown> | undefined): Profile | null {
  if (!data || typeof data.name !== 'string') return null;
  return {
    uid,
    name: data.name,
    friendCode: typeof data.friendCode === 'string' ? data.friendCode : '',
    username: typeof data.username === 'string' ? data.username : null,
    streak: (data.streak as Profile['streak']) ?? EMPTY_STREAK,
    photo: typeof data.photo === 'string' ? data.photo : null,
    verse: typeof data.verse === 'string' && data.verse ? data.verse : null,
    createdAt: (data.createdAt as Profile['createdAt']) ?? null,
  };
}

export async function getProfile(db: Firestore, uid: string): Promise<Profile | null> {
  const snap = await getDoc(doc(db, 'users', uid));
  return snap.exists() ? toProfile(uid, snap.data()) : null;
}

/**
 * Makes the profile and claims a friend code, and the username if one is given, in one
 * transaction. Codes are claimed by creating friendCodes/{code}; a taken code is retried with a
 * new one. A taken username is an error.
 */
export async function createProfile(db: Firestore, uid: string, rawName: string, random = Math.random, rawUsername?: string): Promise<Profile> {
  const name = cleanName(rawName);
  if (!name) throw new AppError('Add your name so your group knows who read.');
  const username = rawUsername === undefined ? null : normalizeUsername(rawUsername);
  const problem = username === null ? null : usernameProblem(username);
  if (problem) throw new AppError(problem, 'invalid');
  refuseBlockedLanguage(name, username);
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const code = generateCode(random);
    const made = await runTransaction(db, async (tx) => {
      const existing = await tx.get(doc(db, 'users', uid));
      if (existing.exists()) return toProfile(uid, existing.data());
      const codeRef = doc(db, 'friendCodes', code);
      if ((await tx.get(codeRef)).exists()) return null;
      const claimRef = username === null ? null : doc(db, 'usernames', username);
      const claim = claimRef ? await tx.get(claimRef) : null;
      if (claim?.exists() && claim.data().uid !== uid) throw new AppError('That username is taken. Try another.', 'taken');
      tx.set(codeRef, { uid });
      if (claimRef && !claim?.exists()) tx.set(claimRef, { uid });
      tx.set(doc(db, 'users', uid), {
        name,
        friendCode: code,
        ...(username === null ? {} : { username }),
        streak: EMPTY_STREAK,
        photo: null,
        createdAt: serverTimestamp(),
      });
      return { uid, name, friendCode: code, username, streak: EMPTY_STREAK, photo: null, verse: null } satisfies Profile;
    });
    if (made) return made;
  }
  throw new AppError('Could not set up your friend code. Try again.');
}

/** Renames you, here and on your place in each group's member list. */
export async function renameProfile(db: Firestore, uid: string, rawName: string, groupIds: readonly string[] = []): Promise<void> {
  const name = cleanName(rawName);
  if (!name) throw new AppError('Your name can’t be empty.');
  refuseBlockedLanguage(name);
  await updateDoc(doc(db, 'users', uid), { name });
  await syncMyName(db, uid, name, groupIds);
}

/** Sets the favorite verse on your profile, or clears it. */
export async function setFavoriteVerse(db: Firestore, uid: string, raw: string | null): Promise<void> {
  const verse = raw?.trim().replace(/\s+/g, ' ').slice(0, LIMITS.verse) || null;
  refuseBlockedLanguage(verse);
  await updateDoc(doc(db, 'users', uid), { verse });
}

/** Sets or clears your profile picture (a small square JPEG as base64). */
export async function setProfilePhoto(db: Firestore, uid: string, photo: string | null): Promise<void> {
  if (photo && photo.length > LIMITS.avatar) throw new AppError('That picture is too large. Try another.');
  await updateDoc(doc(db, 'users', uid), { photo });
}

/**
 * Sets or changes your username: claims usernames/{name} and frees the one you had, in one
 * transaction. Returns the username as saved.
 */
export async function setUsername(db: Firestore, uid: string, raw: string): Promise<string> {
  const name = normalizeUsername(raw);
  const problem = usernameProblem(name);
  if (problem) throw new AppError(problem, 'invalid');
  refuseBlockedLanguage(name);
  await runTransaction(db, async (tx) => {
    const userRef = doc(db, 'users', uid);
    const claimRef = doc(db, 'usernames', name);
    const [mine, claim] = [await tx.get(userRef), await tx.get(claimRef)];
    if (claim.exists() && claim.data().uid !== uid) throw new AppError('That username is taken. Try another.', 'taken');
    const old: unknown = mine.data()?.username;
    if (old === name) return;
    if (!claim.exists()) tx.set(claimRef, { uid });
    tx.update(userRef, { username: name });
    if (typeof old === 'string') tx.delete(doc(db, 'usernames', old));
  });
  return name;
}

/** The uid behind a username, with or without its @, or null. */
export async function lookupUsername(db: Firestore, raw: string): Promise<string | null> {
  const name = normalizeUsername(raw);
  if (!isValidUsername(name)) return null;
  const snap = await getDoc(doc(db, 'usernames', name));
  const uid = snap.exists() ? snap.data().uid : null;
  return typeof uid === 'string' ? uid : null;
}

/**
 * The uid behind a friend code or a username, or null. A code is tried first; anything
 * starting with @ is only read as a username.
 */
export async function lookupPerson(db: Firestore, raw: string): Promise<string | null> {
  const text = raw.trim();
  if (!text.startsWith('@')) {
    const byCode = await lookupFriendCode(db, text);
    if (byCode) return byCode;
  }
  return lookupUsername(db, text);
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
