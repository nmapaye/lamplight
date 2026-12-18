import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  where,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import { pairId } from '../domain/groups.ts';
import { lookupPerson } from './profiles.ts';
import { AppError, type Friendship } from './types.ts';

export function otherMember(f: Friendship, me: string): string {
  return f.members[0] === me ? f.members[1] : f.members[0];
}

function toFriendship(id: string, data: Record<string, unknown>): Friendship {
  return {
    id,
    members: data.members as [string, string],
    requester: data.requester as string,
    status: data.status === 'accepted' ? 'accepted' : 'pending',
    createdAt: (data.createdAt as Friendship['createdAt']) ?? null,
  };
}

export type FriendRequestResult = 'sent' | 'accepted' | 'already-friends' | 'already-sent';

/**
 * Sends a friend request to `other`. When they already asked you, this accepts theirs,
 * so two people who add each other end up friends either way.
 */
export async function requestFriend(db: Firestore, me: string, other: string): Promise<FriendRequestResult> {
  if (me === other) throw new AppError('That’s you.');
  const id = pairId(me, other);
  const ref = doc(db, 'friendships', id);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists()) {
      const f = toFriendship(id, snap.data());
      if (f.status === 'accepted') return 'already-friends';
      if (f.requester === me) return 'already-sent';
      tx.update(ref, { status: 'accepted', acceptedAt: serverTimestamp() });
      return 'accepted';
    }
    const members = [me, other].sort();
    tx.set(ref, { members, requester: me, status: 'pending', createdAt: serverTimestamp() });
    return 'sent';
  });
}

/** Sends a friend request to whoever has this friend code or username. */
export async function requestFriendByCodeOrUsername(db: Firestore, me: string, codeOrUsername: string): Promise<FriendRequestResult> {
  const other = await lookupPerson(db, codeOrUsername);
  if (!other) throw new AppError('No one has that username or friend code. Check it and try again.', 'not-found');
  return requestFriend(db, me, other);
}

/**
 * Accepts `other`'s request. If they took it back meanwhile this fails, rather than sending
 * them a request of your own.
 */
export async function acceptFriend(db: Firestore, me: string, other: string): Promise<void> {
  const ref = doc(db, 'friendships', pairId(me, other));
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new AppError('They took back their friend request.', 'not-found');
    const f = toFriendship(snap.id, snap.data());
    if (f.status === 'accepted' || f.requester === me) return;
    tx.update(ref, { status: 'accepted', acceptedAt: serverTimestamp() });
  });
}

/** Removes a friend, cancels your request, or declines theirs. */
export async function removeFriend(db: Firestore, me: string, other: string): Promise<void> {
  await deleteDoc(doc(db, 'friendships', pairId(me, other)));
}

export async function areFriends(db: Firestore, me: string, other: string): Promise<boolean> {
  const snap = await getDoc(doc(db, 'friendships', pairId(me, other)));
  return snap.exists() && snap.data().status === 'accepted';
}

export function watchFriendships(
  db: Firestore,
  me: string,
  onChange: (all: Friendship[]) => void,
  onError?: (e: Error) => void,
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'friendships'), where('members', 'array-contains', me)),
    (snap) => onChange(snap.docs.map((d) => toFriendship(d.id, d.data()))),
    onError,
  );
}

/** Splits friendships into friends, requests you received, and requests you sent. */
export function sortFriendships(all: readonly Friendship[], me: string) {
  const friends: string[] = [];
  const incoming: string[] = [];
  const outgoing: string[] = [];
  for (const f of all) {
    const other = otherMember(f, me);
    if (f.status === 'accepted') friends.push(other);
    else if (f.requester === me) outgoing.push(other);
    else incoming.push(other);
  }
  return { friends, incoming, outgoing };
}
