// A check-in is one person's reading for one day. Your own copy lives in users/{uid}/checkins
// (friends see it); each group you share it with gets a copy in groups/{gid}/checkins, plus a
// mark in groups/{gid}/days/{day}.readers, written in the same batch. The day documents are how
// a group of any size knows who read without loading every check-in.
//
// Photos are documents of their own under each check-in, photos/{0|1|2}, so lists, streaks and
// calendars read check-ins without them. Others can read a photo for LIMITS.photoDays after it
// was posted. Then the poster's app deletes it (clearExpiredPhotos) and shows them the copy it
// kept on their phone.
import {
  collection,
  collectionGroup,
  deleteField,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  getDocFromServer,
  getDocsFromServer,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentReference,
  type DocumentSnapshot,
  type FieldValue,
  type Firestore,
  type DocumentData,
  type QueryDocumentSnapshot,
  type Transaction,
  type Unsubscribe,
  type WriteBatch,
} from 'firebase/firestore';
import { addDays, type DayKey } from '../domain/dates.ts';
import { groupCheckInId } from '../domain/groups.ts';
import { makePassage, type Passage } from '../domain/passages.ts';
import { streakFromDays, type Streak } from '../domain/streaks.ts';
import { addToMyStats } from './settings.ts';
import {
  AppError,
  isPermissionError,
  LIMITS,
  refuseBlockedLanguage,
  type CheckIn,
  type CheckInInput,
  type Comment,
  type Group,
  type PhotoInput,
} from './types.ts';

const DAY_MS = 86_400_000;

function isCount(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v > 0;
}

/**
 * A stored passage, or null when it isn't one: a known book, chapters as whole numbers from 1,
 * and verses, if any, the same. Any member can write a group's check-ins, so what's stored isn't
 * taken on trust. Chapters and verses are clamped into the book, as makePassage does.
 */
export function readPassage(v: unknown): Passage | null {
  if (typeof v !== 'object' || v === null) return null;
  const { book, from, to, verses } = v as Record<string, unknown>;
  if (typeof book !== 'string' || !isCount(from) || !isCount(to)) return null;
  if (verses === undefined || verses === null) return makePassage(book, from, to);
  if (typeof verses !== 'object') return null;
  const range = verses as Record<string, unknown>;
  if (!isCount(range.from) || !isCount(range.to)) return null;
  return makePassage(book, from, to, { from: range.from, to: range.to });
}

/** A check-in's passages, leaving out any that aren't well formed. */
function readPassages(data: Record<string, unknown>): Passage[] {
  // Check-ins from the first build stored a single passage.
  const stored: unknown[] = Array.isArray(data.passages) ? data.passages : data.passage ? [data.passage] : [];
  return stored.flatMap((p) => readPassage(p) ?? []).slice(0, LIMITS.passages);
}

/** Photos kept inside the check-in by builds before photos had their own documents. */
function readInlinePhotos(data: Record<string, unknown>): string[] {
  if (Array.isArray(data.photos)) return data.photos.filter((p): p is string => typeof p === 'string');
  // Check-ins before multiple photos stored one.
  return typeof data.photo === 'string' ? [data.photo] : [];
}

function isTimestamp(v: unknown): v is Timestamp {
  return typeof v === 'object' && v !== null && typeof (v as Timestamp).toMillis === 'function';
}

export function toCheckIn(id: string, data: Record<string, unknown>): CheckIn {
  return {
    id,
    uid: String(data.uid ?? ''),
    day: String(data.day ?? ''),
    passages: readPassages(data),
    note: typeof data.note === 'string' ? data.note : null,
    photoCount: typeof data.photoCount === 'number' ? data.photoCount : 0,
    photosPostedAt: isTimestamp(data.photosPostedAt) ? data.photosPostedAt : null,
    inlinePhotos: readInlinePhotos(data),
    createdAt: isTimestamp(data.createdAt) ? data.createdAt : null,
    groupId: typeof data.groupId === 'string' ? data.groupId : undefined,
    reactions: (data.reactions as Record<string, string>) ?? {},
    commentCount: typeof data.commentCount === 'number' ? data.commentCount : 0,
  };
}

export function cleanCheckIn(input: CheckInInput): CheckInInput {
  const note = input.note?.trim() ? input.note.trim().slice(0, LIMITS.note) : null;
  if (input.photos.length > LIMITS.photos) throw new AppError(`A quiet time holds up to ${LIMITS.photos} photos.`);
  if (input.photos.some((p) => p.base64.length > LIMITS.photo)) throw new AppError('That photo is too large. Try another.');
  const passages = input.passages.slice(0, LIMITS.passages);
  if (passages.length === 0 && !note && input.photos.length === 0) throw new AppError('Add a photo, a passage or a note to check in.');
  refuseBlockedLanguage(note);
  return { day: input.day, passages, note, photos: input.photos, ...(input.addingTo ? { addingTo: input.addingTo } : {}) };
}

function dayRef(db: Firestore, groupId: string, day: DayKey) {
  return doc(db, 'groups', groupId, 'days', day);
}

// The photo and reader writes are shared by batches and transactions.
type CopyWriter = {
  set(ref: DocumentReference, data: DocumentData): void;
  set(ref: DocumentReference, data: DocumentData, options: { merge: true }): void;
  delete(ref: DocumentReference): void;
};

function markRead(batch: CopyWriter, db: Firestore, me: string, groupId: string, day: DayKey) {
  batch.set(dayRef(db, groupId, day), { readers: { [me]: true } }, { merge: true });
}

function unmarkRead(batch: CopyWriter, db: Firestore, me: string, groupId: string, day: DayKey) {
  batch.set(dayRef(db, groupId, day), { readers: { [me]: deleteField() } }, { merge: true });
}

/** Whether others can still see a check-in's photos: within LIMITS.photoDays of their posting. */
export function photosShared(c: Pick<CheckIn, 'photoCount' | 'photosPostedAt'>, now = Date.now()): boolean {
  return c.photoCount > 0 && c.photosPostedAt !== null && now < c.photosPostedAt.toMillis() + LIMITS.photoDays * DAY_MS;
}

/** Where a check-in lives: someone's own copy, or a group's. */
export function checkInRef(db: Firestore, c: Pick<CheckIn, 'id' | 'uid' | 'groupId'>): DocumentReference {
  return c.groupId ? doc(db, 'groups', c.groupId, 'checkins', c.id) : doc(db, 'users', c.uid, 'checkins', c.id);
}

function photoRef(checkIn: DocumentReference, slot: number): DocumentReference {
  return doc(checkIn, 'photos', String(slot));
}

/** How many photo slots of a stored check-in hold a document: all its photos, until they're cleared. */
function storedPhotos(data: DocumentData | undefined): number {
  return data?.photosPostedAt ? Math.min(Number(data.photoCount ?? 0), LIMITS.photos) : 0;
}

/** Deletes, in `batch`, the photo slots of the check-in at `ref` whose stored data is `data`. */
export function deletePhotos(batch: WriteBatch, ref: DocumentReference, data: DocumentData | undefined) {
  for (let i = 0; i < storedPhotos(data); i += 1) batch.delete(photoRef(ref, i));
}

type PhotoRecord = { photoCount: number; photosPostedAt?: FieldValue | Timestamp };

/**
 * Puts `photos` in a check-in's photo slots, in `batch`. A photo already in its slot stays as it
 * is; the others are posted now, so their days start again. Slots past the last photo are
 * deleted. `before` is the check-in as stored. Returns its new photo record.
 */
function putPhotos(batch: CopyWriter, ref: DocumentReference, me: string, photos: readonly PhotoInput[], before: DocumentData | undefined): PhotoRecord {
  const stored = storedPhotos(before);
  let posted = false;
  photos.forEach((p, i) => {
    if (p.slot === i && i < stored) return;
    batch.set(photoRef(ref, i), { uid: me, data: p.base64, postedAt: serverTimestamp() });
    posted = true;
  });
  for (let i = photos.length; i < stored; i += 1) batch.delete(photoRef(ref, i));
  if (posted) return { photoCount: photos.length, photosPostedAt: serverTimestamp() };
  if (photos.length > 0) return { photoCount: photos.length, photosPostedAt: before?.photosPostedAt as Timestamp };
  return { photoCount: 0 };
}

/**
 * What checking in did: your streak after it, or null if it couldn't be recounted, and the groups
 * whose copy couldn't be written.
 */
export type CheckInResult = {
  streak: Streak | null;
  missed: string[];
  /** The personal save succeeded, but the editor needs a fresh audience before retrying. */
  sharingChanged?: boolean;
};

/**
 * Whether a group's copy has the photos your own copy (`mine`, as stored before this save) has in
 * its slots. A copy that missed an edit was posted before yours, and still shows the old photos.
 */
function photosMatch(copy: DocumentData | undefined, mine: DocumentData | undefined): boolean {
  const [theirs, yours] = [copy?.photosPostedAt, mine?.photosPostedAt];
  return theirs instanceof Timestamp && yours instanceof Timestamp && theirs.toMillis() >= yours.toMillis();
}

// Check the actual bytes, since an unchanged count or slot can refer to a different image.
// Before a save, slots reference the old ordering. After it, check the new ordering.
async function verifyPhotoSlots(
  tx: Transaction, ref: DocumentReference, data: DocumentData | undefined,
  photos: readonly PhotoInput[], phase: 'editing' | 'sharing',
) {
  const changed = () => new AppError('A photo changed. Reopen this entry before saving.',
    phase === 'sharing' ? 'sharing-changed' : 'entry-changed');
  if (phase === 'sharing' && (!data || data.photoCount !== photos.length)) throw changed();
  await Promise.all(photos.map(async (photo, index) => {
    const slot = phase === 'sharing' ? index : photo.slot;
    if (slot === undefined) return;
    if (!Number.isInteger(slot) || slot < 0 || slot >= storedPhotos(data) ||
        (await tx.get(photoRef(ref, slot))).data()?.data !== photo.base64) throw changed();
  }));
}

/**
 * Writes your check-in's copy in a group, with its photos; a new copy marks you read that day.
 * `mine` is your own copy as stored before this save, which the photos' slots refer to.
 */
async function putGroupCopy(
  db: Firestore,
  me: string,
  input: CheckInInput,
  gid: string,
  mine: DocumentData | undefined,
  previouslyShared: boolean | undefined,
): Promise<void> {
  const text = { passages: input.passages, note: input.note };
  const ref = doc(db, 'groups', gid, 'checkins', groupCheckInId(me, input.day));
  // Firestore retries the transaction if the copy changes after the read. Keep the
  // original intent on every retry so an edit cannot become a new share.
  await runTransaction(db, async write => {
    const existing = await write.get(ref);
    if (previouslyShared !== undefined && existing.exists() !== previouslyShared) {
      throw new AppError('Sharing changed. Check the group switches again before saving.', 'sharing-changed');
    }
    // A second edit may land after the personal save but before this group's turn.
    if (input.photos.length) {
      const personal = doc(db, 'users', me, 'checkins', input.day);
      await verifyPhotoSlots(write, personal, (await write.get(personal)).data(), input.photos, 'sharing');
    }
    const stored = existing.data();
    const photos = photosMatch(stored, mine) ? input.photos : input.photos.map((p) => ({ base64: p.base64 }));
    const copy = putPhotos(write, ref, me, photos, stored);
    if (existing.exists()) {
      write.update(ref, {
        ...text,
        photoCount: copy.photoCount,
        photosPostedAt: copy.photosPostedAt ?? deleteField(),
        // Builds before photo documents kept photos here: `photo` held one, `photos` up to three.
        photo: deleteField(),
        photos: deleteField(),
      });
    } else {
      write.set(ref, {
        uid: me,
        day: input.day,
        ...text,
        ...copy,
        createdAt: serverTimestamp(),
        groupId: gid,
        reactions: {},
        commentCount: 0,
      });
      markRead(write, db, me, gid, input.day);
    }
  });
}

// Personal saves always refresh createdAt, even when the number of photos stays the same.
function checkEditSource(expected: CheckIn, data: DocumentData | undefined) {
  const current = data && toCheckIn(expected.id, data);
  if (!current || current.uid !== expected.uid || current.day !== expected.day ||
      !current.createdAt || !expected.createdAt?.isEqual(current.createdAt) ||
      current.photoCount !== expected.photoCount ||
      JSON.stringify(current.inlinePhotos) !== JSON.stringify(expected.inlinePhotos)) {
    throw new AppError('This entry changed. Reopen it to check the photos before saving.', 'entry-changed');
  }
}

/** Load one consistent version of the personal entry and its photos for the editor. */
export async function readPhotosForEdit(db: Firestore, me: string, entry: CheckIn): Promise<string[]> {
  if (entry.uid !== me || entry.groupId || !isCount(entry.photoCount) || entry.photoCount > LIMITS.photos) {
    throw new AppError('Couldn’t verify these photos. Reopen the entry.', 'entry-changed');
  }
  const ref = doc(db, 'users', me, 'checkins', entry.day);
  return runTransaction(db, async read => {
    checkEditSource(entry, (await read.get(ref)).data());
    return Promise.all(Array.from({ length: entry.photoCount }, async (_, slot) => {
      const value = (await read.get(photoRef(ref, slot))).data()?.data;
      if (typeof value !== 'string' || !value) {
        throw new AppError('Couldn’t load all photos. Reopen the entry.', 'entry-changed');
      }
      return value;
    }));
  });
}

/**
 * Checks you in for a day (the app only logs today): your own record, then a copy and
 * a reader mark in each group, each with its photos. `onSaved` runs once your own record is
 * written. A group that fails doesn't stop the others; it comes back in `missed`. Then
 * recomputes your streak, whether or not every group got it.
 */
export async function checkIn(
  db: Firestore,
  me: string,
  raw: CheckInInput,
  groupIds: readonly string[],
  onSaved?: () => Promise<void>,
  previous?: readonly string[],
): Promise<CheckInResult> {
  const input = cleanCheckIn(raw);
  const text = { passages: input.passages, note: input.note };
  const mine = doc(db, 'users', me, 'checkins', input.day);
  function savePersonal(write: CopyWriter, before: DocumentData | undefined) {
    const record = putPhotos(write, mine, me, input.photos, before);
    write.set(mine, { uid: me, day: input.day, ...text, ...record, createdAt: serverTimestamp() });
  }
  let before: DocumentData | undefined;
  const addingTo = input.addingTo;
  if (addingTo || input.photos.some(p => p.slot !== undefined)) {
    before = await runTransaction(db, async write => {
      const data = (await write.get(mine)).data();
      if (addingTo) checkEditSource(addingTo, data);
      await verifyPhotoSlots(write, mine, data, input.photos, 'editing');
      savePersonal(write, data);
      return data;
    });
  } else {
    const batch = writeBatch(db);
    before = (await getDoc(mine)).data();
    savePersonal(batch, before);
    await batch.commit();
  }
  await onSaved?.();
  // One write per group, so the rules' document reads per write stay few however many groups.
  const missed: string[] = [];
  let sharingChanged = false;
  for (const gid of groupIds) {
    try {
      await putGroupCopy(db, me, input, gid, before, previous?.includes(gid));
    } catch (error) {
      if (error instanceof AppError && error.code === 'sharing-changed') sharingChanged = true;
      missed.push(gid);
    }
  }
  // The quiet time is saved by now. A streak that can't be recounted is fixed by the next one,
  // and mustn't hide which groups were missed.
  return { streak: await refreshMyStreak(db, me, input.day).catch(() => null), missed, sharingChanged };
}

export type Sharing = {
  /** Only groups with a verified audience may be edited. */
  unavailable: readonly string[];
  ids: readonly string[];
  previous: readonly string[];
  selected: readonly string[];
};

export async function loadSharing(db: Firestore, me: string, day: DayKey, ids: readonly string[]): Promise<Sharing> {
  const copies = await Promise.all(ids.map(async id => {
    try {
      return await hasGroupCopy(db, me, day, id);
    } catch (error) {
      // A stale roster can include a group we can no longer read. Never infer that
      // its copy is absent. Connection errors still require an explicit retry.
      if ((error as { code?: string })?.code === 'permission-denied') return null;
      throw error;
    }
  }));
  const previous = ids.filter((_, i) => copies[i] === true);
  return {
    ids: ids.filter((_, i) => copies[i] !== null),
    unavailable: ids.filter((_, i) => copies[i] === null),
    previous,
    selected: previous,
  };
}

/** Once a copy exists, a prior switch-on must not outlive its removal by another editor. */
export function pendingSharingChoices(value: Sharing, choices: ReadonlyMap<string, boolean>) {
  return new Map([...choices].filter(([id, on]) => !on || (value.ids.includes(id) && !value.previous.includes(id))));
}

/** Keep deliberate choices across retries, but never add an unchecked or unreadable group. */
export function applySharingChoices(value: Sharing, choices: ReadonlyMap<string, boolean>): Sharing {
  return { ...value, selected: value.ids.filter(id => choices.get(id) ?? value.selected.includes(id)) };
}

/** An editor save carries the audience the author saw, including explicit removals. */
export async function saveWithSharing(
  db: Firestore,
  me: string,
  raw: CheckInInput,
  sharing: Sharing,
  onSaved?: () => Promise<void>,
): Promise<CheckInResult> {
  const input = cleanCheckIn(raw);
  const { ids, previous, selected } = sharing;
  const { previous: current, unavailable } = await loadSharing(db, me, input.day, ids);
  if (unavailable.length || current.length !== previous.length || current.some(id => !previous.includes(id)) || selected.some(id => !ids.includes(id))) {
    throw new AppError('Sharing changed. Check the group switches again before saving.', 'sharing-changed');
  }
  // Catch an already stale draft before removing any copies. Check again at commit.
  if (current.some(id => !selected.includes(id)) &&
      (input.addingTo || input.photos.some(p => p.slot !== undefined))) {
    const ref = doc(db, 'users', me, 'checkins', input.day);
    await runTransaction(db, async read => {
      const data = (await read.get(ref)).data();
      if (input.addingTo) checkEditSource(input.addingTo, data);
      await verifyPhotoSlots(read, ref, data, input.photos, 'editing');
    });
  }
  // Only remove a copy that was present when the author explicitly turned it off.
  // Do this before publishing edits, and surface failures instead of reporting success.
  for (const id of current) {
    if (!selected.includes(id)) {
      try {
        await removeGroupCopy(db, me, id, input.day);
      } catch {
        throw new AppError('Couldn’t finish removing group copies. Some may still be visible. Check sharing and try again.', 'sharing-changed');
      }
    }
  }
  return checkIn(db, me, input, selected, onSaved, previous);
}

/** Every group you're in now, from the server: the live list can be empty while it reconnects. */
export async function myGroupIds(db: Firestore, me: string): Promise<string[]> {
  const memberships = await getDocsFromServer(query(collectionGroup(db, 'members'), where('uid', '==', me)));
  return memberships.docs.flatMap((member) => member.ref.parent.parent?.id ?? []);
}

/** Saves a quiet time and shares it with every group you're in, adding a copy where one is missing. */
export async function saveWithAllGroups(db: Firestore, me: string, raw: CheckInInput, onSaved?: () => Promise<void>): Promise<CheckInResult> {
  const save = async () => {
    const sharing = await loadSharing(db, me, raw.day, await myGroupIds(db, me));
    return saveWithSharing(db, me, raw, { ...sharing, unavailable: [], selected: sharing.ids }, onSaved);
  };
  try {
    return await save();
  } catch (error) {
    // A copy changed between the two reads, before anything was saved. Read them again once.
    if (error instanceof AppError && error.code === 'sharing-changed') return save();
    throw error;
  }
}

/** Recomputes your stored streak from your last 400 days of check-ins, and adds them to your lifetime reading. */
export async function refreshMyStreak(db: Firestore, me: string, today: DayKey): Promise<Streak> {
  const snap = await getDocs(
    query(collection(db, 'users', me, 'checkins'), where('day', '>=', addDays(today, -400)), orderBy('day', 'desc')),
  );
  const days = snap.docs.map((d) => String(d.data().day));
  const latest = days[0] ?? null;
  const count = latest ? streakFromDays(days, latest) : 0;
  const streak: Streak = latest ? { count, lastDay: latest } : { count: 0, lastDay: null };
  await updateDoc(doc(db, 'users', me), { streak });
  // The same days count toward your lifetime reading and longest streak.
  const read = snap.docs.map((d) => ({ day: String(d.data().day), passages: readPassages(d.data()) }));
  await addToMyStats(db, me, read, count).catch(() => undefined);
  return streak;
}

/** Deletes a group copy with its photos and comments, and takes your reader mark off that day. */
async function removeGroupCopy(db: Firestore, me: string, groupId: string, day: DayKey): Promise<void> {
  const ref = doc(db, 'groups', groupId, 'checkins', groupCheckInId(me, day));
  // Adding or deleting a comment also updates its parent. Read that parent first
  // so a concurrent comment makes Firestore retry with a fresh page of comments.
  const page = 400;
  let more: boolean;
  do {
    more = await runTransaction(db, async write => {
      if (!(await write.get(ref)).exists()) return false;
      const comments = await getDocsFromServer(query(collection(ref, 'comments'), limit(page + 1)));
      for (const c of comments.docs.slice(0, page)) write.delete(c.ref);
      if (comments.size > page) return true;
      // Clear every allowed slot with the parent, even if the photo count changed.
      for (let i = 0; i < LIMITS.photos; i += 1) write.delete(photoRef(ref, i));
      write.delete(ref);
      unmarkRead(write, db, me, groupId, day);
      return false;
    });
  } while (more);
}

/** Takes back a check-in for a day, with its photos, everywhere it was shared. */
export async function undoCheckIn(db: Firestore, me: string, day: DayKey, groupIds: readonly string[]): Promise<Streak> {
  // Resolve memberships before any deletes. A refused query must leave the entry intact.
  const places = new Set([...groupIds, ...await myGroupIds(db, me)]);
  for (const gid of places) await removeGroupCopy(db, me, gid, day);
  const mine = doc(db, 'users', me, 'checkins', day);
  const batch = writeBatch(db);
  deletePhotos(batch, mine, (await getDoc(mine)).data());
  batch.delete(mine);
  await batch.commit();
  return refreshMyStreak(db, me, day);
}

/**
 * Copies a day's check-in into a group you just joined, so the group sees you read. Its photos
 * go along while others can still see them, with the time they were first posted, so they
 * leave the group when they leave everywhere else.
 */
export async function shareCheckInWithGroup(db: Firestore, me: string, day: DayKey, groupId: string): Promise<boolean> {
  const mineRef = doc(db, 'users', me, 'checkins', day);
  const mine = await getDoc(mineRef);
  if (!mine.exists()) return false;
  const c = toCheckIn(mine.id, mine.data());
  const ref = doc(db, 'groups', groupId, 'checkins', groupCheckInId(me, day));
  if ((await getDoc(ref)).exists()) return false;
  const found = photosShared(c)
    ? await Promise.all(Array.from({ length: c.photoCount }, (_, i) => getDoc(photoRef(mineRef, i)).catch(() => null)))
    : [];
  const photos = found.filter((p): p is DocumentSnapshot<DocumentData> => p?.exists() === true);
  const batch = writeBatch(db);
  batch.set(ref, {
    uid: me,
    day,
    passages: c.passages,
    note: c.note,
    photoCount: c.photoCount,
    ...(photos.length ? { photosPostedAt: c.photosPostedAt } : {}),
    createdAt: serverTimestamp(),
    groupId,
    reactions: {},
    commentCount: 0,
  });
  for (const p of photos) batch.set(doc(ref, 'photos', p.id), { uid: me, data: p.data()!.data, postedAt: p.data()!.postedAt });
  markRead(batch, db, me, groupId, day);
  await batch.commit();
  return true;
}

/** One of a check-in's photos as base64, or null when its days are over or it's gone. */
export async function getCheckInPhoto(db: Firestore, c: Pick<CheckIn, 'id' | 'uid' | 'groupId'>, slot: number): Promise<string | null> {
  try {
    const data = (await getDoc(photoRef(checkInRef(db, c), slot))).data()?.data;
    return typeof data === 'string' ? data : null;
  } catch (e) {
    if (isPermissionError(e)) return null;
    throw e;
  }
}

/** All of a check-in's photos as base64, one document read each; null for any that are gone. */
export async function getCheckInPhotos(db: Firestore, c: Pick<CheckIn, 'id' | 'uid' | 'groupId' | 'photoCount'>): Promise<(string | null)[]> {
  return Promise.all(Array.from({ length: Math.min(c.photoCount, LIMITS.photos) }, (_, i) => getCheckInPhoto(db, c, i)));
}

/**
 * Deletes the photos of your check-ins posted before `before`, yours and the group copies, in
 * any group, even one you left, and clears their photo record. Returns how many check-ins it
 * cleared.
 */
export async function clearPhotosPostedBefore(db: Firestore, me: string, before: Timestamp): Promise<number> {
  const snap = await getDocsFromServer(
    query(collectionGroup(db, 'checkins'), where('uid', '==', me), where('photosPostedAt', '<', before)),
  );
  for (const d of snap.docs) {
    const batch = writeBatch(db);
    deletePhotos(batch, d.ref, d.data());
    batch.update(d.ref, { photosPostedAt: deleteField() });
    await batch.commit();
  }
  return snap.size;
}

/**
 * Deletes your photos whose LIMITS.photoDays are over, when the app opens. The free plan has no
 * scheduled deletes, so this is how they leave the server; the rules already stop anyone
 * reading them once their days are over.
 */
export function clearExpiredPhotos(db: Firestore, me: string, now = Date.now()): Promise<number> {
  return clearPhotosPostedBefore(db, me, Timestamp.fromMillis(now - LIMITS.photoDays * DAY_MS));
}

async function hasGroupCopy(db: Firestore, me: string, day: DayKey, gid: string): Promise<boolean> {
  return (await getDocFromServer(doc(db, 'groups', gid, 'checkins', groupCheckInId(me, day)))).exists();
}

/** The groups in `groupIds` that already hold your check-in for `day`. */
export async function groupsWithCheckIn(db: Firestore, me: string, day: DayKey, groupIds: readonly string[]): Promise<string[]> {
  const found = await Promise.all(groupIds.map(async (gid) => (await hasGroupCopy(db, me, day, gid) ? gid : null)));
  return found.filter((gid): gid is string => gid !== null);
}

/** How many days you have checked in, ever. One aggregate read, without loading the check-ins. */
export async function countMyCheckIns(db: Firestore, me: string): Promise<number> {
  const snap = await getCountFromServer(collection(db, 'users', me, 'checkins'));
  return snap.data().count;
}

export async function getMyCheckIn(db: Firestore, me: string, day: DayKey): Promise<CheckIn | null> {
  const snap = await getDoc(doc(db, 'users', me, 'checkins', day));
  return snap.exists() ? toCheckIn(snap.id, snap.data()) : null;
}

/**
 * Each friend's check-in for `day`, or null where they haven't checked in. One read per friend,
 * so callers pass a bounded list.
 */
export async function friendsCheckInsOn(db: Firestore, friendIds: readonly string[], day: DayKey): Promise<Record<string, CheckIn | null>> {
  const found = await Promise.all(
    friendIds.map(async (uid) => {
      const snap = await getDoc(doc(db, 'users', uid, 'checkins', day));
      return [uid, snap.exists() ? toCheckIn(snap.id, snap.data()) : null] as const;
    }),
  );
  return Object.fromEntries(found);
}

/** Someone's check-ins from `from` to `to`, both days included, newest first. You or a friend. */
export async function checkInsBetween(db: Firestore, uid: string, from: DayKey, to: DayKey): Promise<CheckIn[]> {
  const snap = await getDocs(
    query(collection(db, 'users', uid, 'checkins'), where('day', '>=', from), where('day', '<=', to), orderBy('day', 'desc')),
  );
  return snap.docs.map((d) => toCheckIn(d.id, d.data()));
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

/** The newest check-ins in a group. Large groups load more with groupCheckInsPage. */
export function watchGroupFeed(
  db: Firestore,
  groupId: string,
  onChange: (items: CheckIn[], last: DocumentSnapshot | null) => void,
  onError?: (e: Error) => void,
  size = 30,
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'groups', groupId, 'checkins'), orderBy('createdAt', 'desc'), limit(size)),
    (snap) =>
      onChange(
        snap.docs.map((d) => toCheckIn(d.id, d.data())),
        snap.docs[snap.docs.length - 1] ?? null,
      ),
    onError,
  );
}

/** The newest check-ins in a group, read once, for the Activity tab. */
export async function recentGroupCheckIns(db: Firestore, groupId: string, count = 30): Promise<CheckIn[]> {
  const snap = await getDocs(
    query(collection(db, 'groups', groupId, 'checkins'), orderBy('createdAt', 'desc'), limit(count)),
  );
  return snap.docs.map((d) => toCheckIn(d.id, d.data()));
}

export async function groupCheckInsPage(
  db: Firestore,
  groupId: string,
  after: DocumentSnapshot,
  size = 30,
): Promise<{ items: CheckIn[]; last: DocumentSnapshot | null }> {
  const snap = await getDocs(
    query(collection(db, 'groups', groupId, 'checkins'), orderBy('createdAt', 'desc'), startAfter(after), limit(size)),
  );
  return { items: snap.docs.map((d) => toCheckIn(d.id, d.data())), last: snap.docs[snap.docs.length - 1] ?? null };
}

export async function getGroupCheckIn(db: Firestore, groupId: string, checkInId: string): Promise<CheckIn | null> {
  const snap = await getDoc(doc(db, 'groups', groupId, 'checkins', checkInId));
  return snap.exists() ? toCheckIn(snap.id, snap.data()) : null;
}

export function watchGroupCheckIn(
  db: Firestore,
  groupId: string,
  checkInId: string,
  onChange: (item: CheckIn | null) => void,
): Unsubscribe {
  return onSnapshot(doc(db, 'groups', groupId, 'checkins', checkInId), (snap) =>
    onChange(snap.exists() ? toCheckIn(snap.id, snap.data()) : null),
  );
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
  refuseBlockedLanguage(text);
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

/**
 * How many comments on a quiet time these people wrote, counted on the server without reading
 * the comments: one count per 30 people. The feed takes them off `commentCount` for people you
 * blocked.
 */
export async function countCommentsBy(db: Firestore, groupId: string, checkInId: string, uids: readonly string[]): Promise<number> {
  const comments = collection(db, 'groups', groupId, 'checkins', checkInId, 'comments');
  let total = 0;
  for (let i = 0; i < uids.length; i += 30) {
    const snap = await getCountFromServer(query(comments, where('uid', 'in', uids.slice(i, i + 30))));
    total += snap.data().count;
  }
  return total;
}

/** Every comment you wrote, anywhere, as group, check-in and comment ids. */
export async function myComments(db: Firestore, me: string): Promise<{ groupId: string; checkInId: string; id: string }[]> {
  const snap = await getDocsFromServer(query(collectionGroup(db, 'comments'), where('uid', '==', me)));
  return snap.docs
    .map((d) => d.ref.path.split('/'))
    .filter((p) => p.length === 6 && p[0] === 'groups' && p[2] === 'checkins')
    .map((p) => ({ groupId: p[1], checkInId: p[3], id: p[5] }));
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

export { removeGroupCopy };
export type { Group };
