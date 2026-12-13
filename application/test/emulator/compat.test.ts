// Rollout & mixed-version compatibility tests against BOTH the actual `main` Firestore rules
// fixture and the updated rules on the local demo emulator. Synthetic test data only.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { arrayUnion, doc, getDoc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { addComment, checkIn, getMyCheckIn, react, recentGroupCheckIns, shareCheckInWithGroup } from '../../src/backend/checkins.ts';
import { acceptFriend, requestFriend } from '../../src/backend/friends.ts';
import { createGroup } from '../../src/backend/groups.ts';
import { createProfile } from '../../src/backend/profiles.ts';
import type { Group } from '../../src/backend/types.ts';
import { dbFor, seeded, startEnv } from './env.ts';

const mainRulesPath = fileURLToPath(new URL('./fixtures/main.firestore.rules', import.meta.url));
const mainRules = readFileSync(mainRulesPath, 'utf8');

let mainEnv: RulesTestEnvironment;
let newEnv: RulesTestEnvironment;
let mainGroup: Group;
let newGroup: Group;

const [owner, friend, member] = ['compatOwner', 'compatFriend', 'compatMember'];

async function seedUsersAndGroup(env: RulesTestEnvironment, seedBase: number): Promise<Group> {
  await env.clearFirestore();
  for (const [i, uid] of [owner, friend, member].entries()) {
    await createProfile(dbFor(env, uid), uid, `User ${i}`, seeded(seedBase + i));
  }
  await requestFriend(dbFor(env, owner), owner, friend);
  await acceptFriend(dbFor(env, friend), friend, owner);
  const group = await createGroup(dbFor(env, owner), owner, 'Compat', seeded(seedBase + 20));
  await updateDoc(doc(dbFor(env, member), 'groups', group.id), {
    memberIds: arrayUnion(member),
    [`joins.${member}`]: group.inviteCode,
  });
  return group;
}

before(async () => {
  mainEnv = await startEnv('demo-lamplight-compat-main-rules', mainRules);
  newEnv = await startEnv('demo-lamplight-compat-new-rules');
  mainGroup = await seedUsersAndGroup(mainEnv, 100);
  newGroup = await seedUsersAndGroup(newEnv, 200);
});

after(async () => {
  await mainEnv?.cleanup();
  await newEnv?.cleanup();
});

test('main rules: new client 0-photo and 1-photo check-ins, updates, and group shares preserve legacy write shapes', async () => {
  const ownerDb = dbFor(mainEnv, owner);
  const friendDb = dbFor(mainEnv, friend);
  const memberDb = dbFor(mainEnv, member);

  // 0-photo check-in succeeds against actual main rules and omits extraPhotos.
  const zeroDay = '2026-12-10';
  await checkIn(ownerDb, owner, { day: zeroDay, passage: { book: 'John', from: 1, to: 1 }, note: 'Note only', photos: [] }, [mainGroup.id]);
  const zeroPersonalSnap = await getDoc(doc(ownerDb, 'users', owner, 'checkins', zeroDay));
  const zeroGroupSnap = await getDoc(doc(memberDb, 'groups', mainGroup.id, 'checkins', `${owner}_${zeroDay}`));
  assert.equal('extraPhotos' in zeroPersonalSnap.data()!, false);
  assert.equal('extraPhotos' in zeroGroupSnap.data()!, false);

  // 1-photo check-in (both photos:[p] and legacy photo:p) succeeds against main rules and omits extraPhotos.
  const oneDay = '2026-12-11';
  await checkIn(ownerDb, owner, { day: oneDay, passage: null, note: 'One photo', photos: ['cGhvdG8x'] }, [mainGroup.id]);
  const onePersonalSnap = await getDoc(doc(ownerDb, 'users', owner, 'checkins', oneDay));
  const oneGroupSnap = await getDoc(doc(ownerDb, 'groups', mainGroup.id, 'checkins', `${owner}_${oneDay}`));
  assert.equal('extraPhotos' in onePersonalSnap.data()!, false);
  assert.equal('extraPhotos' in oneGroupSnap.data()!, false);

  // Subsequent updates (note edit, single-photo replacement, removal to 0 photos) omit extraPhotos and pass main rules.
  await checkIn(ownerDb, owner, { day: oneDay, passage: { book: 'Psalms', from: 23, to: 23 }, note: 'Replaced', photos: ['cGhvdG8y'] }, [mainGroup.id]);
  await checkIn(ownerDb, owner, { day: oneDay, passage: { book: 'Psalms', from: 23, to: 23 }, note: 'Cleared', photos: [] }, [mainGroup.id]);
  const clearedSnap = await getDoc(doc(ownerDb, 'users', owner, 'checkins', oneDay));
  assert.equal(clearedSnap.data()!.photo, null);
  assert.equal('extraPhotos' in clearedSnap.data()!, false);

  // Legacy single-photo input shape also works on main rules.
  const legacyShapeDay = '2026-12-12';
  await checkIn(ownerDb, owner, { day: legacyShapeDay, passage: null, note: null, photo: 'bGVnYWN5' }, []);
  const secondGroup = await createGroup(dbFor(mainEnv, friend), friend, 'Share Main', seeded(150));
  await updateDoc(doc(ownerDb, 'groups', secondGroup.id), {
    memberIds: arrayUnion(owner),
    [`joins.${owner}`]: secondGroup.inviteCode,
  });
  assert.equal(await shareCheckInWithGroup(ownerDb, owner, legacyShapeDay, secondGroup.id), true);
  assert.equal(await shareCheckInWithGroup(ownerDb, owner, zeroDay, secondGroup.id), true);
  const sharedOne = await getDoc(doc(friendDb, 'groups', secondGroup.id, 'checkins', `${owner}_${legacyShapeDay}`));
  const sharedZero = await getDoc(doc(friendDb, 'groups', secondGroup.id, 'checkins', `${owner}_${zeroDay}`));
  assert.equal('extraPhotos' in sharedOne.data()!, false);
  assert.equal('extraPhotos' in sharedZero.data()!, false);

  // Confirm actual main rules reject 2+ photo writes (which require the separate rules rollout).
  await assertFails(
    checkIn(ownerDb, owner, { day: '2026-12-13', passage: null, note: null, photos: ['cDE=', 'cDI='] }, [mainGroup.id]),
  );
});

test('new rules: mixed-version old client payloads cannot silently drop or orphan multi-photo extras', async () => {
  const ownerDb = dbFor(newEnv, owner);
  const friendDb = dbFor(newEnv, friend);
  const memberDb = dbFor(newEnv, member);

  // Old bundled main client payloads succeed on 0/1-photo check-ins.
  const oldDay = '2026-12-10';
  const oldPersonalRef = doc(ownerDb, 'users', owner, 'checkins', oldDay);
  const oldGroupRef = doc(ownerDb, 'groups', newGroup.id, 'checkins', `${owner}_${oldDay}`);
  const oldCreateBatch = writeBatch(ownerDb);
  oldCreateBatch.set(oldPersonalRef, {
    uid: owner,
    day: oldDay,
    passage: null,
    note: 'Old client',
    photo: 'b2xkMQ==',
    createdAt: serverTimestamp(),
  });
  oldCreateBatch.set(oldGroupRef, {
    uid: owner,
    day: oldDay,
    passage: null,
    note: 'Old client',
    photo: 'b2xkMQ==',
    createdAt: serverTimestamp(),
    groupId: newGroup.id,
    reactions: {},
    commentCount: 0,
  });
  await assertSucceeds(oldCreateBatch.commit());
  await assertSucceeds(updateDoc(oldGroupRef, { passage: { book: 'John', from: 3, to: 3 }, note: 'Old edit', photo: 'b2xkMg==' }));

  // Modern client writes a 3-photo check-in.
  const multiDay = '2026-12-11';
  const photos = ['cDE=', 'cDI=', 'cDM='];
  await checkIn(ownerDb, owner, { day: multiDay, passage: { book: 'Psalms', from: 150, to: 150 }, note: 'Three', photos }, [newGroup.id]);
  const personalRef = doc(ownerDb, 'users', owner, 'checkins', multiDay);
  const groupRef = doc(ownerDb, 'groups', newGroup.id, 'checkins', `${owner}_${multiDay}`);

  // Ordinary reads, reactions, and comments from friends/members work and leave all photos intact.
  const friendCheckIn = await getMyCheckIn(friendDb, owner, multiDay);
  assert.deepEqual(friendCheckIn?.photos, photos);
  await assertSucceeds(react(memberDb, member, newGroup.id, `${owner}_${multiDay}`, '🙏'));
  await assertSucceeds(addComment(memberDb, member, newGroup.id, `${owner}_${multiDay}`, 'Amen'));

  // Old main client atomic writeBatch (personal setDoc omitting extraPhotos + group update) is rejected without losing any photo.
  const oldOverwriteBatch = writeBatch(ownerDb);
  oldOverwriteBatch.set(personalRef, {
    uid: owner,
    day: multiDay,
    passage: null,
    note: 'Old overwrite',
    photo: 'cmVwbGFjZWQ=',
    createdAt: serverTimestamp(),
  });
  oldOverwriteBatch.update(groupRef, { passage: null, note: 'Old overwrite', photo: 'cmVwbGFjZWQ=' });
  await assertFails(oldOverwriteBatch.commit());
  assert.deepEqual((await getMyCheckIn(ownerDb, owner, multiDay))?.photos, photos);
  assert.deepEqual((await recentGroupCheckIns(memberDb, newGroup.id, 10)).find((c) => c.day === multiDay)?.photos, photos);

  // Old main client full-doc personal setDoc alone (even keeping photo identical) is rejected because extraPhotos would be dropped.
  await assertFails(
    setDoc(personalRef, {
      uid: owner,
      day: multiDay,
      passage: null,
      note: 'Drop extras',
      photo: photos[0],
      createdAt: serverTimestamp(),
    }),
  );
  assert.deepEqual((await getMyCheckIn(ownerDb, owner, multiDay))?.photos, photos);

  // Safe old partial updates that preserve primary photo (note/passage only) succeed and keep extraPhotos intact.
  await assertSucceeds(updateDoc(groupRef, { passage: { book: 'Psalms', from: 150, to: 150 }, note: 'Safe group note', photo: photos[0] }));
  await assertSucceeds(updateDoc(personalRef, { note: 'Safe personal note' }));
  assert.deepEqual((await getMyCheckIn(ownerDb, owner, multiDay))?.photos, photos);
  assert.deepEqual((await recentGroupCheckIns(memberDb, newGroup.id, 10)).find((c) => c.day === multiDay)?.photos, photos);

  // Ambiguous destructive old photo patches (changing or clearing photo without extraPhotos) are rejected on both personal and group docs.
  await assertFails(updateDoc(groupRef, { passage: null, note: 'Replace one', photo: 'bmV3' }));
  await assertFails(updateDoc(groupRef, { passage: null, note: 'Clear primary', photo: null }));
  await assertFails(updateDoc(personalRef, { photo: 'bmV3' }));
  await assertFails(updateDoc(personalRef, { photo: null }));
  assert.deepEqual((await getMyCheckIn(ownerDb, owner, multiDay))?.photos, photos);
  assert.deepEqual((await recentGroupCheckIns(memberDb, newGroup.id, 10)).find((c) => c.day === multiDay)?.photos, photos);

  // Modern client intentional removal down to 1 kept photo, 1 replaced photo, and 0 photos succeeds.
  await checkIn(ownerDb, owner, { day: multiDay, passage: null, note: 'Keep first', photos: [photos[0]] }, [newGroup.id]);
  assert.deepEqual((await getMyCheckIn(ownerDb, owner, multiDay))?.photos, [photos[0]]);
  assert.deepEqual((await recentGroupCheckIns(memberDb, newGroup.id, 10)).find((c) => c.day === multiDay)?.photos, [photos[0]]);

  // Restore 3 photos, replace with 1 different photo, then remove to 0 photos.
  await checkIn(ownerDb, owner, { day: multiDay, passage: null, note: 'Back to 3', photos }, [newGroup.id]);
  await checkIn(ownerDb, owner, { day: multiDay, passage: null, note: 'Replace with 1', photos: ['b25lLW5ldw=='] }, [newGroup.id]);
  assert.deepEqual((await getMyCheckIn(ownerDb, owner, multiDay))?.photos, ['b25lLW5ldw==']);
  assert.deepEqual((await recentGroupCheckIns(memberDb, newGroup.id, 10)).find((c) => c.day === multiDay)?.photos, ['b25lLW5ldw==']);

  await checkIn(ownerDb, owner, { day: multiDay, passage: null, note: 'Back to 3 again', photos }, [newGroup.id]);
  await checkIn(ownerDb, owner, { day: multiDay, passage: null, note: 'All removed', photos: [] }, [newGroup.id]);
  assert.deepEqual((await getMyCheckIn(ownerDb, owner, multiDay))?.photos, []);
  assert.deepEqual((await recentGroupCheckIns(memberDb, newGroup.id, 10)).find((c) => c.day === multiDay)?.photos, []);

  // Once extras are intentionally cleared, an older client's single-photo write can succeed again.
  await assertSucceeds(updateDoc(groupRef, { passage: null, note: 'Old single ok now', photo: 'b2xkLW9r' }));
});
