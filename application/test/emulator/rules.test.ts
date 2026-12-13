// What the security rules refuse. The happy paths are in flows.test.ts.
import { after, before, test } from 'node:test';
import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { arrayUnion, collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore';
import { createProfile } from '../../src/backend/profiles.ts';
import { createGroup } from '../../src/backend/groups.ts';
import { checkIn, checkInHistory } from '../../src/backend/checkins.ts';
import type { Group } from '../../src/backend/types.ts';
import { dbFor, seeded, startEnv } from './env.ts';

let env: RulesTestEnvironment;
let group: Group;
const [owner, member, outsider] = ['owner', 'member', 'outsider'];
const day = '2026-12-06';

before(async () => {
  env = await startEnv('demo-lamplight-rules');
  await env.clearFirestore();
  for (const [i, uid] of [owner, member, outsider].entries()) await createProfile(dbFor(env, uid), uid, uid, seeded(i + 40));
  group = await createGroup(dbFor(env, owner), owner, 'Rules', seeded(50));
  await updateDoc(doc(dbFor(env, member), 'groups', group.id), { memberIds: arrayUnion(member), [`joins.${member}`]: group.inviteCode });
  await checkIn(dbFor(env, owner), owner, { day, passage: null, note: 'hi', photo: null }, [group.id]);
});

after(async () => {
  await env?.cleanup();
});

test('signed-out visitors read nothing', async () => {
  const anon = env.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(anon, 'users', owner)));
  await assertFails(getDoc(doc(anon, 'groups', group.id)));
});

test('outsiders cannot read a group, its check-ins or its thread', async () => {
  const db = dbFor(env, outsider);
  await assertFails(getDoc(doc(db, 'groups', group.id)));
  await assertFails(getDocs(collection(db, 'groups', group.id, 'checkins')));
  await assertFails(getDocs(collection(db, 'groups', group.id, 'messages')));
  await assertSucceeds(getDocs(collection(dbFor(env, member), 'groups', group.id, 'checkins')));
});

test('weekly goals are visible to members and only the owner can write a valid goal', async () => {
  const refFor = (uid: string) => doc(dbFor(env, uid), 'groups', group.id, 'readingWeeks', day);
  const goal = { days: 4, stake: 'Coffee', memberIds: [owner, member] };
  await assertFails(setDoc(refFor(member), goal));
  await assertFails(setDoc(refFor(owner), { ...goal, days: 8 }));
  await assertFails(setDoc(refFor(owner), { ...goal, stake: 'x'.repeat(121) }));
  await assertFails(setDoc(refFor(owner), { ...goal, memberIds: [owner, outsider] }));
  await assertSucceeds(setDoc(refFor(owner), goal));
  await assertSucceeds(getDoc(refFor(member)));
  await assertFails(getDoc(refFor(outsider)));
  await assertFails(updateDoc(refFor(member), { days: 2 }));
});

test('group history pages older check-ins without skipping rows on the same day', async () => {
  const archive = await createGroup(dbFor(env, owner), owner, 'History', seeded(54));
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

test('nobody checks in for someone else', async () => {
  const db = dbFor(env, member);
  await assertFails(setDoc(doc(db, 'users', owner, 'checkins', day), { uid: owner, day, passage: null, note: 'x', photo: null, createdAt: serverTimestamp() }));
  await assertFails(
    setDoc(doc(db, 'groups', group.id, 'checkins', `${owner}_${day}`), {
      uid: owner, day, passage: null, note: 'x', photo: null, createdAt: serverTimestamp(), groupId: group.id, reactions: {}, commentCount: 0,
    }),
  );
});

test('a group cannot be created already full of other people', async () => {
  const db = dbFor(env, outsider);
  const ref = doc(collection(db, 'groups'));
  await assertFails(
    setDoc(ref, {
      name: 'Packed', ownerId: outsider, memberIds: [outsider, owner, member], inviteCode: 'ABCDEF',
      streak: { count: 0, lastDay: null }, createdAt: serverTimestamp(),
    }),
  );
});

test('members cannot take over ownership, add strangers in bulk, or join twice over the cap', async () => {
  const db = dbFor(env, member);
  const ref = doc(db, 'groups', group.id);
  await assertFails(updateDoc(ref, { ownerId: member }));
  await assertFails(updateDoc(ref, { memberIds: arrayUnion('x1', 'x2') }));
  await assertFails(updateDoc(ref, { name: 'Mine now' }));
  await assertFails(updateDoc(doc(dbFor(env, outsider), 'groups', group.id), { memberIds: arrayUnion(outsider), [`joins.${outsider}`]: 'ZZZZZZ' }));
  await assertFails(updateDoc(doc(dbFor(env, outsider), 'groups', group.id), { memberIds: arrayUnion(outsider) }));
  // Another member's saved code does not let you in.
  await assertFails(
    updateDoc(doc(dbFor(env, outsider), 'groups', group.id), { memberIds: arrayUnion(outsider), [`joins.${member}`]: group.inviteCode }),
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

test('friend requests are between the two people only', async () => {
  const db = dbFor(env, outsider);
  await assertFails(setDoc(doc(db, 'friendships', 'member_owner'), { members: ['member', 'owner'], requester: owner, status: 'accepted', createdAt: serverTimestamp() }));
  await assertSucceeds(setDoc(doc(db, 'friendships', 'outsider_owner'), { members: ['outsider', 'owner'], requester: outsider, status: 'pending', createdAt: serverTimestamp() }));
  // The person who asked can't accept their own request.
  await assertFails(updateDoc(doc(db, 'friendships', 'outsider_owner'), { status: 'accepted' }));
  await assertFails(getDocs(query(collection(dbFor(env, member), 'friendships'), where('members', 'array-contains', owner))));
});

test('profiles: one code each, and only your own', async () => {
  await assertFails(updateDoc(doc(dbFor(env, member), 'users', owner), { name: 'Hacked' }));
  await assertFails(updateDoc(doc(dbFor(env, owner), 'users', owner), { friendCode: 'ABCDEF' }));
  await assertFails(setDoc(doc(dbFor(env, outsider), 'friendCodes', 'QQQQQQ'), { uid: owner }));
});

test('multi-photo check-ins enforce 400000-char cap, 4-photo limit, legacy compatibility, and group membership', async () => {
  const multiDay = '2026-12-07';
  const legacyDay = '2026-12-08';
  const ownerDb = dbFor(env, owner);
  const memberDb = dbFor(env, member);
  const outsiderDb = dbFor(env, outsider);
  const chunk = 'a'.repeat(100_000);

  // 4 synthetic photos totaling exactly 400,000 chars succeed on personal and group check-ins.
  await assertSucceeds(
    setDoc(doc(ownerDb, 'users', owner, 'checkins', multiDay), {
      uid: owner,
      day: multiDay,
      passage: null,
      note: 'Four photos',
      photo: chunk,
      extraPhotos: [chunk, chunk, chunk],
      createdAt: serverTimestamp(),
    }),
  );
  const groupCheckInRef = doc(ownerDb, 'groups', group.id, 'checkins', `${owner}_${multiDay}`);
  await assertSucceeds(
    setDoc(groupCheckInRef, {
      uid: owner,
      day: multiDay,
      passage: null,
      note: 'Four photos',
      photo: chunk,
      extraPhotos: [chunk, chunk, chunk],
      createdAt: serverTimestamp(),
      groupId: group.id,
      reactions: {},
      commentCount: 0,
    }),
  );

  // Legacy single-photo writes omitting extraPhotos still succeed on create and update.
  const legacyRef = doc(ownerDb, 'users', owner, 'checkins', legacyDay);
  await assertSucceeds(
    setDoc(legacyRef, {
      uid: owner,
      day: legacyDay,
      passage: null,
      note: 'Legacy',
      photo: 'aGVsbG8=',
      createdAt: serverTimestamp(),
    }),
  );
  await assertSucceeds(updateDoc(legacyRef, { note: 'Legacy updated' }));

  // Over 4 photos (photo + 4 extraPhotos) fails.
  const overCountDay = '2026-12-09';
  await assertFails(
    setDoc(doc(ownerDb, 'users', owner, 'checkins', overCountDay), {
      uid: owner,
      day: overCountDay,
      passage: null,
      note: null,
      photo: 'a',
      extraPhotos: ['b', 'c', 'd', 'e'],
      createdAt: serverTimestamp(),
    }),
  );

  // Combined length of 400,001 chars fails on both personal and group check-ins.
  await assertFails(
    setDoc(doc(ownerDb, 'users', owner, 'checkins', overCountDay), {
      uid: owner,
      day: overCountDay,
      passage: null,
      note: null,
      photo: chunk + 'x',
      extraPhotos: [chunk, chunk, chunk],
      createdAt: serverTimestamp(),
    }),
  );
  await assertFails(
    setDoc(doc(ownerDb, 'groups', group.id, 'checkins', `${owner}_${overCountDay}`), {
      uid: owner,
      day: overCountDay,
      passage: null,
      note: null,
      photo: chunk + 'x',
      extraPhotos: [chunk, chunk, chunk],
      createdAt: serverTimestamp(),
      groupId: group.id,
      reactions: {},
      commentCount: 0,
    }),
  );

  // Invalid extraPhotos shapes fail (non-list, empty string, non-string, or primary null with extraPhotos).
  await assertFails(updateDoc(legacyRef, { extraPhotos: 'not-a-list' }));
  await assertFails(updateDoc(legacyRef, { extraPhotos: [''] }));
  await assertFails(updateDoc(legacyRef, { extraPhotos: [123] }));
  await assertFails(updateDoc(legacyRef, { photo: null, extraPhotos: ['b'] }));

  // Strictly group-member-only: outsiders cannot read/write, and other members cannot edit photo/extraPhotos.
  await assertFails(getDoc(doc(outsiderDb, 'groups', group.id, 'checkins', `${owner}_${multiDay}`)));
  await assertFails(
    setDoc(doc(outsiderDb, 'groups', group.id, 'checkins', `${outsider}_${multiDay}`), {
      uid: outsider,
      day: multiDay,
      passage: null,
      note: 'Intruder',
      photo: 'aGVsbG8=',
      extraPhotos: [],
      createdAt: serverTimestamp(),
      groupId: group.id,
      reactions: {},
      commentCount: 0,
    }),
  );
  await assertFails(
    updateDoc(doc(memberDb, 'groups', group.id, 'checkins', `${owner}_${multiDay}`), {
      photo: 'aGVsbG8=',
      extraPhotos: [],
    }),
  );

  // Owner can edit down to 1 photo or 0 photos.
  await assertSucceeds(updateDoc(groupCheckInRef, { photo: 'aGVsbG8=', extraPhotos: [] }));
  await assertSucceeds(updateDoc(groupCheckInRef, { photo: null, extraPhotos: [] }));
});
