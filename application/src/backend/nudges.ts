// A nudge is a member's reminder to read today. One per sender per day, shown in Activity.
import {
  collection,
  deleteDoc,
  doc,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import type { DayKey } from '../domain/dates.ts';
import { AppError, isPermissionError, type Nudge } from './types.ts';

export function nudgeId(from: string, day: DayKey): string {
  return `${from}_${day}`;
}

export function toNudge(id: string, data: Record<string, unknown>): Nudge {
  return {
    id,
    from: String(data.from ?? ''),
    groupId: String(data.groupId ?? ''),
    day: String(data.day ?? ''),
    createdAt: (data.createdAt as Nudge['createdAt']) ?? null,
  };
}

/** Sends a nudge. Returns false when you already nudged this person today. */
export async function sendNudge(db: Firestore, me: string, to: string, groupId: string, day: DayKey): Promise<boolean> {
  if (to === me) throw new AppError('You can’t nudge yourself.');
  try {
    await setDoc(doc(db, 'users', to, 'nudges', nudgeId(me, day)), { from: me, groupId, day, createdAt: serverTimestamp() });
    return true;
  } catch (e) {
    // Create-only: a second nudge on the same day is refused as an update.
    if (isPermissionError(e)) return false;
    throw e;
  }
}

export function watchMyNudges(
  db: Firestore,
  me: string,
  from: DayKey,
  onChange: (items: Nudge[]) => void,
  onError?: (e: Error) => void,
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'users', me, 'nudges'), where('day', '>=', from), orderBy('day', 'desc'), limit(50)),
    (snap) => onChange(snap.docs.map((d) => toNudge(d.id, d.data()))),
    onError,
  );
}

export async function clearMyNudges(db: Firestore, me: string): Promise<void> {
  const snap = await getDocsFromServer(collection(db, 'users', me, 'nudges'));
  for (const d of snap.docs) await deleteDoc(d.ref);
}
