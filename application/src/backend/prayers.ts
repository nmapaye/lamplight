// A group's prayer list. Anyone in the group can add a request and mark that they're praying;
// the person who asked marks it answered or archives it.
import {
  addDoc,
  collection,
  collectionGroup,
  deleteDoc,
  deleteField,
  doc,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import { AppError, LIMITS, refuseBlockedLanguage, type Prayer, type PrayerStatus } from './types.ts';

export function toPrayer(id: string, data: Record<string, unknown>): Prayer {
  const status = (['open', 'answered', 'archived'] as const).find((s) => s === data.status) ?? 'open';
  return {
    id,
    uid: String(data.uid ?? ''),
    text: String(data.text ?? ''),
    status,
    praying: (data.praying as Record<string, true>) ?? {},
    createdAt: (data.createdAt as Prayer['createdAt']) ?? null,
    updatedAt: (data.updatedAt as Prayer['updatedAt']) ?? null,
  };
}

export async function addPrayer(db: Firestore, me: string, groupId: string, raw: string): Promise<void> {
  const text = raw.trim().slice(0, LIMITS.prayer);
  if (!text) throw new AppError('Write what you’d like prayer for.');
  refuseBlockedLanguage(text);
  await addDoc(collection(db, 'groups', groupId, 'prayers'), {
    uid: me,
    text,
    status: 'open',
    praying: {},
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function setPraying(db: Firestore, me: string, groupId: string, prayerId: string, on: boolean): Promise<void> {
  await updateDoc(doc(db, 'groups', groupId, 'prayers', prayerId), { [`praying.${me}`]: on ? true : deleteField() });
}

export async function setPrayerStatus(db: Firestore, groupId: string, prayerId: string, status: PrayerStatus): Promise<void> {
  await updateDoc(doc(db, 'groups', groupId, 'prayers', prayerId), { status, updatedAt: serverTimestamp() });
}

export async function deletePrayer(db: Firestore, groupId: string, prayerId: string): Promise<void> {
  await deleteDoc(doc(db, 'groups', groupId, 'prayers', prayerId));
}

/** Open and answered requests, newest first. Archived ones stay out of the list. */
export function watchPrayers(
  db: Firestore,
  groupId: string,
  onChange: (items: Prayer[]) => void,
  onError?: (e: Error) => void,
  count = 100,
): Unsubscribe {
  return onSnapshot(
    query(
      collection(db, 'groups', groupId, 'prayers'),
      where('status', 'in', ['open', 'answered']),
      orderBy('createdAt', 'desc'),
      limit(count),
    ),
    (snap) => onChange(snap.docs.map((d) => toPrayer(d.id, d.data()))),
    onError,
  );
}

export async function myPrayers(db: Firestore, me: string, groupId: string) {
  return getDocsFromServer(query(collection(db, 'groups', groupId, 'prayers'), where('uid', '==', me)));
}

/** Every prayer request you asked, in any group, also ones you left or were removed from. */
export function allMyPrayers(db: Firestore, me: string) {
  return query(collectionGroup(db, 'prayers'), where('uid', '==', me));
}
