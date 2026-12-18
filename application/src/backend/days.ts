// groups/{gid}/days/{day}.readers marks who read on a day. Counts drive the group streak,
// the week chart and the "who hasn't read yet" list, for a group of any size.
import { collection, doc, documentId, getDocsFromServer, onSnapshot, orderBy, query, where, type Firestore, type Unsubscribe } from 'firebase/firestore';
import type { DayKey } from '../domain/dates.ts';

export type ReadersByDay = Record<DayKey, string[]>;

function readers(data: Record<string, unknown> | undefined): string[] {
  const r = data?.readers;
  return r && typeof r === 'object' ? Object.keys(r as Record<string, unknown>) : [];
}

/** Who read on each day from `from` on, through `to` if given. Days nobody read are left out. */
export function watchDays(
  db: Firestore,
  groupId: string,
  from: DayKey,
  onChange: (days: ReadersByDay) => void,
  onError?: (e: Error) => void,
  to?: DayKey,
): Unsubscribe {
  const days = collection(db, 'groups', groupId, 'days');
  const range = to
    ? query(days, where(documentId(), '>=', from), where(documentId(), '<=', to), orderBy(documentId()))
    : query(days, where(documentId(), '>=', from), orderBy(documentId()));
  return onSnapshot(
    range,
    (snap) => {
      const out: ReadersByDay = {};
      for (const d of snap.docs) out[d.id] = readers(d.data());
      onChange(out);
    },
    onError,
  );
}

/** Who read on each day before `day`, back to the group's first. Read once, not watched. */
export async function daysBefore(db: Firestore, groupId: string, day: DayKey): Promise<ReadersByDay> {
  const snap = await getDocsFromServer(query(collection(db, 'groups', groupId, 'days'), where(documentId(), '<', day)));
  return Object.fromEntries(snap.docs.map((d) => [d.id, readers(d.data())]));
}

/** Who read today in one group. */
export function watchDay(
  db: Firestore,
  groupId: string,
  day: DayKey,
  onChange: (uids: string[]) => void,
  onError?: (e: Error) => void,
): Unsubscribe {
  return onSnapshot(doc(db, 'groups', groupId, 'days', day), (snap) => onChange(readers(snap.data())), onError);
}

/** Reader counts by day, for the domain helpers. */
export function countsByDay(days: ReadersByDay): Record<DayKey, number> {
  const out: Record<DayKey, number> = {};
  for (const [day, uids] of Object.entries(days)) out[day] = uids.length;
  return out;
}
