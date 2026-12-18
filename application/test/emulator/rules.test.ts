// What the security rules refuse. The happy paths are in flows.test.ts.
import { after, before, test } from 'node:test';
import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
  collection,
  collectionGroup,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { createProfile } from '../../src/backend/profiles.ts';
import { acceptFriend, requestFriend } from '../../src/backend/friends.ts';
import { createGroup, joinGroupByCode, leaveGroup, saveReadingGoal } from '../../src/backend/groups.ts';
import { addComment, checkIn, checkInHistory } from '../../src/backend/checkins.ts';
import { sendMessage } from '../../src/backend/messages.ts';
import { addPrayer } from '../../src/backend/prayers.ts';
import { sendNudge } from '../../src/backend/nudges.ts';
import type { Group } from '../../src/backend/types.ts';
import { dbFor, seeded, startEnv } from './env.ts';

let env: RulesTestEnvironment;
let group: Group;
const [owner, member, outsider] = ['owner', 'member', 'outsider'];
const day = '2026-12-07';
const DAY_MS = 86_400_000;
/** A posting time whose 7 days are over. */
const longAgo = () => Timestamp.fromMillis(Date.now() - 7 * DAY_MS - 60_000);

function memberFields(uid: string, role: string, via: string, extra: Record<string, unknown> = {}) {
  return { uid, name: uid, sortName: uid, role, via, joinedAt: serverTimestamp(), ...extra };
}

before(async () => {
  env = await startEnv('demo-wellspring-rules');
  await env.clearFirestore();
  for (const [i, uid] of [owner, member, outsider].entries()) await createProfile(dbFor(env, uid), uid, uid, seeded(i + 40));
  group = await createGroup(dbFor(env, owner), { uid: owner, name: owner }, { name: 'Rules' }, seeded(50));
  await joinGroupByCode(dbFor(env, member), { uid: member, name: member }, group.inviteCode);
  await checkIn(dbFor(env, owner), owner, { day, passages: [], note: 'hi', photos: [] }, [group.id]);
});

after(async () => {
  await env?.cleanup();
});

test('signed-out visitors read nothing', async () => {
  const anon = env.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(anon, 'users', owner)));
  await assertFails(getDoc(doc(anon, 'groups', group.id)));
  await assertFails(getDoc(doc(anon, 'groupCodes', group.inviteCode)));
});

test('outsiders cannot read a group or anything in it', async () => {
  const db = dbFor(env, outsider);
  await assertFails(getDoc(doc(db, 'groups', group.id)));
  for (const sub of ['members', 'checkins', 'messages', 'prayers', 'days']) {
    await assertFails(getDocs(collection(db, 'groups', group.id, sub)));
  }
  await assertSucceeds(getDocs(collection(dbFor(env, member), 'groups', group.id, 'members')));
  // Only your own memberships come back from a search across groups.
  await assertFails(getDocs(query(collection(db, 'groups', group.id, 'members'), where('uid', '==', member))));
});

test('weekly goals are visible to members and only admins can write a valid goal', async () => {
  const refFor = (uid: string) => doc(dbFor(env, uid), 'groups', group.id, 'readingWeeks', day);
  const goal = { days: 4, stake: 'Coffee' };
  await assertFails(setDoc(refFor(member), goal));
  await assertFails(setDoc(refFor(owner), { ...goal, days: 8 }));
  await assertFails(setDoc(refFor(owner), { ...goal, stake: 'x'.repeat(121) }));
  await assertFails(setDoc(refFor(owner), { ...goal, memberIds: [owner, member] }));
  await assertSucceeds(setDoc(refFor(owner), goal));
  await assertSucceeds(getDoc(refFor(member)));
  await assertFails(getDoc(refFor(outsider)));
  await assertFails(updateDoc(refFor(member), { days: 2 }));
});

test('group history pages older check-ins without skipping rows on the same day', async () => {
  const archive = await createGroup(dbFor(env, owner), { uid: owner, name: owner }, { name: 'History' }, seeded(54));
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const days = ['2026-12-06', '2026-12-05'];
    await Promise.all(days.flatMap((date) =>
      Array.from({ length: 12 }, (_, index) =>
        setDoc(doc(db, 'groups', archive.id, 'checkins', `person${index}_${date}`), {
          uid: `person${index}`, day: date, note: 'Read today',
        }),
      ),
    ));
  });
  const db = dbFor(env, owner);
  const first = await checkInHistory(db, owner, archive.id, null);
  if (!first.next || first.items.length !== 20) throw new Error('Expected a full first page');
  const second = await checkInHistory(db, owner, archive.id, first.next);
  if (second.next || second.items.length !== 4) throw new Error('Expected the final four check-ins');
  if (new Set([...first.items, ...second.items].map((item) => item.id)).size !== 24) {
    throw new Error('Expected every check-in exactly once');
  }
  await assertFails(checkInHistory(dbFor(env, outsider), outsider, archive.id, null));
});

test('check-ins are private to you and your friends', async () => {
  await assertFails(getDocs(collection(dbFor(env, outsider), 'users', owner, 'checkins')));
  await assertSucceeds(getDocs(collection(dbFor(env, owner), 'users', owner, 'checkins')));
});

test('nobody checks in or marks a day for someone else', async () => {
  const db = dbFor(env, member);
  await assertFails(setDoc(doc(db, 'users', owner, 'checkins', day), { uid: owner, day, passages: [], note: 'x', photo: null, createdAt: serverTimestamp() }));
  await assertFails(
    setDoc(doc(db, 'groups', group.id, 'checkins', `${owner}_${day}`), {
      uid: owner, day, passages: [], note: 'x', photo: null, createdAt: serverTimestamp(), groupId: group.id, reactions: {}, commentCount: 0,
    }),
  );
  const dayRef = doc(db, 'groups', group.id, 'days', day);
  // Marking yourself read needs your check-in in the same write.
  await assertFails(setDoc(dayRef, { readers: { [member]: true } }, { merge: true }));
  await assertFails(setDoc(dayRef, { readers: { [owner]: deleteField() } }, { merge: true }));
  await assertFails(setDoc(dayRef, { readers: { [outsider]: true } }, { merge: true }));
  const batch = writeBatch(db);
  batch.set(doc(db, 'groups', group.id, 'checkins', `${member}_${day}`), {
    uid: member, day, passages: [], note: 'x', photo: null, createdAt: serverTimestamp(), groupId: group.id, reactions: {}, commentCount: 0,
  });
  batch.set(dayRef, { readers: { [member]: true } }, { merge: true });
  await assertSucceeds(batch.commit());
});

test('a check-in holds at most six passages', async () => {
  const passages = Array.from({ length: 7 }, (_, i) => ({ book: 'Psalms', from: i + 1, to: i + 1 }));
  await assertFails(
    setDoc(doc(dbFor(env, member), 'users', member, 'checkins', '2026-12-08'), { uid: member, day: '2026-12-08', passages, note: null, photo: null, createdAt: serverTimestamp() }),
  );
});

test('photos are documents of their own; older builds still log, but not photos inside the check-in', async () => {
  const ref = doc(dbFor(env, member), 'users', member, 'checkins', '2026-12-09');
  const base = { uid: member, day: '2026-12-09', passages: [], note: 'x', createdAt: serverTimestamp() };
  await assertSucceeds(setDoc(ref, { ...base, photos: [] }));
  await assertSucceeds(setDoc(ref, { ...base, photo: null }));
  await assertFails(setDoc(ref, { ...base, photos: ['a'] }));
  await assertFails(setDoc(ref, { ...base, photo: 'a' }));
});

test('a photo is posted now by the check-in’s owner, in a slot below its count, at most 300,000 characters', async () => {
  const db = dbFor(env, member);
  const date = '2026-12-11';
  const ref = doc(db, 'users', member, 'checkins', date);
  const good = { uid: member, data: 'YQ==', postedAt: serverTimestamp() };
  const post = (n: string, photo: Record<string, unknown>, count = 2, postedAt: unknown = serverTimestamp()) => {
    const batch = writeBatch(db);
    batch.set(ref, { uid: member, day: date, passages: [], note: null, photoCount: count, photosPostedAt: postedAt, createdAt: serverTimestamp() });
    batch.set(doc(ref, 'photos', n), photo);
    return batch.commit();
  };
  await assertSucceeds(post('0', good));
  await assertSucceeds(post('1', good));
  await assertFails(post('2', good)); // past the count
  await assertFails(post('3', good, 3)); // three slots
  await assertFails(post('0', good, 4)); // three photos at most
  await assertFails(post('1', { ...good, postedAt: Timestamp.fromMillis(Date.now() + 30 * DAY_MS) })); // posted later
  await assertFails(post('1', { ...good, postedAt: longAgo() })); // posted earlier
  await assertFails(post('1', good, 2, Timestamp.fromMillis(Date.now() + 30 * DAY_MS))); // a record of its own choosing
  await assertFails(post('1', { ...good, data: 'x'.repeat(300001) }));
  await assertFails(post('1', { ...good, data: '' }));
  await assertFails(post('1', { ...good, uid: owner }));
  await assertFails(post('1', { ...good, caption: 'hi' }));
  // Nobody posts on someone else's check-in.
  await assertFails(setDoc(doc(dbFor(env, owner), 'users', member, 'checkins', date, 'photos', '1'), { ...good, uid: owner }));
  await assertFails(setDoc(doc(dbFor(env, owner), 'groups', group.id, 'checkins', `${member}_${day}`, 'photos', '0'), { ...good, uid: owner }));
});

test('photos: readable by whoever reads the check-in, for 7 days after posting', async () => {
  const [poster, friend, stranger] = ['photo-poster', 'photo-friend', 'photo-stranger'];
  for (const [i, uid] of [poster, friend, stranger].entries()) await createProfile(dbFor(env, uid), uid, uid, seeded(i + 80));
  await requestFriend(dbFor(env, poster), poster, friend);
  await acceptFriend(dbFor(env, friend), friend, poster);
  const crew = await createGroup(dbFor(env, poster), { uid: poster, name: poster }, { name: 'Photos' }, seeded(85));
  await joinGroupByCode(dbFor(env, member), { uid: member, name: member }, crew.inviteCode);
  const date = '2026-12-10';
  await checkIn(dbFor(env, poster), poster, { day: date, passages: [], note: null, photos: [{ base64: 'YQ==' }] }, [crew.id]);
  const own = (uid: string) => doc(dbFor(env, uid), 'users', poster, 'checkins', date, 'photos', '0');
  const shared = (uid: string) => doc(dbFor(env, uid), 'groups', crew.id, 'checkins', `${poster}_${date}`, 'photos', '0');
  await assertSucceeds(getDoc(own(poster)));
  await assertSucceeds(getDoc(own(friend)));
  await assertFails(getDoc(own(stranger)));
  await assertSucceeds(getDoc(shared(member)));
  await assertFails(getDoc(shared(friend))); // a friend outside the group
  await assertFails(getDoc(shared(stranger)));
  // Nobody lists photos: they're read one by one, by id.
  await assertFails(getDocs(collection(dbFor(env, stranger), 'users', poster, 'checkins', date, 'photos')));

  // Once 7 days have passed, nobody reads them, the poster included; their phone has a copy.
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await updateDoc(doc(db, 'users', poster, 'checkins', date, 'photos', '0'), { postedAt: longAgo() });
    await updateDoc(doc(db, 'groups', crew.id, 'checkins', `${poster}_${date}`, 'photos', '0'), { postedAt: longAgo() });
  });
  for (const uid of [poster, friend]) await assertFails(getDoc(own(uid)));
  for (const uid of [poster, member]) await assertFails(getDoc(shared(uid)));
  // The check-in itself stays readable.
  await assertSucceeds(getDoc(doc(dbFor(env, friend), 'users', poster, 'checkins', date)));

  // Your own check-ins can be found anywhere, for clearing photos; nobody else's.
  await assertSucceeds(getDocs(query(collectionGroup(dbFor(env, poster), 'checkins'), where('uid', '==', poster))));
  await assertFails(getDocs(query(collectionGroup(dbFor(env, friend), 'checkins'), where('uid', '==', poster))));
});

test('a photo shared after joining keeps its posting time, and only while others can see it', async () => {
  const db = dbFor(env, member);
  const share = (date: string, postedAt: unknown) => {
    const copy = doc(db, 'groups', group.id, 'checkins', `${member}_${date}`);
    const batch = writeBatch(db);
    batch.set(copy, {
      uid: member, day: date, passages: [], note: null, photoCount: 1, photosPostedAt: postedAt,
      createdAt: serverTimestamp(), groupId: group.id, reactions: {}, commentCount: 0,
    });
    batch.set(doc(copy, 'photos', '0'), { uid: member, data: 'YQ==', postedAt });
    return batch.commit();
  };
  const postedOn = async (date: string) => {
    await checkIn(db, member, { day: date, passages: [], note: null, photos: [{ base64: 'YQ==' }] }, []);
    return (await getDoc(doc(db, 'users', member, 'checkins', date, 'photos', '0'))).data()!.postedAt as Timestamp;
  };
  const postedAt = await postedOn('2026-12-12');
  await assertFails(share('2026-12-12', Timestamp.fromMillis(postedAt.toMillis() - 60_000))); // another time
  await assertSucceeds(share('2026-12-12', postedAt));

  // Past its 7 days, it isn't shared any more.
  await postedOn('2026-12-13');
  const old = longAgo();
  await env.withSecurityRulesDisabled(async (context) => {
    await updateDoc(doc(context.firestore(), 'users', member, 'checkins', '2026-12-13'), { photosPostedAt: old });
    await updateDoc(doc(context.firestore(), 'users', member, 'checkins', '2026-12-13', 'photos', '0'), { postedAt: old });
  });
  await assertFails(share('2026-12-13', old));
});

test('photos: the poster deletes them any time, also after leaving; admins in their group; nobody else', async () => {
  const [poster, admin] = ['delete-poster', 'delete-admin'];
  for (const [i, uid] of [poster, admin].entries()) await createProfile(dbFor(env, uid), uid, uid, seeded(i + 90));
  const crew = await createGroup(dbFor(env, admin), { uid: admin, name: admin }, { name: 'Deletes' }, seeded(95));
  for (const uid of [poster, member]) await joinGroupByCode(dbFor(env, uid), { uid, name: uid }, crew.inviteCode);
  const date = '2026-12-14';
  const photos = [{ base64: 'YQ==' }, { base64: 'Yg==' }];
  await checkIn(dbFor(env, poster), poster, { day: date, passages: [], note: 'x', photos }, [crew.id]);
  const copy = (uid: string) => doc(dbFor(env, uid), 'groups', crew.id, 'checkins', `${poster}_${date}`);
  const photo = (uid: string, n: string) => doc(copy(uid), 'photos', n);

  await assertFails(deleteDoc(doc(dbFor(env, member), 'users', poster, 'checkins', date, 'photos', '0')));
  await assertFails(deleteDoc(photo(member, '0')));
  await assertSucceeds(deleteDoc(photo(admin, '0')));
  await assertSucceeds(deleteDoc(doc(dbFor(env, poster), 'users', poster, 'checkins', date, 'photos', '0')));

  // After leaving, the poster still deletes their photos there and clears the record, nothing else.
  await leaveGroup(dbFor(env, poster), poster, { ...crew, ownerId: admin });
  await assertFails(getDoc(photo(poster, '1')));
  await assertSucceeds(deleteDoc(photo(poster, '1')));
  await assertFails(updateDoc(copy(poster), { note: 'changed' }));
  await assertFails(updateDoc(copy(poster), { photosPostedAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(copy(poster), { photosPostedAt: deleteField() }));
  await assertFails(updateDoc(copy(member), { photoCount: 0 }));
});

test('joining takes the current code; nobody adds strangers or makes themselves admin', async () => {
  const db = dbFor(env, outsider);
  const mine = doc(db, 'groups', group.id, 'members', outsider);
  await assertFails(setDoc(mine, memberFields(outsider, 'member', 'code', { code: 'ZZZZZZ' })));
  await assertFails(setDoc(mine, memberFields(outsider, 'admin', 'code', { code: group.inviteCode })));
  await assertFails(setDoc(mine, { ...memberFields(outsider, 'member', 'code', { code: group.inviteCode }), name: 'Pastor' }));
  // A member can't add someone who isn't their friend.
  await assertFails(setDoc(doc(dbFor(env, member), 'groups', group.id, 'members', outsider), memberFields(outsider, 'member', 'friend')));
  // Members can't promote themselves, take ownership or rename the group.
  await assertFails(updateDoc(doc(dbFor(env, member), 'groups', group.id, 'members', member), { role: 'admin' }));
  await assertFails(updateDoc(doc(dbFor(env, member), 'groups', group.id), { ownerId: member }));
  await assertFails(updateDoc(doc(dbFor(env, member), 'groups', group.id), { name: 'Mine now' }));
  await assertFails(deleteDoc(doc(dbFor(env, member), 'groups', group.id, 'members', owner)));
  // The owner can't leave without handing the group on.
  await assertFails(deleteDoc(doc(dbFor(env, owner), 'groups', group.id, 'members', owner)));
});

test('a group starts with only its creator', async () => {
  const db = dbFor(env, outsider);
  const ref = doc(collection(db, 'groups'));
  const batch = writeBatch(db);
  batch.set(ref, {
    name: 'Packed', description: '', photo: null, ownerId: outsider, inviteCode: 'ABCDEF', joinMode: 'open', plan: null, createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'groupCodes', 'ABCDEF'), { groupId: ref.id, name: 'Packed', joinMode: 'open' });
  batch.set(doc(ref, 'members', outsider), memberFields(outsider, 'admin', 'created'));
  batch.set(doc(ref, 'members', owner), memberFields(owner, 'member', 'created'));
  await assertFails(batch.commit());
});

test('requests go only to groups that approve members', async () => {
  await assertFails(
    setDoc(doc(dbFor(env, outsider), 'groups', group.id, 'requests', outsider), { uid: outsider, name: outsider, code: group.inviteCode, createdAt: serverTimestamp() }),
  );
});

test('reactions are your own; comment counts move by one', async () => {
  const ref = doc(dbFor(env, member), 'groups', group.id, 'checkins', `${owner}_${day}`);
  await assertSucceeds(updateDoc(ref, { [`reactions.${member}`]: '🙏' }));
  await assertFails(updateDoc(ref, { [`reactions.${owner}`]: '🙏' }));
  await assertFails(updateDoc(ref, { commentCount: 10 }));
  await assertFails(updateDoc(ref, { note: 'edited by someone else' }));
});

test('replies point to an existing root comment on the same check-in', async () => {
  const db = dbFor(env, member);
  const comments = collection(db, 'groups', group.id, 'checkins', `${owner}_${day}`, 'comments');
  const root = doc(comments);
  const reply = doc(comments);
  const body = { uid: member, text: 'Thanks for sharing!', createdAt: serverTimestamp() };
  await assertSucceeds(setDoc(root, body));
  await assertSucceeds(setDoc(reply, { ...body, replyTo: root.id }));
  await assertFails(setDoc(doc(comments), { ...body, replyTo: reply.id }));
  await assertFails(setDoc(doc(comments), { ...body, replyTo: doc(comments).id }));
});

test('prayers: only the person who asked closes them', async () => {
  const db = dbFor(env, owner);
  const ref = doc(collection(db, 'groups', group.id, 'prayers'));
  await assertSucceeds(setDoc(ref, { uid: owner, text: 'Wisdom', status: 'open', praying: {}, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
  const theirs = doc(dbFor(env, member), 'groups', group.id, 'prayers', ref.id);
  await assertSucceeds(updateDoc(theirs, { [`praying.${member}`]: true }));
  await assertFails(updateDoc(theirs, { [`praying.${owner}`]: true }));
  await assertFails(updateDoc(theirs, { status: 'answered', updatedAt: serverTimestamp() }));
});

test('nudges: create-only, between members, signed as yourself', async () => {
  const db = dbFor(env, member);
  const ref = doc(db, 'users', owner, 'nudges', `${member}_${day}`);
  await assertSucceeds(setDoc(ref, { from: member, groupId: group.id, day, createdAt: serverTimestamp() }));
  await assertFails(setDoc(ref, { from: member, groupId: group.id, day, createdAt: serverTimestamp() }));
  await assertFails(setDoc(doc(db, 'users', owner, 'nudges', `${outsider}_${day}`), { from: outsider, groupId: group.id, day, createdAt: serverTimestamp() }));
  await assertFails(
    setDoc(doc(dbFor(env, outsider), 'users', owner, 'nudges', `${outsider}_${day}`), { from: outsider, groupId: group.id, day, createdAt: serverTimestamp() }),
  );
  await assertFails(getDocs(collection(db, 'users', owner, 'nudges')));
});

test('friend requests are between the two people only', async () => {
  const db = dbFor(env, outsider);
  await assertFails(setDoc(doc(db, 'friendships', 'member_owner'), { members: ['member', 'owner'], requester: owner, status: 'accepted', createdAt: serverTimestamp() }));
  await assertSucceeds(setDoc(doc(db, 'friendships', 'outsider_owner'), { members: ['outsider', 'owner'], requester: outsider, status: 'pending', createdAt: serverTimestamp() }));
  // The person who asked can't accept their own request.
  await assertFails(updateDoc(doc(db, 'friendships', 'outsider_owner'), { status: 'accepted' }));
  await assertFails(getDocs(query(collection(dbFor(env, member), 'friendships'), where('members', 'array-contains', owner))));
});

test('profiles: one code each, only your own, small pictures', async () => {
  await assertFails(updateDoc(doc(dbFor(env, member), 'users', owner), { name: 'Hacked' }));
  await assertFails(updateDoc(doc(dbFor(env, owner), 'users', owner), { friendCode: 'ABCDEF' }));
  await assertFails(updateDoc(doc(dbFor(env, owner), 'users', owner), { photo: 'x'.repeat(40001) }));
  await assertFails(setDoc(doc(dbFor(env, outsider), 'friendCodes', 'QQQQQQ'), { uid: owner }));
});

test('pinned groups are yours alone and hold at most three', async () => {
  const mine = doc(dbFor(env, member), 'users', member, 'settings', 'main');
  await assertSucceeds(setDoc(mine, { pinnedGroups: [group.id, 'b', 'c'] }));
  await assertSucceeds(getDoc(mine));
  await assertFails(setDoc(mine, { pinnedGroups: ['a', 'b', 'c', 'd'] }));
  await assertFails(setDoc(mine, { pinnedGroups: [], theme: 'dark' }));
  await assertFails(setDoc(doc(dbFor(env, member), 'users', member, 'settings', 'other'), { pinnedGroups: [] }));
  await assertFails(getDoc(doc(dbFor(env, owner), 'users', member, 'settings', 'main')));
  await assertFails(setDoc(doc(dbFor(env, owner), 'users', member, 'settings', 'main'), { pinnedGroups: [] }));
});

test('your blocked list is yours alone, never holds you and has room for 500', async () => {
  const mine = doc(dbFor(env, member), 'users', member, 'settings', 'main');
  await assertSucceeds(setDoc(mine, { blocked: [outsider] }, { merge: true }));
  await assertSucceeds(setDoc(mine, { pinnedGroups: [group.id], blocked: [outsider] }));
  await assertSucceeds(setDoc(mine, { blocked: Array.from({ length: 500 }, (_, i) => `person${i}`) }));
  await assertFails(setDoc(mine, { blocked: Array.from({ length: 501 }, (_, i) => `person${i}`) }));
  await assertFails(setDoc(mine, { blocked: [outsider, member] }));
  await assertFails(setDoc(mine, { blocked: outsider }));
  await assertFails(getDoc(doc(dbFor(env, outsider), 'users', member, 'settings', 'main')));
  await assertFails(setDoc(doc(dbFor(env, outsider), 'users', member, 'settings', 'main'), { blocked: [] }));
  await assertSucceeds(setDoc(mine, { pinnedGroups: [], blocked: [] }));
});

test('reports: sent as yourself about someone else, including blocks; the app never reads or changes them', async () => {
  const db = dbFor(env, member);
  const report = { reporter: member, kind: 'message', about: owner, path: `groups/${group.id}/messages/m1`, reason: 'offensive', text: 'Words', createdAt: serverTimestamp() };
  const ref = doc(collection(db, 'reports'));
  await assertSucceeds(setDoc(ref, report));
  await assertFails(getDoc(ref));
  await assertFails(getDocs(collection(db, 'reports')));
  await assertFails(updateDoc(ref, { reason: 'spam' }));
  await assertFails(deleteDoc(ref));
  const fresh = () => doc(collection(db, 'reports'));
  await assertFails(setDoc(fresh(), { ...report, reporter: outsider }));
  await assertFails(setDoc(fresh(), { ...report, about: member }));
  await assertFails(setDoc(fresh(), { ...report, reason: 'boring' }));
  await assertSucceeds(setDoc(fresh(), { ...report, kind: 'group', path: `groups/${group.id}` }));
  await assertSucceeds(setDoc(fresh(), { ...report, kind: 'profile', reason: 'blocked', text: '' }));
  await assertFails(setDoc(fresh(), { ...report, kind: 'reading' }));
  await assertFails(setDoc(fresh(), { ...report, text: 'x'.repeat(1001) }));
  await assertFails(setDoc(fresh(), { ...report, path: '' }));
  await assertFails(setDoc(fresh(), { ...report, seen: true }));
  await assertFails(setDoc(doc(collection(env.unauthenticatedContext().firestore(), 'reports')), report));
});

test('favorite verse: only your own, and short', async () => {
  const mine = doc(dbFor(env, member), 'users', member);
  await assertSucceeds(updateDoc(mine, { verse: 'John 15:5' }));
  await assertSucceeds(updateDoc(mine, { verse: null }));
  await assertFails(updateDoc(mine, { verse: 'x'.repeat(121) }));
  await assertFails(updateDoc(mine, { color: 1 }));
  await assertFails(updateDoc(doc(dbFor(env, owner), 'users', member), { verse: 'John 1:1' }));
});

test('lifetime reading stats are yours alone and stay small', async () => {
  const stats = (uid: string, of = member) => doc(dbFor(env, uid), 'users', of, 'settings', 'stats');
  await assertSucceeds(setDoc(stats(member), { chapters: 'ff00', longestStreak: 12 }));
  await assertSucceeds(getDoc(stats(member)));
  await assertFails(setDoc(stats(member), { chapters: 'f'.repeat(301), longestStreak: 1 }));
  await assertFails(setDoc(stats(member), { chapters: 'ff', longestStreak: -1 }));
  await assertFails(setDoc(stats(member), { chapters: 'ff', longestStreak: 1, books: 3 }));
  await assertFails(setDoc(stats(member), { pinnedGroups: [] }));
  await assertFails(getDoc(stats(owner)));
  await assertFails(setDoc(stats(owner), { chapters: '', longestStreak: 0 }));
  await assertSucceeds(deleteDoc(stats(member)));
});

test('only admins set this week\'s passage, and it must be a passage', async () => {
  const groupAs = (uid: string) => doc(dbFor(env, uid), 'groups', group.id);
  const weekPassage = { week: day, passage: { book: 'John', from: 15, to: 15 } };
  await assertFails(updateDoc(groupAs(member), { weekPassage }));
  await assertFails(updateDoc(groupAs(owner), { weekPassage: { week: 'monday', passage: weekPassage.passage } }));
  await assertFails(updateDoc(groupAs(owner), { weekPassage: { ...weekPassage, note: 'hi' } }));
  await assertFails(updateDoc(groupAs(owner), { weekPassage: { week: day, passage: { book: 'John', from: '15', to: 15 } } }));
  await assertSucceeds(updateDoc(groupAs(owner), { weekPassage }));
  await assertSucceeds(updateDoc(groupAs(owner), { weekPassage: null }));
});

test('a username is claimed together with your profile, taken once, and the old one freed', async () => {
  const db = dbFor(env, outsider);
  const claim = (name: string, old?: string) => {
    const batch = writeBatch(db);
    batch.set(doc(db, 'usernames', name), { uid: outsider });
    batch.update(doc(db, 'users', outsider), { username: name });
    if (old) batch.delete(doc(db, 'usernames', old));
    return batch.commit();
  };
  // A claim without the profile, or the profile without its claim, is refused.
  await assertFails(setDoc(doc(db, 'usernames', 'outsider'), { uid: outsider }));
  await assertFails(updateDoc(doc(db, 'users', outsider), { username: 'outsider' }));
  await assertFails(claim('Bad Name'));
  await assertFails(claim('two..dots'));
  await assertSucceeds(claim('outsider'));
  // Nobody else can take it or free it.
  const other = dbFor(env, member);
  const takeover = writeBatch(other);
  takeover.set(doc(other, 'usernames', 'outsider'), { uid: member });
  takeover.update(doc(other, 'users', member), { username: 'outsider' });
  await assertFails(takeover.commit());
  await assertFails(deleteDoc(doc(other, 'usernames', 'outsider')));
  // A new username must free the old one.
  await assertFails(claim('outsider2'));
  await assertSucceeds(claim('outsider2', 'outsider'));
});

test('a new profile carries a username only when it claims it in the same write', async () => {
  const profile = (uid: string, code: string, extra: Record<string, unknown>) => {
    const db = dbFor(env, uid);
    const batch = writeBatch(db);
    batch.set(doc(db, 'friendCodes', code), { uid });
    batch.set(doc(db, 'users', uid), { name: uid, friendCode: code, streak: { count: 0, lastDay: null }, photo: null, createdAt: serverTimestamp(), ...extra });
    return batch.commit();
  };
  await assertFails(profile('newcomer1', 'NEWC22', { username: 'newcomer1' }));
  await assertSucceeds(profile('newcomer2', 'NEWD22', {}));
  await assertSucceeds(createProfile(dbFor(env, 'newcomer3'), 'newcomer3', 'New', seeded(60), 'newcomer3'));
});

test('after leaving, you still delete your own posts in the group, and nobody else’s', async () => {
  const [admin, leaver, stayer] = ['left-admin', 'left-poster', 'left-stayer'];
  for (const [i, uid] of [admin, leaver, stayer].entries()) await createProfile(dbFor(env, uid), uid, uid, seeded(i + 120));
  const crew = await createGroup(dbFor(env, admin), { uid: admin, name: admin }, { name: 'Left behind' }, seeded(125));
  for (const uid of [leaver, stayer]) await joinGroupByCode(dbFor(env, uid), { uid, name: uid }, crew.inviteCode);
  const date = '2026-12-15';
  for (const uid of [admin, leaver, stayer]) {
    await checkIn(dbFor(env, uid), uid, { day: date, passages: [], note: uid, photos: uid === leaver ? [{ base64: 'YQ==' }] : [] }, [crew.id]);
  }
  for (const uid of [leaver, stayer]) {
    await addComment(dbFor(env, uid), uid, crew.id, `${admin}_${date}`, `From ${uid}`);
    await sendMessage(dbFor(env, uid), uid, crew.id, `From ${uid}`);
    await addPrayer(dbFor(env, uid), uid, crew.id, `For ${uid}`);
  }
  const at = (uid: string, ...path: string[]) => doc(dbFor(env, uid), 'groups', crew.id, ...path);
  const idOf = async (by: string, ...path: string[]) => {
    const snap = await getDocs(query(collection(dbFor(env, admin), 'groups', crew.id, ...path), where('uid', '==', by)));
    return snap.docs[0].id;
  };
  const posts = async (by: string) => ({
    comment: ['checkins', `${admin}_${date}`, 'comments', await idOf(by, 'checkins', `${admin}_${date}`, 'comments')],
    message: ['messages', await idOf(by, 'messages')],
    prayer: ['prayers', await idOf(by, 'prayers')],
    checkIn: ['checkins', `${by}_${date}`],
  });
  const mine = await posts(leaver);
  const theirs = await posts(stayer);
  await leaveGroup(dbFor(env, leaver), leaver, crew);

  // Members other than an admin, and outsiders, can't delete what the leaver wrote.
  for (const uid of [stayer, outsider]) {
    for (const path of Object.values(mine)) await assertFails(deleteDoc(at(uid, ...path)));
  }
  // The leaver reads nothing of the group's and deletes nobody else's posts there.
  await assertFails(getDocs(collection(dbFor(env, leaver), 'groups', crew.id, 'messages')));
  await assertFails(getDoc(at(leaver, ...theirs.message)));
  for (const path of Object.values(theirs)) await assertFails(deleteDoc(at(leaver, ...path)));
  // Their own posts turn up across groups for them alone.
  for (const sub of ['checkins', 'comments', 'messages', 'prayers']) {
    await assertSucceeds(getDocs(query(collectionGroup(dbFor(env, leaver), sub), where('uid', '==', leaver))));
    await assertFails(getDocs(query(collectionGroup(dbFor(env, stayer), sub), where('uid', '==', leaver))));
  }
  // Outside the group, the comment count and the day's readers don't move, except their own mark
  // leaving with their check-in.
  const day = at(leaver, 'days', date);
  await assertFails(updateDoc(at(leaver, 'checkins', `${admin}_${date}`), { commentCount: increment(-1) }));
  await assertFails(setDoc(day, { readers: { [stayer]: deleteField() } }, { merge: true }));
  await assertFails(setDoc(day, { readers: { [leaver]: deleteField() } }, { merge: true })); // the check-in is still there
  await assertFails(setDoc(at(leaver, 'days', '2026-12-16'), { readers: {} })); // a day the group doesn't have

  await assertSucceeds(deleteDoc(at(leaver, ...mine.comment)));
  await assertSucceeds(deleteDoc(at(leaver, ...mine.message)));
  await assertSucceeds(deleteDoc(at(leaver, ...mine.prayer)));
  const db = dbFor(env, leaver);
  const copy = doc(db, 'groups', crew.id, ...mine.checkIn);
  const batch = writeBatch(db);
  batch.delete(doc(copy, 'photos', '0'));
  batch.delete(copy);
  batch.set(doc(db, 'groups', crew.id, 'days', date), { readers: { [leaver]: deleteField() } }, { merge: true });
  await assertSucceeds(batch.commit());
  const readers = (await getDoc(at(admin, 'days', date))).data()!.readers as Record<string, boolean>;
  if (Object.keys(readers).sort().join() !== [admin, stayer].join()) throw new Error(`Expected the others' marks to stay, got ${Object.keys(readers)}`);
  // Leaving doesn't let them mark the day read again.
  await assertFails(setDoc(day, { readers: { [leaver]: true } }, { merge: true }));
});

test('in a group the first build deleted, you delete your check-in copy and take your mark off', async () => {
  const [poster, date] = ['first-build-poster', '2026-12-17'];
  await createProfile(dbFor(env, poster), poster, poster, seeded(130));
  // The first build's group deletes left check-ins and messages, and it kept no days.
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'groups', 'first-build', 'checkins', `${poster}_${date}`), { uid: poster, day: date, passage: null, note: 'old', createdAt: serverTimestamp() });
    await setDoc(doc(db, 'groups', 'first-build', 'messages', 'm1'), { uid: poster, text: 'old', createdAt: serverTimestamp() });
  });
  const db = dbFor(env, poster);
  const day = doc(db, 'groups', 'first-build', 'days', date);
  await assertFails(setDoc(day, { readers: { [poster]: true } }));
  await assertFails(deleteDoc(doc(dbFor(env, outsider), 'groups', 'first-build', 'checkins', `${poster}_${date}`)));
  const batch = writeBatch(db);
  batch.delete(doc(db, 'groups', 'first-build', 'checkins', `${poster}_${date}`));
  batch.set(day, { readers: { [poster]: deleteField() } }, { merge: true });
  await assertSucceeds(batch.commit());
  await assertSucceeds(deleteDoc(doc(db, 'groups', 'first-build', 'messages', 'm1')));
});

test('join requests: you find and withdraw your own, in any group; nobody else’s', async () => {
  const [approver, asker] = ['requests-admin', 'requests-asker'];
  for (const [i, uid] of [approver, asker].entries()) await createProfile(dbFor(env, uid), uid, uid, seeded(i + 132));
  const crew = await createGroup(dbFor(env, approver), { uid: approver, name: approver }, { name: 'Asks', joinMode: 'approval' }, seeded(135));
  await joinGroupByCode(dbFor(env, asker), { uid: asker, name: asker }, crew.inviteCode);
  const mine = query(collectionGroup(dbFor(env, asker), 'requests'), where('uid', '==', asker));
  await assertSucceeds(getDocs(mine));
  await assertFails(getDocs(collectionGroup(dbFor(env, asker), 'requests')));
  await assertFails(getDocs(query(collectionGroup(dbFor(env, outsider), 'requests'), where('uid', '==', asker))));
  await assertFails(deleteDoc(doc(dbFor(env, outsider), 'groups', crew.id, 'requests', asker)));
  await assertSucceeds(deleteDoc(doc(dbFor(env, asker), 'groups', crew.id, 'requests', asker)));
});

test('nudges: the sender finds and deletes the ones they sent; nobody else does', async () => {
  const date = '2026-12-08';
  if (!(await sendNudge(dbFor(env, member), member, owner, group.id, date))) throw new Error('Expected the nudge to be sent');
  const sent = doc(dbFor(env, member), 'users', owner, 'nudges', `${member}_${date}`);
  await assertSucceeds(getDocs(query(collectionGroup(dbFor(env, member), 'nudges'), where('from', '==', member))));
  await assertFails(getDocs(query(collectionGroup(dbFor(env, outsider), 'nudges'), where('from', '==', member))));
  await assertFails(deleteDoc(doc(dbFor(env, outsider), 'users', owner, 'nudges', `${member}_${date}`)));
  await assertSucceeds(deleteDoc(sent));
});

test('only admins delete a group’s reading goals', async () => {
  const goal = (uid: string) => doc(dbFor(env, uid), 'groups', group.id, 'readingWeeks', '2026-12-14');
  await saveReadingGoal(dbFor(env, owner), group.id, '2026-12-14', { days: 5, stake: 'Lunch' });
  await assertFails(deleteDoc(goal(member)));
  await assertFails(deleteDoc(goal(outsider)));
  await assertSucceeds(deleteDoc(goal(owner)));
});
