import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
  type DocumentData,
  type QueryDocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { addDays, type DayKey } from '../domain/dates.ts';
import { dayStatus, groupCheckInId } from '../domain/groups.ts';
import { hasStoredExtraPhotos, normalizeCheckInPhotos, splitCheckInPhotos, totalPhotoChars } from '../domain/photos.ts';
import { extendStreak, streakFromDays, type Streak } from '../domain/streaks.ts';
import { toGroup } from './groups.ts';
import { AppError, LIMITS, type CheckIn, type CheckInInput, type Comment, type Group } from './types.ts';

export function toCheckIn(id: string, data: Record<string, unknown>): CheckIn {
  const photos = normalizeCheckInPhotos(data);
  return {
    id,
    uid: String(data.uid ?? ''),
    day: String(data.day ?? ''),
    passage: (data.passage as CheckIn['passage']) ?? null,
    note: typeof data.note === 'string' ? data.note : null,
    photo: photos[0] ?? null,
    photos,
    createdAt: (data.createdAt as CheckIn['createdAt']) ?? null,
    groupId: typeof data.groupId === 'string' ? data.groupId : undefined,
    reactions: (data.reactions as Record<string, string>) ?? {},
    commentCount: typeof data.commentCount === 'number' ? data.commentCount : 0,
  };
}

function cleanInput(input: CheckInInput): {
  day: DayKey;
  passage: CheckInInput['passage'];
  note: string | null;
  photo: string | null;
  extraPhotos: string[];
} {
  const note = input.note?.trim() ? input.note.trim().slice(0, LIMITS.note) : null;
  const rawPhotos = input.photos !== undefined ? [...input.photos] : input.photo ? [input.photo] : [];
  if (rawPhotos.length > LIMITS.maxPhotos) throw new AppError(`You can add up to ${LIMITS.maxPhotos} photos.`);
  if (rawPhotos.some((p) => typeof p !== 'string' || p.length === 0)) {
    throw new AppError('One of the photos couldn’t be read. Try again.');
  }
  if (totalPhotoChars(rawPhotos) > LIMITS.photo) {
    throw new AppError('Those photos are too large together. Remove one or try another.');
  }
  if (!input.passage && !note && rawPhotos.length === 0) throw new AppError('Add a photo, a passage or a note to check in.');
  return { day: input.day, passage: input.passage, note, ...splitCheckInPhotos(rawPhotos) };
}

/**
 * Checks you in for a day: your own record (seen by friends) plus a copy in each group
 * (where members react and comment). Then extends your streak, and each group's streak when
 * this check-in completes the day for everyone.
 */
export async function checkIn(db: Firestore, me: string, raw: CheckInInput, groupIds: readonly string[]): Promise<void> {
  const input = cleanInput(raw);
  const basePayload = {
    uid: me,
    day: input.day,
    passage: input.passage,
    note: input.note,
    photo: input.photo,
    createdAt: serverTimestamp(),
  };
  const personalRef = doc(db, 'users', me, 'checkins', input.day);
  const existingPersonal = await getDoc(personalRef);
  const personalHadExtras = existingPersonal.exists() && hasStoredExtraPhotos(existingPersonal.data());
  const personalPayload =
    input.extraPhotos.length > 0 || personalHadExtras
      ? { ...basePayload, extraPhotos: input.extraPhotos }
      : basePayload;

  const batch = writeBatch(db);
  batch.set(personalRef, personalPayload);
  for (const gid of groupIds) {
    const ref = doc(db, 'groups', gid, 'checkins', groupCheckInId(me, input.day));
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const groupHadExtras = hasStoredExtraPhotos(existing.data());
      if (input.extraPhotos.length > 0 || groupHadExtras) {
        batch.update(ref, {
          passage: input.passage,
          note: input.note,
          photo: input.photo,
          extraPhotos: input.extraPhotos,
        });
      } else {
        batch.update(ref, { passage: input.passage, note: input.note, photo: input.photo });
      }
    } else if (input.extraPhotos.length > 0) {
      batch.set(ref, { ...basePayload, extraPhotos: input.extraPhotos, groupId: gid, reactions: {}, commentCount: 0 });
    } else {
      batch.set(ref, { ...basePayload, groupId: gid, reactions: {}, commentCount: 0 });
    }
  }
  await batch.commit();
  await refreshMyStreak(db, me, input.day);
  for (const gid of groupIds) await completeGroupDay(db, gid, input.day);
}

/** Recomputes your stored streak from your last 400 days of check-ins. */
export async function refreshMyStreak(db: Firestore, me: string, today: DayKey): Promise<Streak> {
  const snap = await getDocs(
    query(collection(db, 'users', me, 'checkins'), where('day', '>=', addDays(today, -400)), orderBy('day', 'desc')),
  );
  const days = snap.docs.map((d) => String(d.data().day));
  const latest = days[0] ?? null;
  const count = latest ? streakFromDays(days, latest) : 0;
  const streak: Streak = latest ? { count, lastDay: latest } : { count: 0, lastDay: null };
  await updateDoc(doc(db, 'users', me), { streak });
  return streak;
}

/** Extends the group streak when every member has checked in for `day`. */
export async function completeGroupDay(db: Firestore, groupId: string, day: DayKey): Promise<boolean> {
  const groupRef = doc(db, 'groups', groupId);
  const marks = await getDocs(query(collection(db, 'groups', groupId, 'checkins'), where('day', '==', day)));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(groupRef);
    if (!snap.exists()) return false;
    const group = toGroup(snap.id, snap.data());
    const status = dayStatus(
      group.memberIds,
      marks.docs.map((d) => ({ uid: String(d.data().uid), day })),
      day,
    );
    if (!status.everyone || group.streak.lastDay === day) return false;
    tx.update(groupRef, { streak: extendStreak(group.streak, day) });
    return true;
  });
}

/** Takes back a check-in for a day, everywhere it was shared. */
export async function undoCheckIn(db: Firestore, me: string, day: DayKey, groupIds: readonly string[]): Promise<void> {
  await deleteDoc(doc(db, 'users', me, 'checkins', day));
  for (const gid of groupIds) {
    await deleteDoc(doc(db, 'groups', gid, 'checkins', groupCheckInId(me, day)));
  }
  await refreshMyStreak(db, me, day);
}

/** Copies today's check-in into a group you just joined, so the group sees you read. */
export async function shareCheckInWithGroup(db: Firestore, me: string, day: DayKey, groupId: string): Promise<boolean> {
  const mine = await getDoc(doc(db, 'users', me, 'checkins', day));
  if (!mine.exists()) return false;
  const c = toCheckIn(mine.id, mine.data());
  const ref = doc(db, 'groups', groupId, 'checkins', groupCheckInId(me, day));
  if ((await getDoc(ref)).exists()) return false;
  const extraPhotos = c.photos.slice(1);
  const batch = writeBatch(db);
  batch.set(ref, {
    uid: me,
    day,
    passage: c.passage,
    note: c.note,
    photo: c.photo,
    ...(extraPhotos.length > 0 ? { extraPhotos } : {}),
    createdAt: serverTimestamp(),
    groupId,
    reactions: {},
    commentCount: 0,
  });
  await batch.commit();
  await completeGroupDay(db, groupId, day);
  return true;
}

export async function getMyCheckIn(db: Firestore, me: string, day: DayKey): Promise<CheckIn | null> {
  const snap = await getDoc(doc(db, 'users', me, 'checkins', day));
  return snap.exists() ? toCheckIn(snap.id, snap.data()) : null;
}

export type HistoryCursor = QueryDocumentSnapshot<DocumentData>;

/** Read history in small batches, including days with multiple group check-ins. */
export async function checkInHistory(
  db: Firestore,
  me: string,
  groupId: string | undefined,
  cursor: HistoryCursor | null,
): Promise<{ items: CheckIn[]; next: HistoryCursor | null }> {
  const pageSize = 20;
  const source = groupId
    ? collection(db, 'groups', groupId, 'checkins')
    : collection(db, 'users', me, 'checkins');
  const ordered = query(source, orderBy('day', 'desc'));
  const page = await getDocs(cursor ? query(ordered, startAfter(cursor), limit(pageSize + 1)) : query(ordered, limit(pageSize + 1)));
  const docs = page.docs.slice(0, pageSize);
  return {
    items: docs.map((d) => toCheckIn(d.id, d.data())),
    next: page.size > pageSize ? docs[pageSize - 1] : null,
  };
}

/** Your own check-in days from `from` on, newest first. */
export function watchMyCheckIns(
  db: Firestore,
  me: string,
  from: DayKey,
  onChange: (items: CheckIn[]) => void,
  onError?: (e: Error) => void,
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'users', me, 'checkins'), where('day', '>=', from), orderBy('day', 'desc')),
    (snap) => onChange(snap.docs.map((d) => toCheckIn(d.id, d.data()))),
    onError,
  );
}

/** A group's check-ins from `from` on (a week is at most 84 for twelve people). */
export function watchGroupCheckIns(
  db: Firestore,
  groupId: string,
  from: DayKey,
  onChange: (items: CheckIn[]) => void,
  onError?: (e: Error) => void,
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'groups', groupId, 'checkins'), where('day', '>=', from), orderBy('day', 'desc')),
    (snap) => onChange(snap.docs.map((d) => toCheckIn(d.id, d.data()))),
    onError,
  );
}

export function watchGroupWeek(
  db: Firestore,
  groupId: string,
  start: DayKey,
  end: DayKey,
  onChange: (items: CheckIn[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'groups', groupId, 'checkins'), where('day', '>=', start), where('day', '<=', end)),
    (snapshot) => onChange(snapshot.docs.map((item) => toCheckIn(item.id, item.data()))),
    onError,
  );
}

export async function recentGroupCheckIns(db: Firestore, groupId: string, count = 30): Promise<CheckIn[]> {
  const snap = await getDocs(
    query(collection(db, 'groups', groupId, 'checkins'), orderBy('createdAt', 'desc'), limit(count)),
  );
  return snap.docs.map((d) => toCheckIn(d.id, d.data()));
}

export async function recentFriendCheckIns(db: Firestore, friendId: string, count = 10): Promise<CheckIn[]> {
  const snap = await getDocs(query(collection(db, 'users', friendId, 'checkins'), orderBy('day', 'desc'), limit(count)));
  return snap.docs.map((d) => toCheckIn(d.id, d.data()));
}

/** Sets your reaction on a group check-in, or clears it with null. */
export async function react(db: Firestore, me: string, groupId: string, checkInId: string, emoji: string | null) {
  await updateDoc(doc(db, 'groups', groupId, 'checkins', checkInId), {
    [`reactions.${me}`]: emoji ?? deleteField(),
  });
}

export async function addComment(db: Firestore, me: string, groupId: string, checkInId: string, raw: string, replyTo?: string) {
  const text = raw.trim().slice(0, LIMITS.comment);
  if (!text) return;
  const parent = doc(db, 'groups', groupId, 'checkins', checkInId);
  const batch = writeBatch(db);
  batch.set(doc(collection(parent, 'comments')), {
    uid: me, text, createdAt: serverTimestamp(), ...(replyTo ? { replyTo } : {}),
  });
  batch.update(parent, { commentCount: increment(1) });
  await batch.commit();
}

export async function deleteComment(db: Firestore, groupId: string, checkInId: string, commentId: string) {
  const parent = doc(db, 'groups', groupId, 'checkins', checkInId);
  const batch = writeBatch(db);
  batch.delete(doc(parent, 'comments', commentId));
  batch.update(parent, { commentCount: increment(-1) });
  await batch.commit();
}

export function watchComments(
  db: Firestore,
  groupId: string,
  checkInId: string,
  onChange: (items: Comment[]) => void,
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'groups', groupId, 'checkins', checkInId, 'comments'), orderBy('createdAt', 'asc')),
    (snap) =>
      onChange(
        snap.docs.map((d) => ({
          id: d.id,
          uid: String(d.data().uid),
          text: String(d.data().text),
          createdAt: d.data().createdAt ?? null,
          replyTo: typeof d.data().replyTo === 'string' ? d.data().replyTo : undefined,
        })),
      ),
  );
}

export type { Group };
