import { collection, onSnapshot, type Firestore, type Timestamp } from 'firebase/firestore';
import { dayKey } from '../domain/dates.ts';
import type { MembershipPeriod } from '../domain/completion.ts';

export const MEMBERSHIP_HISTORY = 'membershipHistory';

const localDay = (at: unknown) => (at ? dayKey((at as Timestamp).toDate()) : null);

/**
 * When everyone was in a group: its members now, and the periods of those who left. It reads
 * every member, so the session only watches groups up to ROSTER_LIMIT. null if it can't be read.
 */
export function watchMembershipPeriods(
  db: Firestore,
  groupId: string,
  onChange: (periods: MembershipPeriod[] | null) => void,
): () => void {
  let current: MembershipPeriod[] | undefined;
  let ended: MembershipPeriod[] | undefined;
  const publish = () => {
    if (current && ended) onChange([...current, ...ended]);
  };
  const stopMembers = onSnapshot(collection(db, 'groups', groupId, 'members'), (snapshot) => {
    current = snapshot.docs.map((entry) => ({ uid: entry.id, joined: localDay(entry.data().joinedAt), left: null }));
    publish();
  }, () => onChange(null));
  const stopHistory = onSnapshot(collection(db, 'groups', groupId, MEMBERSHIP_HISTORY), (snapshot) => {
    ended = snapshot.docs.map((entry) => {
      const data = entry.data();
      return { uid: String(data.uid), joined: localDay(data.joinedAt), left: localDay(data.leftAt) };
    });
    publish();
  }, () => {
    ended = [];
    publish();
  });
  return () => { stopMembers(); stopHistory(); };
}
