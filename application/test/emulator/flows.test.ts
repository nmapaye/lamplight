// End-to-end flows through the app's own data layer, against the Firestore emulator and the
// real security rules. Run with `npm run test:emulator`.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { doc, getDoc } from 'firebase/firestore';
import { addDays, weekOf } from '../../src/domain/dates.ts';
import { MAX_GROUP_SIZE, dayStatus, weekGrid } from '../../src/domain/groups.ts';
import { createProfile, getProfile, getProfiles } from '../../src/backend/profiles.ts';
import {
  acceptFriend,
  areFriends,
  removeFriend,
  requestFriend,
  requestFriendByCode,
  sortFriendships,
  watchFriendships,
} from '../../src/backend/friends.ts';
import {
  addMembers,
  createGroup,
  getMyGroups,
  joinGroupByCode,
  leaveGroup,
  newInviteCode,
  removeMember,
} from '../../src/backend/groups.ts';
import {
  addComment,
  checkIn,
  checkInHistory,
  getMyCheckIn,
  react,
  recentFriendCheckIns,
  recentGroupCheckIns,
  shareCheckInWithGroup,
  toCheckIn,
  undoCheckIn,
  watchGroupCheckIns,
} from '../../src/backend/checkins.ts';
import { sendMessage, watchMessages } from '../../src/backend/messages.ts';
import { deleteMyData } from '../../src/backend/account.ts';
import type { Friendship } from '../../src/backend/types.ts';
import { dbFor, seeded, startEnv } from './env.ts';
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';

let env: RulesTestEnvironment;
const people = Array.from({ length: 14 }, (_, i) => `user${String(i).padStart(2, '0')}`);
const today = '2026-12-06';

before(async () => {
  env = await startEnv('demo-lamplight-flows');
  await env.clearFirestore();
  for (const [i, uid] of people.entries()) await createProfile(dbFor(env, uid), uid, `Person ${i}`, seeded(i + 1));
});

after(async () => {
  await env?.cleanup();
});

function once<T>(subscribe: (cb: (v: T) => void) => () => void): Promise<T> {
  return new Promise((resolve) => {
    const stop = subscribe((v) => {
      stop();
      resolve(v);
    });
  });
}

test('profiles get unique friend codes', async () => {
  const profiles = await getProfiles(dbFor(env, people[0]), people);
  assert.equal(Object.keys(profiles).length, people.length);
  const codes = new Set(Object.values(profiles).map((p) => p.friendCode));
  assert.equal(codes.size, people.length);
});

test('friends can be added by code without sharing a group', async () => {
  const [a, b] = people;
  const bProfile = await getProfile(dbFor(env, b), b);
  assert.equal(await requestFriendByCode(dbFor(env, a), a, bProfile!.friendCode), 'sent');
  assert.equal(await requestFriendByCode(dbFor(env, a), a, bProfile!.friendCode), 'already-sent');
  const bView = await once<Friendship[]>((cb) => watchFriendships(dbFor(env, b), b, cb));
  assert.deepEqual(sortFriendships(bView, b), { friends: [], incoming: [a], outgoing: [] });
  await acceptFriend(dbFor(env, b), b, a);
  assert.ok(await areFriends(dbFor(env, a), a, b));
  assert.equal((await getMyGroups(dbFor(env, a), a)).length, 0, 'no group needed');
  await assert.rejects(requestFriendByCode(dbFor(env, a), a, 'ZZZZZZ'), /No one has that friend code/);
});

test('two people who add each other become friends', async () => {
  const [, , c, d] = people;
  assert.equal(await requestFriend(dbFor(env, c), c, d), 'sent');
  assert.equal(await requestFriend(dbFor(env, d), d, c), 'accepted');
  assert.ok(await areFriends(dbFor(env, c), c, d));
  await removeFriend(dbFor(env, d), d, c);
  assert.ok(!(await areFriends(dbFor(env, c), c, d)));
});

test('a group fills to twelve and refuses a thirteenth', async () => {
  const owner = people[0];
  const group = await createGroup(dbFor(env, owner), owner, 'DG 26-27', seeded(99));
  // Five join with the code, six are added as the owner's friends.
  const joiners = people.slice(1, 6);
  for (const uid of joiners) await joinGroupByCode(dbFor(env, uid), uid, group.inviteCode);
  const friends = people.slice(6, 12);
  for (const uid of friends) {
    await requestFriend(dbFor(env, owner), owner, uid);
    await acceptFriend(dbFor(env, uid), uid, owner);
  }
  const result = await addMembers(dbFor(env, owner), owner, group.id, friends);
  assert.deepEqual(result, { added: friends, full: [], failed: [] });
  const snap = await getDoc(doc(dbFor(env, owner), 'groups', group.id));
  assert.equal(snap.data()!.memberIds.length, MAX_GROUP_SIZE);

  // A thirteenth person can join neither by code nor as a friend.
  const thirteenth = people[12];
  await assert.rejects(joinGroupByCode(dbFor(env, thirteenth), thirteenth, group.inviteCode), /full/);
  await requestFriend(dbFor(env, owner), owner, thirteenth);
  await acceptFriend(dbFor(env, thirteenth), thirteenth, owner);
  assert.deepEqual(await addMembers(dbFor(env, owner), owner, group.id, [thirteenth]), {
    added: [],
    full: [thirteenth],
    failed: [],
  });

  // Twelve people check in; the group streak counts the day only once everyone has.
  const members: string[] = snap.data()!.memberIds;
  for (const [i, uid] of members.entries()) {
    await checkIn(
      dbFor(env, uid),
      uid,
      { day: today, passage: { book: 'Genesis', from: i + 1, to: i + 1 }, note: i === 0 ? 'Day one' : null, photo: null },
      [group.id],
    );
    const g = await getDoc(doc(dbFor(env, uid), 'groups', group.id));
    const expected = i === members.length - 1 ? 1 : 0;
    assert.equal(g.data()!.streak.count, expected, `after ${i + 1} of 12 check-ins`);
  }
  const week = await once<{ uid: string; day: string }[]>((cb) =>
    watchGroupCheckIns(dbFor(env, owner), group.id, weekOf(today)[0], cb),
  );
  assert.equal(week.length, 12);
  const status = dayStatus(members, week, today);
  assert.ok(status.everyone);
  const grid = weekGrid(members, week, weekOf(today));
  assert.ok(grid.every((row) => row.days[weekOf(today).indexOf(today)]));

  // Reactions and comments from members.
  const first = (await recentGroupCheckIns(dbFor(env, members[3]), group.id, 50)).find((c) => c.uid === owner)!;
  await react(dbFor(env, members[3]), members[3], group.id, first.id, '🙏');
  await react(dbFor(env, members[4]), members[4], group.id, first.id, '🔥');
  await react(dbFor(env, members[4]), members[4], group.id, first.id, null);
  await addComment(dbFor(env, members[5]), members[5], group.id, first.id, 'Amen');
  const after = (await recentGroupCheckIns(dbFor(env, owner), group.id, 50)).find((c) => c.uid === owner)!;
  assert.deepEqual(after.reactions, { [members[3]]: '🙏' });
  assert.equal(after.commentCount, 1);

  // The group thread.
  await sendMessage(dbFor(env, members[7]), members[7], group.id, 'Genesis 3 hit hard today');
  const thread = await once<{ text: string }[]>((cb) => watchMessages(dbFor(env, owner), group.id, cb));
  assert.equal(thread.at(-1)!.text, 'Genesis 3 hit hard today');

  // Next day: one person reads, the streak waits; everyone reads, it reaches two.
  const tomorrow = addDays(today, 1);
  for (const uid of members) {
    await checkIn(dbFor(env, uid), uid, { day: tomorrow, passage: null, note: 'read', photo: null }, [group.id]);
  }
  const g2 = await getDoc(doc(dbFor(env, owner), 'groups', group.id));
  assert.deepEqual(g2.data()!.streak, { count: 2, lastDay: tomorrow });
  const me = await getProfile(dbFor(env, owner), owner);
  assert.deepEqual(me!.streak, { count: 2, lastDay: tomorrow });

  // A member leaves, which frees a seat for the thirteenth person.
  await leaveGroup(dbFor(env, members[11]), members[11], group.id);
  assert.deepEqual(await addMembers(dbFor(env, owner), owner, group.id, [thirteenth]), {
    added: [thirteenth],
    full: [],
    failed: [],
  });
  assert.ok(await shareCheckInWithGroup(dbFor(env, thirteenth), thirteenth, today, group.id) === false);
});

test('only friends can be added, and a changed code stops working', async () => {
  const owner = people[13];
  const group = await createGroup(dbFor(env, owner), owner, 'Morning', seeded(7));
  const stranger = people[2];
  assert.deepEqual(await addMembers(dbFor(env, owner), owner, group.id, [stranger]), {
    added: [],
    full: [],
    failed: [stranger],
  });
  const fresh = await newInviteCode(dbFor(env, owner), group, seeded(8));
  assert.notEqual(fresh, group.inviteCode);
  await assert.rejects(joinGroupByCode(dbFor(env, stranger), stranger, group.inviteCode), /No group has that code/);
  await joinGroupByCode(dbFor(env, stranger), stranger, fresh);
  await removeMember(dbFor(env, owner), group.id, stranger);
  const groups = await getMyGroups(dbFor(env, stranger), stranger);
  assert.ok(!groups.some((g) => g.id === group.id));
});

test('friends see each other’s check-ins; undo removes them', async () => {
  const [a, b] = people; // friends from the earlier test
  const day = addDays(today, 5);
  await checkIn(dbFor(env, a), a, { day, passage: { book: 'Psalms', from: 23, to: 23 }, note: null, photo: 'aGVsbG8=' }, []);
  const seen = await recentFriendCheckIns(dbFor(env, b), a, 5);
  assert.equal(seen[0].day, day);
  assert.equal(seen[0].photo, 'aGVsbG8=');
  await undoCheckIn(dbFor(env, a), a, day, []);
  const after = await recentFriendCheckIns(dbFor(env, b), a, 5);
  assert.ok(!after.some((c) => c.day === day));
});

test('an owner who leaves hands the group on; deleting an account clears its data', async () => {
  const [owner, other] = [people[12], people[13]];
  const group = await createGroup(dbFor(env, owner), owner, 'Pair', seeded(21));
  await joinGroupByCode(dbFor(env, other), other, group.inviteCode);
  await leaveGroup(dbFor(env, owner), owner, group.id);
  const snap = await getDoc(doc(dbFor(env, other), 'groups', group.id));
  assert.equal(snap.data()!.ownerId, other);

  await joinGroupByCode(dbFor(env, owner), owner, group.inviteCode);
  await checkIn(dbFor(env, other), other, { day: today, passage: null, note: 'x', photo: null }, [group.id]);
  await checkIn(dbFor(env, owner), owner, { day: today, passage: null, note: 'y', photo: null }, [group.id]);
  await addComment(dbFor(env, other), other, group.id, `${owner}_${today}`, 'Amen');
  await sendMessage(dbFor(env, other), other, group.id, 'See you tomorrow');
  const code = (await getProfile(dbFor(env, other), other))!.friendCode;
  await deleteMyData(dbFor(env, other), other);
  const left = await recentGroupCheckIns(dbFor(env, owner), group.id, 10);
  assert.deepEqual(left.map((c) => c.uid), [owner]);
  assert.equal(left[0].commentCount, 0);
  const messages = await once<{ uid: string }[]>((cb) => watchMessages(dbFor(env, owner), group.id, cb));
  assert.equal(messages.length, 0);
  assert.equal(await getProfile(dbFor(env, owner), other), null);
  assert.equal((await getMyGroups(dbFor(env, other), other)).length, 0);
  const codeDoc = await getDoc(doc(dbFor(env, owner), 'friendCodes', code));
  assert.ok(!codeDoc.exists());
});

test('multi-photo check-ins round-trip through personal, friend, group, history, and legacy reads', async () => {
  const [a, b] = people; // friends from earlier test
  const day = addDays(today, 6);
  const group = await createGroup(dbFor(env, a), a, 'Photos', seeded(31));
  const synthetic = ['cGhvdG8x', 'cGhvdG8y', 'cGhvdG8z'];

  await checkIn(
    dbFor(env, a),
    a,
    { day, passage: { book: 'Psalms', from: 150, to: 150 }, note: 'Praise', photos: synthetic },
    [group.id],
  );

  const mine = await getMyCheckIn(dbFor(env, a), a, day);
  assert.deepEqual(mine?.photos, synthetic);
  assert.equal(mine?.photo, synthetic[0]);

  const friendSeen = await recentFriendCheckIns(dbFor(env, b), a, 5);
  assert.deepEqual(friendSeen[0].photos, synthetic);
  assert.equal(friendSeen[0].photo, synthetic[0]);

  const groupSeen = await recentGroupCheckIns(dbFor(env, a), group.id, 10);
  assert.deepEqual(groupSeen[0].photos, synthetic);

  const watched = await once<{ photos: string[] }[]>((cb) => watchGroupCheckIns(dbFor(env, a), group.id, day, cb));
  assert.deepEqual(watched[0].photos, synthetic);

  const history = await checkInHistory(dbFor(env, a), a, group.id, null);
  assert.deepEqual(history.items[0].photos, synthetic);

  // Update to 4 photos, then down to 1 photo, then to 0 photos.
  const four = ['cDE=', 'cDI=', 'cDM=', 'cDQ='];
  await checkIn(dbFor(env, a), a, { day, passage: null, note: 'Four', photos: four }, [group.id]);
  assert.deepEqual((await getMyCheckIn(dbFor(env, a), a, day))?.photos, four);
  assert.deepEqual((await recentGroupCheckIns(dbFor(env, a), group.id, 10))[0].photos, four);

  // Share into a newly joined group preserves all photos.
  const secondGroup = await createGroup(dbFor(env, b), b, 'Second', seeded(32));
  await joinGroupByCode(dbFor(env, a), a, secondGroup.inviteCode);
  assert.equal(await shareCheckInWithGroup(dbFor(env, a), a, day, secondGroup.id), true);
  assert.deepEqual((await recentGroupCheckIns(dbFor(env, b), secondGroup.id, 10))[0].photos, four);

  await checkIn(dbFor(env, a), a, { day, passage: null, note: 'One', photos: ['b25l'] }, [group.id]);
  assert.deepEqual((await getMyCheckIn(dbFor(env, a), a, day))?.photos, ['b25l']);
  assert.deepEqual((await recentGroupCheckIns(dbFor(env, a), group.id, 10))[0].photos, ['b25l']);

  await checkIn(dbFor(env, a), a, { day, passage: null, note: 'None', photos: [] }, [group.id]);
  assert.deepEqual((await getMyCheckIn(dbFor(env, a), a, day))?.photos, []);
  assert.equal((await getMyCheckIn(dbFor(env, a), a, day))?.photo, null);
  assert.deepEqual((await recentGroupCheckIns(dbFor(env, a), group.id, 10))[0].photos, []);

  // Legacy single-photo document without extraPhotos normalizes cleanly.
  const legacy = toCheckIn('legacy', { uid: a, day, passage: null, note: null, photo: 'aGVsbG8=' });
  assert.equal(legacy.photo, 'aGVsbG8=');
  assert.deepEqual(legacy.photos, ['aGVsbG8=']);
});
