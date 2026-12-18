// End-to-end flows through the app's own data layer, against the Firestore emulator and the
// real security rules. Run with `npm run test:emulator`.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { collection, collectionGroup, deleteDoc, deleteField, disableNetwork, doc, enableNetwork, getDoc, getDocs, query, serverTimestamp, setDoc, Timestamp, updateDoc, where } from 'firebase/firestore';
import { addDays, dayKey } from '../../src/domain/dates.ts';
import { groupStreak, groupTotals, type MembershipPeriod } from '../../src/domain/completion.ts';
import { weekInsights } from '../../src/domain/groups.ts';
import { PLAN_PRESETS, planFromPreset } from '../../src/domain/plans.ts';
import { decodeChapters, readingTotals } from '../../src/domain/reading.ts';
import { createProfile, getProfile, getProfiles, lookupUsername, renameProfile, setProfilePhoto, setUsername } from '../../src/backend/profiles.ts';
import {
  acceptFriend,
  areFriends,
  removeFriend,
  requestFriend,
  requestFriendByCodeOrUsername,
  sortFriendships,
  watchFriendships,
} from '../../src/backend/friends.ts';
import {
  addMembers,
  approveRequest,
  createGroup,
  deleteGroup,
  getMember,
  getMyGroups,
  hasPendingRequest,
  joinGroupByCode,
  leaveGroup,
  lookupGroupCode,
  memberCount,
  membersPage,
  newInviteCode,
  removeMember,
  saveReadingGoal,
  setRole,
  transferOwnership,
  updateGroup,
  watchMyGroups,
  watchRequests,
  type MyGroup,
} from '../../src/backend/groups.ts';
import {
  addComment,
  checkIn,
  checkInsBetween,
  clearExpiredPhotos,
  countCommentsBy,
  friendsCheckInsOn,
  getCheckInPhotos,
  getGroupCheckIn,
  getMyCheckIn,
  groupCheckInsPage,
  groupsWithCheckIn,
  photosShared,
  react,
  recentFriendCheckIns,
  shareCheckInWithGroup,
  undoCheckIn,
  watchGroupFeed,
} from '../../src/backend/checkins.ts';
import { countsByDay, daysBefore, watchDays, type ReadersByDay } from '../../src/backend/days.ts';
import { watchMembershipPeriods } from '../../src/backend/membership.ts';
import { reactToMessage, sendMessage, watchMessages } from '../../src/backend/messages.ts';
import { addPrayer, setPrayerStatus, setPraying, watchPrayers } from '../../src/backend/prayers.ts';
import { sendNudge, watchMyNudges } from '../../src/backend/nudges.ts';
import { deleteMyData } from '../../src/backend/account.ts';
import { recordBlock, sendReport } from '../../src/backend/reports.ts';
import { blockPerson, unblockPerson, watchBlocked } from '../../src/backend/settings.ts';
import type { CheckIn, Friendship, JoinRequest, Message, Nudge, Prayer } from '../../src/backend/types.ts';
import { dbFor, seeded, startEnv } from './env.ts';
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';

let env: RulesTestEnvironment;
// More people than the first build's twelve-person cap, to show groups have no size limit.
const people = Array.from({ length: 45 }, (_, i) => `user${String(i).padStart(2, '0')}`);
const names: Record<string, string> = Object.fromEntries(people.map((uid, i) => [uid, `Person ${i}`]));
const me = (uid: string) => ({ uid, name: names[uid] });
const today = '2026-12-07';

before(async () => {
  env = await startEnv('demo-wellspring-flows');
  await env.clearFirestore();
  for (const [i, uid] of people.entries()) await createProfile(dbFor(env, uid), uid, names[uid], seeded(i + 1));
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

/** Waits for a listener to report a value that passes `ok`. */
function until<T>(subscribe: (cb: (v: T) => void) => () => void, ok: (v: T) => boolean): Promise<T> {
  return new Promise((resolve) => {
    const stop = subscribe((v) => {
      if (!ok(v)) return;
      stop();
      resolve(v);
    });
  });
}

async function befriend(a: string, b: string) {
  await requestFriend(dbFor(env, a), a, b);
  await acceptFriend(dbFor(env, b), b, a);
}

/** Someone's photo documents anywhere, read past the rules: path, posting time and data. */
async function storedPhotos(uid: string): Promise<{ path: string; postedAt: number; data: string }[]> {
  let found: { path: string; postedAt: number; data: string }[] = [];
  await env.withSecurityRulesDisabled(async (context) => {
    const snap = await getDocs(query(collectionGroup(context.firestore(), 'photos'), where('uid', '==', uid)));
    found = snap.docs.map((d) => ({ path: d.ref.path, postedAt: (d.data().postedAt as Timestamp).toMillis(), data: String(d.data().data) }));
  });
  return found.sort((a, b) => a.path.localeCompare(b.path));
}

/** Moves the posting time of all of someone's photos, and their check-ins' photo records, to `at`. */
async function postPhotosAt(uid: string, at: Timestamp) {
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const checkIns = await getDocs(query(collectionGroup(db, 'checkins'), where('uid', '==', uid)));
    for (const c of checkIns.docs) if (c.data().photosPostedAt) await updateDoc(c.ref, { photosPostedAt: at });
    const photos = await getDocs(query(collectionGroup(db, 'photos'), where('uid', '==', uid)));
    for (const p of photos.docs) await updateDoc(p.ref, { postedAt: at });
  });
}

/**
 * Everything of someone's still stored anywhere, read past the rules: their profile, settings and
 * nudges, and every document carrying their uid, or their mark on a group's day. Paths, sorted.
 */
async function leftovers(uid: string): Promise<string[]> {
  const found: string[] = [];
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const queries = [
      ...['checkins', 'photos', 'comments', 'messages', 'prayers', 'requests', 'members'].map((group) =>
        query(collectionGroup(db, group), where('uid', '==', uid)),
      ),
      query(collectionGroup(db, 'nudges'), where('from', '==', uid)),
      query(collectionGroup(db, 'days'), where(`readers.${uid}`, '==', true)),
      collection(db, 'users', uid, 'nudges'),
      collection(db, 'users', uid, 'settings'),
    ];
    for (const q of queries) found.push(...(await getDocs(q)).docs.map((d) => d.ref.path));
    if ((await getDoc(doc(db, 'users', uid))).exists()) found.push(`users/${uid}`);
  });
  return [...new Set(found)].sort();
}

const DAY_MS = 86_400_000;
/** A posting time whose 7 days are over. */
const longAgo = () => Timestamp.fromMillis(Date.now() - 7 * DAY_MS - 60_000);

test('profiles get unique friend codes and can carry a picture', async () => {
  const profiles = await getProfiles(dbFor(env, people[0]), people);
  assert.equal(Object.keys(profiles).length, people.length);
  assert.equal(new Set(Object.values(profiles).map((p) => p.friendCode)).size, people.length);
  await setProfilePhoto(dbFor(env, people[0]), people[0], 'aGVsbG8=');
  assert.equal((await getProfile(dbFor(env, people[1]), people[0]))!.photo, 'aGVsbG8=');
  await setProfilePhoto(dbFor(env, people[0]), people[0], null);
});

test('friends can be added by code without sharing a group', async () => {
  const [a, b] = people;
  const bProfile = await getProfile(dbFor(env, b), b);
  assert.equal(await requestFriendByCodeOrUsername(dbFor(env, a), a, bProfile!.friendCode), 'sent');
  assert.equal(await requestFriendByCodeOrUsername(dbFor(env, a), a, bProfile!.friendCode), 'already-sent');
  const bView = await once<Friendship[]>((cb) => watchFriendships(dbFor(env, b), b, cb));
  assert.deepEqual(sortFriendships(bView, b), { friends: [], incoming: [a], outgoing: [] });
  await acceptFriend(dbFor(env, b), b, a);
  assert.ok(await areFriends(dbFor(env, a), a, b));
  assert.equal((await getMyGroups(dbFor(env, a), a)).length, 0, 'no group needed');
  await assert.rejects(requestFriendByCodeOrUsername(dbFor(env, a), a, 'ZZZZZZ'), /No one has that username or friend code/);
});

test('a username is taken once, finds you for a friend request and is freed when changed', async () => {
  const [a, b] = ['handleA', 'handleB'];
  await createProfile(dbFor(env, a), a, 'Ada', seeded(90));
  await createProfile(dbFor(env, b), b, 'Bea', seeded(91));
  assert.equal(await setUsername(dbFor(env, a), a, ' @Ada.Reads '), 'ada.reads');
  assert.equal((await getProfile(dbFor(env, b), a))!.username, 'ada.reads');
  await assert.rejects(setUsername(dbFor(env, b), b, 'ADA.READS'), /taken/);
  await assert.rejects(setUsername(dbFor(env, b), b, 'no'), /at least 3/);
  assert.equal(await requestFriendByCodeOrUsername(dbFor(env, b), b, '@ada.reads'), 'sent');
  assert.equal(await requestFriendByCodeOrUsername(dbFor(env, b), b, 'ada.reads'), 'already-sent');
  await removeFriend(dbFor(env, b), b, a);
  // Changing it frees the old one for someone else.
  await setUsername(dbFor(env, a), a, 'ada');
  assert.equal(await lookupUsername(dbFor(env, b), 'ada.reads'), null);
  assert.equal(await lookupUsername(dbFor(env, b), '@ada'), a);
  assert.equal(await setUsername(dbFor(env, b), b, 'ada.reads'), 'ada.reads');
  // So does deleting your account.
  await deleteMyData(dbFor(env, a), a);
  assert.equal(await lookupUsername(dbFor(env, b), 'ada'), null);
});

test('a username can be chosen with a new profile, if no one has it', async () => {
  const made = await createProfile(dbFor(env, 'signupA'), 'signupA', 'Sam', seeded(92), '@Sam.Reads');
  assert.equal(made.username, 'sam.reads');
  assert.equal((await getProfile(dbFor(env, 'signupB'), 'signupA'))!.username, 'sam.reads');
  assert.equal(await lookupUsername(dbFor(env, 'signupB'), 'sam.reads'), 'signupA');
  await assert.rejects(createProfile(dbFor(env, 'signupB'), 'signupB', 'Sam', seeded(93), 'sam.reads'), /taken/);
  assert.equal(await getProfile(dbFor(env, 'signupB'), 'signupB'), null, 'nothing made when the username is taken');
});

test('two people who add each other become friends', async () => {
  const [, , c, d] = people;
  assert.equal(await requestFriend(dbFor(env, c), c, d), 'sent');
  assert.equal(await requestFriend(dbFor(env, d), d, c), 'accepted');
  assert.ok(await areFriends(dbFor(env, c), c, d));
  await removeFriend(dbFor(env, d), d, c);
  assert.ok(!(await areFriends(dbFor(env, c), c, d)));
});

test('a challenge group grows past forty people, reads together and keeps a group streak', async () => {
  const owner = people[0];
  const group = await createGroup(dbFor(env, owner), me(owner), { name: 'Advent challenge', description: 'Luke in December' }, seeded(99));
  const preview = await lookupGroupCode(dbFor(env, people[30]), group.inviteCode);
  assert.deepEqual(preview, { groupId: group.id, name: 'Advent challenge', joinMode: 'open' });

  // Thirty-four join with the code, five are added as the owner's friends.
  const joiners = people.slice(1, 35);
  for (const uid of joiners) {
    const r = await joinGroupByCode(dbFor(env, uid), me(uid), group.inviteCode);
    assert.equal(r.outcome, 'joined');
  }
  assert.equal((await joinGroupByCode(dbFor(env, people[1]), me(people[1]), group.inviteCode)).outcome, 'already');
  const friends = people.slice(35, 40);
  for (const uid of friends) await befriend(owner, uid);
  const result = await addMembers(dbFor(env, owner), group.id, friends.map(me));
  assert.deepEqual(result, { added: friends, failed: [] });
  assert.equal(await memberCount(dbFor(env, owner), group.id), 40);

  // Member lists page through by name, and search finds by the start of a name.
  const first = await membersPage(dbFor(env, people[5]), group.id, { size: 25 });
  assert.equal(first.members.length, 25);
  assert.ok(first.cursor);
  const second = await membersPage(dbFor(env, people[5]), group.id, { size: 25, after: first.cursor });
  assert.equal(second.members.length, 15);
  assert.equal(second.cursor, null);
  const found = await membersPage(dbFor(env, people[5]), group.id, { search: 'person 3' });
  assert.equal(found.members.length, 11, 'Person 3 and Person 30 to 39');

  // Everyone's own list of groups finds the group through their membership.
  const theirs = await once<MyGroup[]>((cb) => watchMyGroups(dbFor(env, people[20]), people[20], cb));
  assert.deepEqual(theirs.map((g) => [g.name, g.myRole]), [['Advent challenge', 'member']]);

  // Twenty-five of forty read yesterday, all forty today.
  const yesterday = addDays(today, -1);
  const members = people.slice(0, 40);
  for (const [i, uid] of members.slice(0, 25).entries()) {
    await checkIn(dbFor(env, uid), uid, { day: yesterday, passages: [{ book: 'Luke', from: 1, to: 1 }], note: null, photos: [] }, [group.id]);
    if (i === 0) await checkIn(dbFor(env, uid), uid, { day: yesterday, passages: [{ book: 'Luke', from: 1, to: 2 }], note: 'edited', photos: [] }, [group.id]);
  }
  for (const uid of members) {
    await checkIn(
      dbFor(env, uid),
      uid,
      { day: today, passages: [{ book: 'Luke', from: 2, to: 2 }, { book: 'Psalms', from: 23, to: 23 }], note: null, photos: [] },
      [group.id],
    );
  }
  const days = await until<ReadersByDay>(
    (cb) => watchDays(dbFor(env, people[7]), group.id, addDays(today, -6), cb),
    (d) => (d[today]?.length ?? 0) === 40,
  );
  assert.equal(days[yesterday].length, 25);
  const counts = countsByDay(days);
  // All forty read today, but only 25 did yesterday.
  assert.equal(groupStreak(days, null, 40, today), 1);
  assert.equal(weekInsights(counts, 40, [yesterday, today], today).best, 40);
  assert.deepEqual((await getProfile(dbFor(env, owner), owner))!.streak, { count: 2, lastDay: today });

  // The feed pages through check-ins newest first.
  const feed = await once<CheckIn[]>((cb) => watchGroupFeed(dbFor(env, owner), group.id, (items) => cb(items), undefined, 30));
  assert.equal(feed.length, 30);
  assert.equal(feed[0].passages.length, 2);

  // Undo takes the reader mark back with the check-in.
  await undoCheckIn(dbFor(env, people[39]), people[39], today, [group.id]);
  const afterUndo = await until<ReadersByDay>(
    (cb) => watchDays(dbFor(env, owner), group.id, today, cb),
    (d) => (d[today]?.length ?? 0) === 39,
  );
  assert.ok(!afterUndo[today].includes(people[39]));
  await checkIn(dbFor(env, people[39]), people[39], { day: today, passages: [], note: 'read on the bus', photos: [] }, [group.id]);

  // Reactions and comments from members.
  const ownerToday = (await getGroupCheckIn(dbFor(env, people[3]), group.id, `${owner}_${today}`))!;
  await react(dbFor(env, people[3]), people[3], group.id, ownerToday.id, '🙏');
  await react(dbFor(env, people[4]), people[4], group.id, ownerToday.id, '🔥');
  await react(dbFor(env, people[4]), people[4], group.id, ownerToday.id, null);
  await addComment(dbFor(env, people[5]), people[5], group.id, ownerToday.id, 'Amen');
  const reacted = (await getGroupCheckIn(dbFor(env, owner), group.id, ownerToday.id))!;
  assert.deepEqual(reacted.reactions, { [people[3]]: '🙏' });
  assert.equal(reacted.commentCount, 1);
  // Comments by blocked people come off the count, counted in groups of 30.
  const ownerDb = dbFor(env, owner);
  assert.equal(await countCommentsBy(ownerDb, group.id, ownerToday.id, [people[5]]), 1);
  assert.equal(await countCommentsBy(ownerDb, group.id, ownerToday.id, [people[6]]), 0);
  assert.equal(await countCommentsBy(ownerDb, group.id, ownerToday.id, people.slice(6, 40).concat(people[5])), 1);

  // The chat takes text, photos and reactions.
  await sendMessage(dbFor(env, people[7]), people[7], group.id, 'Luke 2 hit hard today');
  await sendMessage(dbFor(env, people[8]), people[8], group.id, '', 'aGVsbG8=');
  const thread = await until<Message[]>((cb) => watchMessages(dbFor(env, owner), group.id, cb), (m) => m.length === 2);
  await reactToMessage(dbFor(env, owner), owner, group.id, thread[0].id, '❤️');
  const reactedThread = await until<Message[]>(
    (cb) => watchMessages(dbFor(env, owner), group.id, cb),
    (m) => Object.keys(m[0]?.reactions ?? {}).length === 1,
  );
  assert.equal(reactedThread[1].photo, 'aGVsbG8=');

  // Prayer requests.
  await addPrayer(dbFor(env, people[9]), people[9], group.id, 'My mom’s surgery on Friday');
  const prayers = await until<Prayer[]>((cb) => watchPrayers(dbFor(env, owner), group.id, cb), (p) => p.length === 1);
  await setPraying(dbFor(env, owner), owner, group.id, prayers[0].id, true);
  await setPraying(dbFor(env, people[10]), people[10], group.id, prayers[0].id, true);
  await setPrayerStatus(dbFor(env, people[9]), group.id, prayers[0].id, 'answered');
  await assert.rejects(setPrayerStatus(dbFor(env, people[10]), group.id, prayers[0].id, 'archived'));
  const answered = await until<Prayer[]>((cb) => watchPrayers(dbFor(env, owner), group.id, cb), (p) => p[0]?.status === 'answered');
  assert.equal(Object.keys(answered[0].praying).length, 2);

  // Nudges: one per sender per day, only between members.
  assert.equal(await sendNudge(dbFor(env, people[2]), people[2], people[40], group.id, today), false, 'not a member yet');
  await joinGroupByCode(dbFor(env, people[40]), me(people[40]), group.inviteCode);
  assert.equal(await sendNudge(dbFor(env, people[2]), people[2], people[40], group.id, today), true);
  assert.equal(await sendNudge(dbFor(env, people[2]), people[2], people[40], group.id, today), false);
  const nudges = await once<Nudge[]>((cb) => watchMyNudges(dbFor(env, people[40]), people[40], today, cb));
  assert.deepEqual(nudges.map((n) => n.from), [people[2]]);

  // A newcomer can share today's check-in with the group after joining.
  await checkIn(dbFor(env, people[41]), people[41], { day: today, passages: [], note: 'first day', photos: [] }, []);
  await joinGroupByCode(dbFor(env, people[41]), me(people[41]), group.inviteCode);
  assert.equal(await shareCheckInWithGroup(dbFor(env, people[41]), people[41], today, group.id), true);
  assert.equal(await shareCheckInWithGroup(dbFor(env, people[41]), people[41], today, group.id), false);

  // Renaming follows into the member list.
  await renameProfile(dbFor(env, people[6]), people[6], 'Sam', [group.id]);
  assert.equal((await getMember(dbFor(env, owner), group.id, people[6]))!.name, 'Sam');
  await renameProfile(dbFor(env, people[6]), people[6], names[people[6]], [group.id]);

  // A reading plan for the group.
  const plan = planFromPreset(PLAN_PRESETS.find((p) => p.key === 'gospels-30')!, today);
  await updateGroup(dbFor(env, owner), group, { plan, description: 'Gospels together' });
  const g = await getDoc(doc(dbFor(env, people[11]), 'groups', group.id));
  assert.equal(g.data()!.plan.days, 30);
});

test('a group that approves new members: requests, admins and removal', async () => {
  const owner = people[42];
  const group = await createGroup(dbFor(env, owner), me(owner), { name: 'Leaders', joinMode: 'approval' }, seeded(7));
  const asker = people[43];
  const r = await joinGroupByCode(dbFor(env, asker), me(asker), group.inviteCode);
  assert.equal(r.outcome, 'requested');
  assert.ok(await hasPendingRequest(dbFor(env, asker), asker, group.id));
  const requests = await once<JoinRequest[]>((cb) => watchRequests(dbFor(env, owner), group.id, cb));
  assert.deepEqual(requests.map((q) => q.uid), [asker]);
  await approveRequest(dbFor(env, owner), group.id, requests[0]);
  assert.equal((await getMember(dbFor(env, owner), group.id, asker))!.via, 'request');

  // A member can't add friends to an approval group; an admin can.
  const friend = people[44];
  await befriend(asker, friend);
  assert.deepEqual(await addMembers(dbFor(env, asker), group.id, [me(friend)]), { added: [], failed: [friend] });
  await setRole(dbFor(env, owner), group.id, asker, 'admin');
  assert.deepEqual(await addMembers(dbFor(env, asker), group.id, [me(friend)]), { added: [friend], failed: [] });

  // An admin removes a member; a changed code stops working.
  await removeMember(dbFor(env, asker), group.id, friend);
  assert.ok(!(await getMyGroups(dbFor(env, friend), friend)).some((x) => x.id === group.id));
  const fresh = await newInviteCode(dbFor(env, asker), group, seeded(8));
  assert.notEqual(fresh, group.inviteCode);
  await assert.rejects(joinGroupByCode(dbFor(env, friend), me(friend), group.inviteCode), /No group has that code/);

  // Ownership moves to another member.
  await transferOwnership(dbFor(env, owner), group, asker);
  const g = await getDoc(doc(dbFor(env, asker), 'groups', group.id));
  assert.equal(g.data()!.ownerId, asker);
});

test('friends see each other’s check-ins; undo removes them', async () => {
  const [a, b] = people; // friends from the earlier test
  const day = addDays(today, 5);
  const passages = [{ book: 'Psalms', from: 23, to: 23 }, { book: 'John', from: 3, to: 3, verses: { from: 16, to: 21 } }];
  await checkIn(dbFor(env, a), a, { day, passages, note: null, photos: [{ base64: 'aGVsbG8=' }, { base64: 'd29ybGQ=' }] }, []);
  const seen = await recentFriendCheckIns(dbFor(env, b), a, 5);
  assert.equal(seen[0].day, day);
  assert.deepEqual(seen[0].passages, passages);
  // The check-in carries only its photo record; each photo is read on its own.
  assert.equal(seen[0].photoCount, 2);
  assert.deepEqual(seen[0].inlinePhotos, []);
  assert.ok(photosShared(seen[0]));
  assert.deepEqual(await getCheckInPhotos(dbFor(env, b), seen[0]), ['aGVsbG8=', 'd29ybGQ=']);
  // The Today screen's friends list reads each friend's check-in for the day.
  const onDay = await friendsCheckInsOn(dbFor(env, b), [a], day);
  assert.equal(onDay[a]?.day, day);
  // The profile calendar loads a month at a time.
  assert.deepEqual((await checkInsBetween(dbFor(env, a), a, addDays(day, -3), day)).map((c) => c.day), [day]);
  assert.deepEqual(await checkInsBetween(dbFor(env, a), a, addDays(day, 1), addDays(day, 30)), []);
  await undoCheckIn(dbFor(env, a), a, day, []);
  const after = await recentFriendCheckIns(dbFor(env, b), a, 5);
  assert.ok(!after.some((c) => c.day === day));
  assert.equal((await friendsCheckInsOn(dbFor(env, b), [a], day))[a], null);
  assert.ok(!(await storedPhotos(a)).some((p) => p.path.includes(day)), 'undo deletes the photos');
});

test('logging a quiet time adds photos to a day, up to three, and the group copy follows', async () => {
  const owner = people[12];
  const db = dbFor(env, owner);
  const group = await createGroup(db, me(owner), { name: 'Photo days', description: '' }, seeded(57));
  const day = addDays(today, 9);
  await checkIn(db, owner, { day, passages: [], note: null, photos: [{ base64: 'YQ==' }] }, [group.id]);
  const shared = await groupsWithCheckIn(db, owner, day, [group.id]);
  assert.deepEqual(shared, [group.id]);
  const first = await storedPhotos(owner);
  assert.equal(first.length, 2, 'one photo, on your check-in and the group copy');

  // Adding a photo keeps the one in slot 0 as it was; the new one starts its 7 days now.
  await checkIn(db, owner, { day, passages: [], note: null, photos: [{ base64: 'YQ==', slot: 0 }, { base64: 'Yg==' }] }, shared);
  const mine = (await getMyCheckIn(db, owner, day))!;
  const copy = (await getGroupCheckIn(db, group.id, `${owner}_${day}`))!;
  assert.equal(mine.photoCount, 2);
  assert.deepEqual(await getCheckInPhotos(db, mine), ['YQ==', 'Yg==']);
  assert.deepEqual(await getCheckInPhotos(db, copy), ['YQ==', 'Yg==']);
  const second = await storedPhotos(owner);
  assert.equal(second.length, 4);
  for (const kept of first) assert.equal(second.find((p) => p.path === kept.path)?.postedAt, kept.postedAt);
  assert.ok(second.filter((p) => p.path.endsWith('/1')).every((p) => p.postedAt > first[0].postedAt));
  assert.equal(mine.photosPostedAt?.toMillis(), second.find((p) => p.path.startsWith('users/') && p.path.endsWith('/1'))?.postedAt);

  // Replacing them leaves one photo; the second slot is deleted everywhere.
  await checkIn(db, owner, { day, passages: [], note: 'new photo', photos: [{ base64: 'Yw==' }] }, shared);
  assert.deepEqual(await getCheckInPhotos(db, (await getGroupCheckIn(db, group.id, `${owner}_${day}`))!), ['Yw==']);
  assert.deepEqual((await storedPhotos(owner)).map((p) => p.data), ['Yw==', 'Yw==']);

  // Fill every slot, then confirm a rejected fourth photo leaves both copies intact.
  const full = ['Yw==', 'YQ==', 'Yg=='];
  await checkIn(db, owner, { day, passages: [], note: null, photos: full.map((base64) => ({ base64 })) }, shared);
  const checkBothCopies = async () => {
    const personal = (await getMyCheckIn(db, owner, day))!;
    const sharedCopy = (await getGroupCheckIn(db, group.id, `${owner}_${day}`))!;
    for (const entry of [personal, sharedCopy]) {
      assert.deepEqual(entry.inlinePhotos, []);
      assert.deepEqual(await getCheckInPhotos(db, entry), full);
    }
  };
  await checkBothCopies();
  await assert.rejects(
    checkIn(db, owner, { day, passages: [], note: null, photos: [...full, 'ZA=='].map((base64) => ({ base64 })) }, shared),
    /up to 3 photos/,
  );
  await checkBothCopies();
  await undoCheckIn(db, owner, day, [group.id]);
  assert.deepEqual(await groupsWithCheckIn(db, owner, day, [group.id]), []);
  assert.deepEqual(await storedPhotos(owner), [], 'undo deletes them everywhere');

  // Check-ins from builds before photo documents kept photos inside; they read as they were.
  const old = addDays(today, 10);
  await env.withSecurityRulesDisabled(async (context) => {
    const raw = context.firestore();
    await setDoc(doc(raw, 'users', owner, 'checkins', old), { uid: owner, day: old, passages: [], note: null, photo: 'Yw==', createdAt: serverTimestamp() });
    await setDoc(doc(raw, 'users', owner, 'checkins', addDays(old, 1)), { uid: owner, day: addDays(old, 1), passages: [], note: null, photos: ['YQ==', 'Yg=='], createdAt: serverTimestamp() });
  });
  assert.deepEqual((await getMyCheckIn(db, owner, old))?.inlinePhotos, ['Yw==']);
  assert.deepEqual((await getMyCheckIn(db, owner, addDays(old, 1)))?.inlinePhotos, ['YQ==', 'Yg==']);
  // Editing one moves its photos into photo documents.
  await checkIn(db, owner, { day: old, passages: [], note: 'edited', photos: [{ base64: 'Yw==' }] }, []);
  const edited = (await getMyCheckIn(db, owner, old))!;
  assert.deepEqual([edited.inlinePhotos, edited.photoCount], [[], 1]);
  await checkIn(db, owner, { day: old, passages: [], note: 'cleared', photos: [] }, []);
  const cleared = (await getMyCheckIn(db, owner, old))!;
  assert.deepEqual([cleared.inlinePhotos, cleared.photoCount], [[], 0]);
  assert.deepEqual(await storedPhotos(owner), []);
});

test('after 7 days photos are hidden from friends and groups, then the poster’s app deletes them', async () => {
  const [poster, friend, member] = ['expiry-poster', 'expiry-friend', 'expiry-member'];
  for (const [i, uid] of [poster, friend, member].entries()) await createProfile(dbFor(env, uid), uid, uid, seeded(i + 100));
  await befriend(poster, friend);
  const group = await createGroup(dbFor(env, poster), { uid: poster, name: poster }, { name: 'Stays' }, seeded(103));
  const left = await createGroup(dbFor(env, member), { uid: member, name: member }, { name: 'Left' }, seeded(104));
  await joinGroupByCode(dbFor(env, member), { uid: member, name: member }, group.inviteCode);
  await joinGroupByCode(dbFor(env, poster), { uid: poster, name: poster }, left.inviteCode);
  const day = addDays(today, 20);
  await checkIn(dbFor(env, poster), poster, { day, passages: [], note: 'Morning', photos: [{ base64: 'YQ==' }] }, [group.id, left.id]);
  await leaveGroup(dbFor(env, poster), poster, left);

  const friendView = (await friendsCheckInsOn(dbFor(env, friend), [poster], day))[poster]!;
  const memberView = (await getGroupCheckIn(dbFor(env, member), group.id, `${poster}_${day}`))!;
  assert.deepEqual(await getCheckInPhotos(dbFor(env, friend), friendView), ['YQ==']);
  assert.deepEqual(await getCheckInPhotos(dbFor(env, member), memberView), ['YQ==']);
  assert.equal(await clearExpiredPhotos(dbFor(env, poster), poster), 0, 'nothing past its days yet');

  await postPhotosAt(poster, longAgo());
  assert.deepEqual(await getCheckInPhotos(dbFor(env, friend), friendView), [null]);
  assert.deepEqual(await getCheckInPhotos(dbFor(env, member), memberView), [null]);
  assert.ok(!photosShared((await friendsCheckInsOn(dbFor(env, friend), [poster], day))[poster]!));

  // The poster's app deletes them: on their check-in, in the group, and in the group they left.
  assert.equal(await clearExpiredPhotos(dbFor(env, poster), poster), 3);
  assert.deepEqual(await storedPhotos(poster), []);
  const mine = (await getMyCheckIn(dbFor(env, poster), poster, day))!;
  assert.deepEqual([mine.note, mine.photoCount, mine.photosPostedAt], ['Morning', 1, null]);
  assert.equal(await clearExpiredPhotos(dbFor(env, poster), poster), 0);
  // Their streak still counts the day.
  assert.equal((await getProfile(dbFor(env, poster), poster))!.streak.lastDay, day);
});

test('a quiet time shared with a group joined later takes its photos while they last, with their posting time', async () => {
  const [poster, member] = ['share-poster', 'share-member'];
  for (const [i, uid] of [poster, member].entries()) await createProfile(dbFor(env, uid), uid, uid, seeded(i + 110));
  const group = await createGroup(dbFor(env, member), { uid: member, name: member }, { name: 'Later' }, seeded(112));
  const day = addDays(today, 30);
  const older = addDays(today, 29);
  const photos = [{ base64: 'YQ==' }, { base64: 'Yg==' }];
  await checkIn(dbFor(env, poster), poster, { day: older, passages: [], note: 'older', photos }, []);
  await postPhotosAt(poster, longAgo());
  await checkIn(dbFor(env, poster), poster, { day, passages: [], note: 'new', photos }, []);
  await joinGroupByCode(dbFor(env, poster), { uid: poster, name: poster }, group.inviteCode);

  assert.equal(await shareCheckInWithGroup(dbFor(env, poster), poster, day, group.id), true);
  const copy = (await getGroupCheckIn(dbFor(env, member), group.id, `${poster}_${day}`))!;
  assert.deepEqual(await getCheckInPhotos(dbFor(env, member), copy), ['YQ==', 'Yg==']);
  const posted = (await getMyCheckIn(dbFor(env, poster), poster, day))!.photosPostedAt!.toMillis();
  assert.equal(copy.photosPostedAt?.toMillis(), posted, 'they leave the group when they leave everywhere');
  assert.ok((await storedPhotos(poster)).filter((p) => p.path.startsWith('groups/')).every((p) => p.postedAt === posted));

  // A day whose photos are past their 7 days is shared without them.
  assert.equal(await shareCheckInWithGroup(dbFor(env, poster), poster, older, group.id), true);
  const olderCopy = (await getGroupCheckIn(dbFor(env, member), group.id, `${poster}_${older}`))!;
  assert.deepEqual([olderCopy.note, olderCopy.photosPostedAt], ['older', null]);
  assert.ok(!(await storedPhotos(poster)).some((p) => p.path.includes(older) && p.path.startsWith('groups/')));
});

test('blocking ends a friendship and stays private; unblocking clears it; reports and blocks are sent as you', async () => {
  // People of their own, so no other test's friendships count.
  const [blocker, other] = ['blocker', 'blocked-person'];
  await createProfile(dbFor(env, blocker), blocker, 'Bea', seeded(71));
  await createProfile(dbFor(env, other), other, 'Otto', seeded(72));
  await befriend(blocker, other);
  const db = dbFor(env, blocker);
  const blockedNow = () => once<string[]>((cb) => watchBlocked(db, blocker, cb));

  await blockPerson(db, blocker, other, { blockedCount: 0, friendship: true });
  assert.ok(!(await areFriends(db, blocker, other)));
  assert.deepEqual(await blockedNow(), [other]);
  await assert.rejects(blockPerson(db, blocker, blocker, { blockedCount: 1, friendship: false }), /yourself/);
  await assert.rejects(blockPerson(db, blocker, 'someone', { blockedCount: 500, friendship: false }), /Unblock someone first/);

  await unblockPerson(db, blocker, other);
  assert.deepEqual(await blockedNow(), []);

  await sendReport(db, blocker, { kind: 'profile', about: other, path: `users/${other}`, text: 'Otto' }, 'spam');
  await recordBlock(db, blocker, other);
  let sent: Record<string, unknown>[] = [];
  await env.withSecurityRulesDisabled(async (context) => {
    const snap = await getDocs(query(collection(context.firestore(), 'reports'), where('reporter', '==', blocker)));
    sent = snap.docs.map((d) => d.data());
  });
  assert.equal(sent.length, 2);
  assert.ok(sent.every((r) => r.about === other && r.kind === 'profile'));
  assert.deepEqual(sent.map((r) => r.reason).sort(), ['blocked', 'spam']);
});

test('logging counts toward lifetime reading and the longest streak, and keeps both', async () => {
  // Someone new, so no earlier test's reading counts.
  const reader = 'lifetime-reader';
  await createProfile(dbFor(env, reader), reader, 'Lee', seeded(70));
  const stats = async () => {
    const data = (await getDoc(doc(dbFor(env, reader), 'users', reader, 'settings', 'stats'))).data()!;
    return { ...readingTotals(decodeChapters(String(data.chapters))), longest: Number(data.longestStreak) };
  };
  const start = addDays(today, -20);
  for (let i = 0; i < 3; i += 1) {
    await checkIn(dbFor(env, reader), reader, { day: addDays(start, i), passages: [{ book: 'Jude', from: 1, to: 1 }, { book: 'John', from: i + 1, to: i + 1 }], note: null, photos: [] }, []);
  }
  assert.deepEqual(await stats(), { chapters: 4, books: 1, share: 4 / 1189, longest: 3 });
  // A gap breaks the current streak; the longest stays, and earlier chapters stay read.
  await checkIn(dbFor(env, reader), reader, { day: today, passages: [{ book: 'John', from: 21, to: 21 }], note: null, photos: [] }, []);
  assert.equal((await getProfile(dbFor(env, reader), reader))!.streak.count, 1);
  assert.deepEqual(await stats(), { chapters: 5, books: 1, share: 5 / 1189, longest: 3 });
  await undoCheckIn(dbFor(env, reader), reader, addDays(start, 2), []);
  assert.equal((await stats()).chapters, 5, 'undoing a day keeps what was already counted');
});

test('an owner who leaves hands the group on; deleting an account clears its data', async () => {
  const [owner, other] = [people[43], people[44]];
  const group = await createGroup(dbFor(env, owner), me(owner), { name: 'Pair' }, seeded(21));
  await joinGroupByCode(dbFor(env, other), me(other), group.inviteCode);
  await leaveGroup(dbFor(env, owner), owner, group);
  const snap = await getDoc(doc(dbFor(env, other), 'groups', group.id));
  assert.equal(snap.data()!.ownerId, other);
  const handed = { ...group, ownerId: other };

  await joinGroupByCode(dbFor(env, owner), me(owner), group.inviteCode);
  await checkIn(dbFor(env, other), other, { day: today, passages: [], note: 'x', photos: [{ base64: 'YQ==' }] }, [group.id]);
  await checkIn(dbFor(env, owner), owner, { day: today, passages: [], note: 'y', photos: [] }, [group.id]);
  await addComment(dbFor(env, other), other, group.id, `${owner}_${today}`, 'Amen');
  await sendMessage(dbFor(env, other), other, group.id, 'See you tomorrow');
  await addPrayer(dbFor(env, other), other, group.id, 'Exams');
  // Their marks on someone else's posts.
  await sendMessage(dbFor(env, owner), owner, group.id, 'Morning');
  await addPrayer(dbFor(env, owner), owner, group.id, 'Travel');
  const ownersMessage = (await once<Message[]>((cb) => watchMessages(dbFor(env, other), group.id, cb))).find((m) => m.uid === owner)!;
  const ownersPrayer = (await once<Prayer[]>((cb) => watchPrayers(dbFor(env, other), group.id, cb))).find((p) => p.uid === owner)!;
  await react(dbFor(env, other), other, group.id, `${owner}_${today}`, '🙏');
  await reactToMessage(dbFor(env, other), other, group.id, ownersMessage.id, '🙏');
  await setPraying(dbFor(env, other), other, group.id, ownersPrayer.id, true);
  const code = (await getProfile(dbFor(env, other), other))!.friendCode;
  const statsOf = (uid: string) => getDoc(doc(dbFor(env, uid), 'users', uid, 'settings', 'stats'));
  assert.ok((await statsOf(other)).exists(), 'logging counted lifetime reading');
  assert.equal((await storedPhotos(other)).length, 2);
  await deleteMyData(dbFor(env, other), other);
  assert.ok(!(await statsOf(other)).exists(), 'deleting the account removes it');
  assert.deepEqual(await storedPhotos(other), [], 'and every photo');

  const page = await once<CheckIn[]>((cb) => watchGroupFeed(dbFor(env, owner), group.id, (items) => cb(items)));
  assert.deepEqual(page.map((c) => c.uid), [owner]);
  assert.equal(page[0].commentCount, 0);
  const days = await once<ReadersByDay>((cb) => watchDays(dbFor(env, owner), group.id, today, cb));
  assert.deepEqual(days[today], [owner]);
  assert.deepEqual((await once<Message[]>((cb) => watchMessages(dbFor(env, owner), group.id, cb))).map((m) => [m.uid, m.reactions]), [[owner, {}]]);
  assert.deepEqual((await once<Prayer[]>((cb) => watchPrayers(dbFor(env, owner), group.id, cb))).map((p) => [p.uid, p.praying]), [[owner, {}]]);
  assert.deepEqual(page[0].reactions, {});
  assert.equal(await getProfile(dbFor(env, owner), other), null);
  assert.ok(!(await getMyGroups(dbFor(env, other), other)).some((x) => x.id === group.id));
  assert.ok(!(await getDoc(doc(dbFor(env, owner), 'friendCodes', code))).exists());
  const g = await getDoc(doc(dbFor(env, owner), 'groups', group.id));
  assert.equal(g.data()!.ownerId, owner, 'the remaining member owns it');

  // Deleting the group removes everything in it.
  await deleteGroup(dbFor(env, owner), owner, { ...handed, ownerId: owner });
  assert.equal(await lookupGroupCode(dbFor(env, owner), group.inviteCode), null);
  assert.ok(!(await getMyGroups(dbFor(env, owner), owner)).some((x) => x.id === group.id));
  void groupCheckInsPage;
});

test('deleting an account leaves nothing of yours in groups you left or were removed from', async () => {
  const [owner, person, member, approver] = ['gone-owner', 'gone-person', 'gone-member', 'gone-approver'];
  for (const [i, uid] of [owner, person, member, approver].entries()) await createProfile(dbFor(env, uid), uid, uid, seeded(i + 130));
  const as = (uid: string) => dbFor(env, uid);
  const join = (uid: string, code: string) => joinGroupByCode(as(uid), { uid, name: uid }, code);
  const day = addDays(today, 40);
  const later = addDays(today, 41);
  const photos = [{ base64: 'YQ==' }];

  // A group they left: a quiet time with a photo, comments both ways, a message, a prayer request
  // and a nudge each way.
  const left = await createGroup(as(owner), { uid: owner, name: owner }, { name: 'Left' }, seeded(135));
  for (const uid of [person, member]) await join(uid, left.inviteCode);
  await checkIn(as(owner), owner, { day, passages: [], note: 'owner', photos: [] }, [left.id]);
  await checkIn(as(person), person, { day, passages: [], note: 'person', photos }, [left.id]);
  await addComment(as(person), person, left.id, `${owner}_${day}`, 'Amen');
  await addComment(as(member), member, left.id, `${person}_${day}`, 'Thank you');
  await sendMessage(as(person), person, left.id, 'Morning');
  await addPrayer(as(person), person, left.id, 'Exams');
  assert.ok(await sendNudge(as(person), person, member, left.id, day));
  assert.ok(await sendNudge(as(member), member, person, left.id, day));
  await leaveGroup(as(person), person, left);

  // A group an admin removed them from.
  const removed = await createGroup(as(owner), { uid: owner, name: owner }, { name: 'Removed' }, seeded(136));
  await join(person, removed.inviteCode);
  await checkIn(as(person), person, { day: later, passages: [], note: 'later', photos }, [removed.id]);
  await addComment(as(person), person, removed.id, `${person}_${later}`, 'Note to self');
  await sendMessage(as(person), person, removed.id, '', 'aGVsbG8=');
  await addPrayer(as(person), person, removed.id, 'Work');
  await removeMember(as(owner), removed.id, person);

  // A request still waiting, and a group of their own with a reading goal.
  const asks = await createGroup(as(approver), { uid: approver, name: approver }, { name: 'Asks', joinMode: 'approval' }, seeded(137));
  assert.equal((await join(person, asks.inviteCode)).outcome, 'requested');
  const solo = await createGroup(as(person), { uid: person, name: person }, { name: 'Solo' }, seeded(138));
  await saveReadingGoal(as(person), solo.id, day, { days: 3, stake: 'Coffee' });

  // Left behind by the first build, whose group deletes kept check-ins and messages, and which
  // kept no days.
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'groups', 'first-build', 'checkins', `${person}_${day}`), { uid: person, day, passage: null, note: 'old', createdAt: serverTimestamp() });
    await setDoc(doc(db, 'groups', 'first-build', 'messages', 'old'), { uid: person, text: 'old', createdAt: serverTimestamp() });
  });

  const kinds = (paths: string[]) => [...new Set(paths.map((p) => p.split('/').at(-2)))].sort();
  assert.deepEqual(kinds(await leftovers(person)), [
    'checkins', 'comments', 'days', 'members', 'messages', 'nudges', 'photos', 'prayers', 'requests', 'settings', 'users',
  ]);
  await deleteMyData(as(person), person);
  assert.deepEqual(await leftovers(person), []);

  // Their own group went with them, reading goal and all.
  let goals = -1;
  await env.withSecurityRulesDisabled(async (context) => {
    goals = (await getDocs(collection(context.firestore(), 'groups', solo.id, 'readingWeeks'))).size;
  });
  assert.equal(goals, 0);
  // Everyone else's posts stay. Only members move a comment count, so one deleted from outside
  // the group leaves it one too high.
  const ownerCopy = (await getGroupCheckIn(as(owner), left.id, `${owner}_${day}`))!;
  assert.equal(ownerCopy.commentCount, 1);
  assert.equal(await countCommentsBy(as(owner), left.id, ownerCopy.id, [person]), 0);
  const days = await once<ReadersByDay>((cb) => watchDays(as(owner), left.id, day, cb));
  assert.deepEqual(days[day], [owner]);
  assert.equal(await getProfile(as(owner), person), null);
});

test('without a connection, an owner leaving or an account deletion stops instead of deleting what it can’t see', async () => {
  const [owner, other] = ['offline-owner', 'offline-other'];
  for (const [i, uid] of [owner, other].entries()) await createProfile(dbFor(env, uid), uid, uid, seeded(i + 150));
  const group = await createGroup(dbFor(env, owner), { uid: owner, name: owner }, { name: 'Offline' }, seeded(152));
  await joinGroupByCode(dbFor(env, other), { uid: other, name: other }, group.inviteCode);
  await sendMessage(dbFor(env, other), other, group.id, 'Still here');

  // This phone has only ever seen the owner's own place.
  const phone = dbFor(env, owner);
  await getMember(phone, group.id, owner);
  await disableNetwork(phone);
  await assert.rejects(leaveGroup(phone, owner, group));
  await assert.rejects(deleteGroup(phone, owner, group));
  await assert.rejects(deleteMyData(phone, owner));
  await enableNetwork(phone);

  assert.equal((await getDoc(doc(dbFor(env, other), 'groups', group.id))).data()?.ownerId, owner);
  assert.equal(await memberCount(dbFor(env, other), group.id), 2);
  assert.equal((await once<Message[]>((cb) => watchMessages(dbFor(env, other), group.id, cb))).length, 1);

  await deleteMyData(phone, owner);
  assert.deepEqual(await leftovers(owner), []);
  assert.equal((await getDoc(doc(dbFor(env, other), 'groups', group.id))).data()?.ownerId, other);
});

test('an account deletion that stopped part-way can be finished', async () => {
  const [admin, person] = ['partway-admin', 'partway-person'];
  for (const [i, uid] of [admin, person].entries()) await createProfile(dbFor(env, uid), uid, uid, seeded(i + 160), `${uid.replace('-', '.')}`);
  const db = dbFor(env, person);
  const code = (await getProfile(db, person))!.friendCode;
  const group = await createGroup(dbFor(env, admin), { uid: admin, name: admin }, { name: 'Partway' }, seeded(162));
  await joinGroupByCode(db, { uid: person, name: person }, group.inviteCode);
  const [day, later] = [addDays(today, 50), addDays(today, 51)];
  await checkIn(db, person, { day, passages: [], note: 'one', photos: [] }, [group.id]);
  await checkIn(db, person, { day: later, passages: [], note: 'two', photos: [] }, [group.id]);

  // An admin took a day away, the friend code already went, and one group is gone but for a place.
  await deleteDoc(doc(dbFor(env, admin), 'groups', group.id, 'days', day));
  await deleteDoc(doc(db, 'friendCodes', code));
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'groups', 'vanished', 'members', person), { uid: person, name: person, sortName: person, role: 'member', via: 'code', joinedAt: serverTimestamp() });
  });
  // The day taken away while you're no longer a member.
  await removeMember(dbFor(env, admin), group.id, person);

  await deleteMyData(db, person);
  assert.deepEqual(await leftovers(person), []);
  assert.equal(await lookupUsername(dbFor(env, admin), 'partway.person'), null, 'the username is free again');
  // A day can't be made up where you have no check-in.
  await assert.rejects(setDoc(doc(dbFor(env, admin), 'groups', 'made-up', 'days', day), { readers: {} }));
});

test('a group that missed a replaced photo gets the new one with the next edit', async () => {
  const owner = people[13];
  const db = dbFor(env, owner);
  const group = await createGroup(db, me(owner), { name: 'Missed' }, seeded(170));
  const day = addDays(today, 60);
  await checkIn(db, owner, { day, passages: [], note: null, photos: [{ base64: 'YQ==' }] }, [group.id]);
  // The group misses the save that replaces the photo.
  await checkIn(db, owner, { day, passages: [], note: null, photos: [{ base64: 'Yg==' }] }, []);
  await checkIn(db, owner, { day, passages: [], note: 'edited', photos: [{ base64: 'Yg==', slot: 0 }] }, [group.id]);
  const copy = (await getGroupCheckIn(db, group.id, `${owner}_${day}`))!;
  assert.deepEqual(await getCheckInPhotos(db, copy), ['Yg==']);
});

test('departures archive membership dates through rejoining and go when the account does', async () => {
  const owner = { uid: 'archive-owner', name: 'Archive owner' };
  const member = { uid: 'archive-member', name: 'Archive member' };
  const ownerDb = dbFor(env, owner.uid);
  const memberDb = dbFor(env, member.uid);
  await createProfile(ownerDb, owner.uid, owner.name, seeded(103));
  await createProfile(memberDb, member.uid, member.name, seeded(104));
  const group = await createGroup(ownerDb, owner, { name: 'Membership dates' }, seeded(106));
  const history = collection(ownerDb, 'groups', group.id, 'membershipHistory');
  const join = () => joinGroupByCode(memberDb, member, group.inviteCode);

  await join();
  await leaveGroup(memberDb, member.uid, group);
  const first = (await getDocs(history)).docs[0];
  assert.equal(first.data().uid, member.uid);
  assert.ok(first.data().leftAt.toMillis() >= first.data().joinedAt.toMillis());
  await assert.rejects(setDoc(doc(history, 'forged'), {
    uid: member.uid, joinedAt: first.data().joinedAt, leftAt: serverTimestamp(),
  }));

  assert.equal((await join()).outcome, 'joined');
  await removeMember(ownerDb, group.id, member.uid);
  assert.equal((await getDocs(history)).size, 2);
  // Nobody else can erase or rewrite them, and they go with the account.
  const stranger = dbFor(env, 'archive-stranger');
  await assert.rejects(deleteDoc(doc(stranger, first.ref.path)));
  await assert.rejects(updateDoc(doc(memberDb, first.ref.path), { uid: deleteField() }));
  await deleteMyData(memberDb, member.uid);
  assert.ok((await getDocs(history)).empty);

  const other = { uid: 'archive-other', name: 'Archive other' };
  const otherDb = dbFor(env, other.uid);
  await createProfile(otherDb, other.uid, other.name, seeded(107));
  await joinGroupByCode(otherDb, other, group.inviteCode);
  await leaveGroup(otherDb, other.uid, group);
  assert.equal((await getDocs(history)).size, 1);
  await deleteGroup(ownerDb, owner.uid, group);
  await env.withSecurityRulesDisabled(async (context) => {
    assert.ok((await getDocs(collection(context.firestore(), 'groups', group.id, 'membershipHistory'))).empty);
  });
});

test('a group streak needs everyone, and survives a member leaving or deleting their account', async () => {
  const people = ['all-a', 'all-b', 'all-c'].map((uid) => ({ uid, name: uid }));
  const [a, b, c] = people;
  // Leaving is stamped with the real time, so this one runs on the real date.
  const now = dayKey();
  const day = (ago: number) => addDays(now, -ago);
  for (const [i, p] of people.entries()) await createProfile(dbFor(env, p.uid), p.uid, p.name, seeded(120 + i));
  const group = await createGroup(dbFor(env, a.uid), a, { name: 'Everyone reads' }, seeded(130));
  for (const p of [b, c]) await joinGroupByCode(dbFor(env, p.uid), p, group.inviteCode);
  const read = (uid: string, ago: number) =>
    checkIn(dbFor(env, uid), uid, { day: day(ago), passages: [{ book: 'John', from: 1, to: 1 }], note: null, photos: [] }, [group.id]);
  for (const ago of [2, 1]) for (const p of people) await read(p.uid, ago);
  await read(a.uid, 70);
  await read(a.uid, 0);
  await read(b.uid, 0);

  // They joined long ago as far as the dates go, so past days expect all three.
  await env.withSecurityRulesDisabled(async (context) => {
    for (const p of people) await updateDoc(doc(context.firestore(), 'groups', group.id, 'members', p.uid), { joinedAt: new Date(Date.now() - 100 * 864e5) });
  });
  const state = async () => {
    const db = dbFor(env, a.uid);
    const days = { ...(await daysBefore(db, group.id, day(60))), ...(await once<ReadersByDay>((cb) => watchDays(db, group.id, day(60), cb))) };
    const periods = await once<MembershipPeriod[] | null>((cb) => watchMembershipPeriods(db, group.id, cb));
    return { streak: groupStreak(days, periods, null, now), ...groupTotals(days, periods, null) };
  };
  // Two full days. Today waits on c, and the quiet time from 70 days ago is in the total.
  assert.deepEqual(await state(), { streak: 2, quietTimes: 9, completeDays: 2 });
  // c leaves without reading today: the two who stay finished it.
  await leaveGroup(dbFor(env, c.uid), c.uid, group);
  assert.deepEqual(await state(), { streak: 3, quietTimes: 9, completeDays: 3 });
  // c's account goes, with their quiet times. The days the others finished still count.
  await deleteMyData(dbFor(env, c.uid), c.uid);
  assert.deepEqual(await state(), { streak: 3, quietTimes: 7, completeDays: 3 });
});

test('a phone photo cleanup failure keeps the profile and username until deletion is retried', async () => {
  const person = 'cleanupRetry';
  const db = dbFor(env, person);
  await createProfile(db, person, 'Retry', seeded(651));
  await setUsername(db, person, 'cleanup.retry');
  await checkIn(db, person, { day: today, passages: [], note: 'Test', photos: [{ base64: 'YQ==' }] }, []);
  let attempts = 0;
  await assert.rejects(deleteMyData(db, person, () => {
    attempts += 1;
    throw new Error('synthetic filesystem error');
  }), /Try Delete account again/);
  assert.equal(attempts, 1);
  assert.equal((await getProfile(db, person))?.username, 'cleanup.retry');
  assert.ok(await lookupUsername(db, 'cleanup.retry'));
  assert.equal(await getMyCheckIn(db, person, today), null);
  await deleteMyData(db, person, () => { attempts += 1; });
  assert.equal(attempts, 2);
  assert.equal(await lookupUsername(db, 'cleanup.retry'), null);
  assert.deepEqual(await leftovers(person), []);
});
