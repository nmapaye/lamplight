import {
  collection,
  collectionGroup,
  deleteDoc,
  deleteField,
  doc,
  FieldPath,
  getDocFromServer,
  getDocsFromServer,
  limit,
  orderBy,
  query,
  startAfter,
  Timestamp,
  where,
  writeBatch,
  type Firestore,
  type Query,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from 'firebase/firestore';
import { clearPhotosPostedBefore, deleteComment, deletePhotos, myComments, removeGroupCopy } from './checkins.ts';
import { deleteReadingWeeks, leaveGroup, myJoinRequests, myPlaces, nextOwner } from './groups.ts';
import { MEMBERSHIP_HISTORY } from './membership.ts';
import { allMyMessages, myMessages } from './messages.ts';
import { clearMyNudges } from './nudges.ts';
import { allMyPrayers, myPrayers } from './prayers.ts';
import { deleteSettings } from './settings.ts';
import { AppError } from './types.ts';

/** Whether a query failed because the index it needs isn't deployed yet. */
function needsIndex(failure: unknown): boolean {
  return (failure as { code?: string }).code === 'failed-precondition';
}

/**
 * Hands `each` every document `q` finds, `size` at a time, so a long history never loads at once.
 * Returns false, having found nothing, when the query's index isn't deployed yet.
 */
async function eachPage(q: Query, size: number, each: (docs: QueryDocumentSnapshot[]) => Promise<void>): Promise<boolean> {
  let after: QueryDocumentSnapshot | null = null;
  for (;;) {
    let page: QuerySnapshot;
    try {
      page = await getDocsFromServer(after ? query(q, startAfter(after), limit(size)) : query(q, limit(size)));
    } catch (failure) {
      if (after === null && needsIndex(failure)) return false;
      throw failure;
    }
    if (!page.empty) await each(page.docs);
    if (page.size < size) return true;
    after = page.docs[page.docs.length - 1];
  }
}

/** Deletes `docs`, up to 400 to a write. */
async function deleteAll(db: Firestore, docs: readonly QueryDocumentSnapshot[]): Promise<void> {
  for (let i = 0; i < docs.length; i += 400) {
    const batch = writeBatch(db);
    docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
}

/**
 * Deletes every comment you wrote, in any group. In a group you're in, the check-in's comment
 * count follows. In one you left, only members move the count, so it stays one too high.
 */
async function deleteMyComments(db: Firestore, me: string, inGroup: ReadonlySet<string>): Promise<void> {
  for (const c of await myComments(db, me)) {
    const checkIn = doc(db, 'groups', c.groupId, 'checkins', c.checkInId);
    if (inGroup.has(c.groupId) && (await getDocFromServer(checkIn)).exists()) await deleteComment(db, c.groupId, c.checkInId, c.id);
    else await deleteDoc(doc(checkIn, 'comments', c.id));
  }
}

/**
 * Deletes every check-in of yours with its photos: your own, and each group copy with your mark
 * on its day, in any group. In a group you're in, the comments on a copy go with it. In one you
 * left, others' comments stay, since only members can read them.
 */
async function deleteMyCheckIns(db: Firestore, me: string, inGroup: ReadonlySet<string>): Promise<void> {
  const everywhere = query(collectionGroup(db, 'checkins'), where('uid', '==', me));
  // Up to LIMITS.photos photos and the check-in itself, 100 at a time: under a batch's 500 writes.
  const found = await eachPage(everywhere, 100, async (docs) => {
    const own = writeBatch(db);
    for (const d of docs) {
      const [root, groupId] = d.ref.path.split('/');
      const day = String(d.data().day);
      if (root === 'users') {
        deletePhotos(own, d.ref, d.data());
        own.delete(d.ref);
      } else if (inGroup.has(groupId)) {
        await removeGroupCopy(db, me, groupId, day);
      } else {
        const batch = writeBatch(db);
        deletePhotos(batch, d.ref, d.data());
        batch.delete(d.ref);
        batch.set(doc(db, 'groups', groupId, 'days', day), { readers: { [me]: deleteField() } }, { merge: true });
        await batch.commit();
      }
    }
    await own.commit();
  });
  if (found) return;

  // Until that index is deployed: photos in any group, with the index that clears them after
  // their 7 days, then the check-ins in the groups you're in and your own.
  try {
    await clearPhotosPostedBefore(db, me, Timestamp.fromMillis(Date.UTC(9999, 0)));
  } catch (failure) {
    if (!needsIndex(failure)) throw failure;
  }
  for (const groupId of inGroup) {
    const mine = await getDocsFromServer(query(collection(db, 'groups', groupId, 'checkins'), where('uid', '==', me)));
    for (const d of mine.docs) await removeGroupCopy(db, me, groupId, String(d.data().day));
  }
  const own = await getDocsFromServer(collection(db, 'users', me, 'checkins'));
  for (let i = 0; i < own.docs.length; i += 100) {
    const batch = writeBatch(db);
    own.docs.slice(i, i + 100).forEach((d) => {
      deletePhotos(batch, d.ref, d.data());
      batch.delete(d.ref);
    });
    await batch.commit();
  }
}

/** Takes your reactions and praying marks off other people's posts in a group you're in. */
async function clearMyMarks(db: Firestore, me: string, groupId: string): Promise<void> {
  for (const [posts, marks] of [['checkins', 'reactions'], ['messages', 'reactions'], ['prayers', 'praying']] as const) {
    const mine = new FieldPath(marks, me);
    // Ordering by a field finds only the posts that have it.
    await eachPage(query(collection(db, 'groups', groupId, posts), orderBy(mine)), 100, async (docs) => {
      const batch = writeBatch(db);
      docs.forEach((d) => batch.update(d.ref, mine, deleteField()));
      await batch.commit();
    });
  }
}

/**
 * Deletes everything of yours: your check-ins with their photos (yours and the group copies, with
 * your reader marks), comments, chat messages, prayer requests and join requests, in every group,
 * including ones you left or were removed from; your reactions and place in each group you're in;
 * the dates you were in groups; the
 * nudges you sent and got; your friendships, settings, friend code, username and profile. The caller handles
 * Apple revocation and sign-in account deletion after local cleanup and profile removal.
 *
 * Posts in groups you're no longer in are found with collection-group queries on your uid. Until
 * their indexes are deployed, it deletes what it finds in the groups you're in instead.
 *
 * Everything is read from the server: offline, the phone's copy can look empty, which would pass
 * for done. Without a connection it fails, and can be run again to pick up where it stopped.
 */
export async function deleteMyData(db: Firestore, me: string, clearDevicePhotos?: () => void): Promise<void> {
  const places = await myPlaces(db, me);
  const groups = places.flatMap((p) => (p.group ? [p.group] : []));
  const inGroup = new Set(groups.map((g) => g.id));
  await deleteMyComments(db, me, inGroup);
  await deleteMyCheckIns(db, me, inGroup);
  // A message can hold a 400 KB photo, so they're read a few at a time.
  if (!(await eachPage(allMyMessages(db, me), 20, (docs) => deleteAll(db, docs)))) {
    for (const groupId of inGroup) await deleteAll(db, (await myMessages(db, me, groupId)).docs);
  }
  if (!(await eachPage(allMyPrayers(db, me), 100, (docs) => deleteAll(db, docs)))) {
    for (const groupId of inGroup) await deleteAll(db, (await myPrayers(db, me, groupId)).docs);
  }
  // Join requests and the nudges you sent can only be found through their indexes.
  await eachPage(myJoinRequests(db, me), 100, (docs) => deleteAll(db, docs));
  await eachPage(query(collectionGroup(db, 'nudges'), where('from', '==', me)), 100, (docs) => deleteAll(db, docs));
  for (const g of groups) {
    await clearMyMarks(db, me, g.id);
    // The last member leaving deletes the group. Its reading goals go first, while you're its admin.
    if (g.ownerId === me && !(await nextOwner(db, g.id, me))) await deleteReadingWeeks(db, g.id);
    await leaveGroup(db, me, g);
  }
  // Places in groups that are gone hold your name too.
  for (const p of places) if (!p.group) await deleteDoc(doc(db, 'groups', p.groupId, 'members', me));
  const history = query(collectionGroup(db, MEMBERSHIP_HISTORY), where('uid', '==', me));
  if (!(await eachPage(history, 100, (docs) => deleteAll(db, docs)))) throw new AppError('Your account isn’t fully deleted yet. Try again later to finish.');
  await clearMyNudges(db, me);
  await deleteSettings(db, me);
  const friendships = await getDocsFromServer(query(collection(db, 'friendships'), where('members', 'array-contains', me)));
  for (const d of friendships.docs) await deleteDoc(d.ref);
  // Last and together, because the profile is what says which code and username are yours.
  const profile = doc(db, 'users', me);
  const { friendCode, username } = (await getDocFromServer(profile)).data() ?? {};
  const last = writeBatch(db);
  for (const [claims, name] of [['friendCodes', friendCode], ['usernames', username]] as const) {
    if (typeof name !== 'string' || !name) continue;
    const claim = await getDocFromServer(doc(db, claims, name));
    if (claim.data()?.uid === me) last.delete(claim.ref);
  }
  // Keep the profile and name claims until local cleanup succeeds. Without the profile
  // the app shows onboarding, so a failed phone deletion would have no Settings retry.
  try {
    clearDevicePhotos?.();
  } catch {
    throw new AppError('Some data has already been removed. Wellspring couldn’t finish removing photos on this iPhone. Try Delete account again in Settings.');
  }
  last.delete(profile);
  await last.commit();
}
