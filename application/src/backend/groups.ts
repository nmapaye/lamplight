import {
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import { generateCode, isValidCode, normalizeCode } from '../domain/codes.ts';
import type { DayKey } from '../domain/dates.ts';
import { MAX_GROUP_SIZE, cleanGroupName } from '../domain/groups.ts';
import { EMPTY_STREAK, type Streak } from '../domain/streaks.ts';
import { AppError, type Group } from './types.ts';

export const MAX_WEEKLY_STAKE_LENGTH = 120;

type ReadingTarget = { days: number; stake: string };

export type ReadingGoal = ReadingTarget & { memberIds?: string[] };

export function watchReadingGoal(
  db: Firestore,
  groupId: string,
  weekStart: DayKey,
  onChange: (goal: ReadingGoal | null) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(doc(db, 'groups', groupId, 'readingWeeks', weekStart), (snapshot) => {
    const data = snapshot.data();
    onChange(data ? { days: data.days, stake: data.stake, memberIds: data.memberIds } : null);
  }, onError);
}

export async function saveReadingGoal(db: Firestore, group: Group, weekStart: DayKey, goal: ReadingTarget) {
  if (!Number.isInteger(goal.days) || goal.days < 1 || goal.days > 7) {
    throw new AppError('Choose a goal between 1 and 7 days.');
  }
  await setDoc(doc(db, 'groups', group.id, 'readingWeeks', weekStart), {
    days: goal.days,
    stake: goal.stake.trim().slice(0, MAX_WEEKLY_STAKE_LENGTH),
    memberIds: group.memberIds,
  });
}

export function toGroup(id: string, data: Record<string, unknown>): Group {
  return {
    id,
    name: String(data.name ?? 'Group'),
    ownerId: String(data.ownerId ?? ''),
    memberIds: Array.isArray(data.memberIds) ? (data.memberIds as string[]) : [],
    inviteCode: String(data.inviteCode ?? ''),
    streak: (data.streak as Streak) ?? EMPTY_STREAK,
    createdAt: (data.createdAt as Group['createdAt']) ?? null,
  };
}

function isPermissionError(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { code?: string }).code === 'permission-denied';
}

/** Creates a group with you as its first member, and claims its invite code. */
export async function createGroup(db: Firestore, me: string, rawName: string, random = Math.random): Promise<Group> {
  const name = cleanGroupName(rawName);
  if (!name) throw new AppError('Give the group a name.');
  const ref = doc(collection(db, 'groups'));
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const code = generateCode(random);
    const made = await runTransaction(db, async (tx) => {
      const codeRef = doc(db, 'groupCodes', code);
      if ((await tx.get(codeRef)).exists()) return false;
      tx.set(ref, { name, ownerId: me, memberIds: [me], inviteCode: code, streak: EMPTY_STREAK, createdAt: serverTimestamp() });
      tx.set(codeRef, { groupId: ref.id });
      return true;
    });
    if (made) return { id: ref.id, name, ownerId: me, memberIds: [me], inviteCode: code, streak: EMPTY_STREAK };
  }
  throw new AppError('Could not make an invite code for the group. Try again.');
}

/** Joins the group behind an invite code. Returns the group id. */
export async function joinGroupByCode(db: Firestore, me: string, rawCode: string): Promise<string> {
  const code = normalizeCode(rawCode);
  if (!isValidCode(code)) throw new AppError('Group codes are 6 letters and numbers.', 'invalid');
  const codeSnap = await getDoc(doc(db, 'groupCodes', code));
  const groupId = codeSnap.exists() ? (codeSnap.data().groupId as string) : null;
  if (!groupId) throw new AppError('No group has that code. Ask for a new one.', 'not-found');
  try {
    await updateDoc(doc(db, 'groups', groupId), { memberIds: arrayUnion(me), [`joins.${me}`]: code });
  } catch (e) {
    if (isPermissionError(e)) {
      throw new AppError(`That group is full (${MAX_GROUP_SIZE} people) or its code has changed.`, 'full');
    }
    throw e;
  }
  return groupId;
}

/**
 * Adds friends to a group, one at a time (the rules check each one is your friend).
 * Stops at the twelve-person limit and returns who was added and who didn't fit.
 */
export async function addMembers(
  db: Firestore,
  me: string,
  groupId: string,
  friendIds: readonly string[],
): Promise<{ added: string[]; full: string[]; failed: string[] }> {
  const added: string[] = [];
  const full: string[] = [];
  const failed: string[] = [];
  const ref = doc(db, 'groups', groupId);
  for (const uid of friendIds) {
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new AppError('This group no longer exists.');
    const group = toGroup(snap.id, snap.data());
    if (group.memberIds.includes(uid)) continue;
    if (group.memberIds.length >= MAX_GROUP_SIZE) {
      full.push(uid);
      continue;
    }
    try {
      await updateDoc(ref, { memberIds: arrayUnion(uid) });
      added.push(uid);
    } catch (e) {
      if (!isPermissionError(e)) throw e;
      failed.push(uid);
    }
  }
  return { added, full, failed };
}

/** Leaves a group. An owner hands the group to the next member; the last member deletes it. */
export async function leaveGroup(db: Firestore, me: string, groupId: string): Promise<void> {
  const ref = doc(db, 'groups', groupId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;
  const group = toGroup(snap.id, snap.data());
  const rest = group.memberIds.filter((id) => id !== me);
  if (rest.length === 0) {
    await deleteGroup(db, group);
    return;
  }
  if (group.ownerId === me) {
    await updateDoc(ref, { memberIds: arrayRemove(me), ownerId: rest[0] });
  } else {
    await updateDoc(ref, { memberIds: arrayRemove(me) });
  }
}

export async function removeMember(db: Firestore, groupId: string, uid: string): Promise<void> {
  await updateDoc(doc(db, 'groups', groupId), { memberIds: arrayRemove(uid) });
}

export async function renameGroup(db: Firestore, groupId: string, rawName: string): Promise<void> {
  const name = cleanGroupName(rawName);
  if (!name) throw new AppError('Give the group a name.');
  await updateDoc(doc(db, 'groups', groupId), { name });
}

/** Swaps the invite code, so the old one stops working. Owner only. */
export async function newInviteCode(db: Firestore, group: Group, random = Math.random): Promise<string> {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const code = generateCode(random);
    const ok = await runTransaction(db, async (tx) => {
      const codeRef = doc(db, 'groupCodes', code);
      if ((await tx.get(codeRef)).exists()) return false;
      tx.set(codeRef, { groupId: group.id });
      tx.update(doc(db, 'groups', group.id), { inviteCode: code });
      tx.delete(doc(db, 'groupCodes', group.inviteCode));
      return true;
    });
    if (ok) return code;
  }
  throw new AppError('Could not make a new code. Try again.');
}

export async function deleteGroup(db: Firestore, group: Group): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'groupCodes', group.inviteCode));
  batch.delete(doc(db, 'groups', group.id));
  await batch.commit();
}

export function watchMyGroups(
  db: Firestore,
  me: string,
  onChange: (groups: Group[]) => void,
  onError?: (e: Error) => void,
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'groups'), where('memberIds', 'array-contains', me)),
    (snap) => onChange(snap.docs.map((d) => toGroup(d.id, d.data())).sort((a, b) => a.name.localeCompare(b.name))),
    onError,
  );
}

export async function getMyGroups(db: Firestore, me: string): Promise<Group[]> {
  const snap = await getDocs(query(collection(db, 'groups'), where('memberIds', 'array-contains', me)));
  return snap.docs.map((d) => toGroup(d.id, d.data()));
}
