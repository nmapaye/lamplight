// End-to-end check of scripts/migrate-members.mjs against the Firestore emulator. Seeds groups in
// the first build's shape, runs the script as a dry run, with --write, and with --write again,
// then reads and changes the result through the app's own data layer with the rules on.
// It needs firebase-admin, which is not an app dependency, so it is not part of npm test. From
// application/ (Java 21 for the emulator):
//
//   npx firebase emulators:exec --only firestore --project demo-lamplight \
//     "npx --yes -p firebase-admin@13 node --test scripts/migrate-members.test.ts"
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Timestamp, collection, doc, getDoc, getDocs, setDoc, type Firestore } from 'firebase/firestore';
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { dbFor, startEnv } from '../test/emulator/env.ts';
import {
  getMember,
  getMyGroups,
  joinGroupByCode,
  leaveGroup,
  lookupGroupCode,
  memberCount,
  membersPage,
  saveReadingGoal,
  updateGroup,
  watchMyGroups,
  watchReadingGoal,
  type MyGroup,
  type ReadingGoal,
} from '../src/backend/groups.ts';
import { checkIn, getGroupCheckIn } from '../src/backend/checkins.ts';
import { watchDays, type ReadersByDay } from '../src/backend/days.ts';
import { reactToMessage, watchMessages } from '../src/backend/messages.ts';
import type { Message } from '../src/backend/types.ts';

const project = 'demo-lamplight-migrate';
const script = fileURLToPath(new URL('./migrate-members.mjs', import.meta.url));
let env: RulesTestEnvironment;

const names = { ann: 'Ann', ben: 'Ben', cat: 'Cat', dan: 'Dan', eve: 'Eve' } as const;
const created = Timestamp.fromDate(new Date('2026-11-01T12:00:00Z'));
const passage = { book: 'John', from: 1, to: 1 };

function run(...args: string[]): string {
  return execFileSync(process.execPath, [script, '--project', project, ...args], { encoding: 'utf8', env: process.env });
}

/** Every document under the paths the script touches, for comparing runs. */
async function dump(): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore() as unknown as Firestore;
    for (const code of ['MRNG23', 'EVEN45']) out[`groupCodes/${code}`] = (await getDoc(doc(db, 'groupCodes', code))).data();
    for (const g of (await getDocs(collection(db, 'groups'))).docs) {
      out[g.ref.path] = g.data();
      for (const sub of ['members', 'days', 'readingWeeks', 'messages', 'checkins']) {
        for (const d of (await getDocs(collection(db, 'groups', g.id, sub))).docs) out[d.ref.path] = d.data();
      }
    }
  });
  return JSON.parse(JSON.stringify(out));
}

function once<T>(subscribe: (cb: (v: T) => void) => () => void, ok: (v: T) => boolean = () => true): Promise<T> {
  return new Promise((resolve) => {
    const stop = subscribe((v) => {
      if (!ok(v)) return;
      stop();
      resolve(v);
    });
  });
}

before(async () => {
  env = await startEnv(project);
  await env.clearFirestore();
  // The first build's shape, as lamplight main wrote it.
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore() as unknown as Firestore;
    const codes = { ann: 'AAAA22', ben: 'BBBB22', cat: 'CCCC22', dan: 'DDDD22', eve: 'EEEE22' } as const;
    for (const [uid, name] of Object.entries(names)) {
      const friendCode = codes[uid as keyof typeof codes];
      await setDoc(doc(db, 'users', uid), { name, friendCode, streak: { count: 0, lastDay: null }, createdAt: created });
      await setDoc(doc(db, 'friendCodes', friendCode), { uid });
    }
    // Ann made the group, Ben joined with the code, Cat was added as Ann's friend.
    await setDoc(doc(db, 'groups', 'morning'), {
      name: 'Morning readers',
      ownerId: 'ann',
      memberIds: ['ann', 'ben', 'cat'],
      joins: { ben: 'MRNG23' },
      inviteCode: 'MRNG23',
      streak: { count: 2, lastDay: '2026-12-06' },
      createdAt: created,
    });
    await setDoc(doc(db, 'groupCodes', 'MRNG23'), { groupId: 'morning' });
    const marks: [string, string][] = [['ann', '2026-12-06'], ['ben', '2026-12-06'], ['ann', '2026-12-05'], ['cat', '2026-12-05']];
    for (const [uid, day] of marks) {
      const fields = { uid, day, passage, note: null, photo: null, createdAt: created };
      await setDoc(doc(db, 'users', uid, 'checkins', day), fields);
      await setDoc(doc(db, 'groups', 'morning', 'checkins', `${uid}_${day}`), { ...fields, groupId: 'morning', reactions: {}, commentCount: 0 });
    }
    await setDoc(doc(db, 'groups', 'morning', 'readingWeeks', '2026-11-30'), { days: 5, stake: 'Coffee', memberIds: ['ann', 'ben', 'cat'] });
    await setDoc(doc(db, 'groups', 'morning', 'messages', 'hello'), { uid: 'ben', text: 'Morning!', createdAt: created });
    // Dan's group still lists someone whose account is gone.
    await setDoc(doc(db, 'groups', 'evening'), {
      name: 'Evening',
      ownerId: 'dan',
      memberIds: ['dan', 'eve', 'gone'],
      inviteCode: 'EVEN45',
      streak: { count: 0, lastDay: null },
      createdAt: created,
    });
    await setDoc(doc(db, 'groupCodes', 'EVEN45'), { groupId: 'evening' });
  });
});

after(async () => {
  await env?.cleanup();
});

test('before the move, the app finds no groups', async () => {
  assert.deepEqual(await getMyGroups(dbFor(env, 'ben'), 'ben'), []);
});

test('a dry run lists the changes and writes nothing', async () => {
  const before = await dump();
  const out = run();
  assert.match(out, /Dry run/);
  assert.match(out, /\+ members\/ann "Ann" \(admin, via created\)/);
  assert.match(out, /\+ members\/ben "Ben" \(member, via code\)/);
  assert.match(out, /\+ members\/cat "Cat" \(member, via friend\)/);
  assert.match(out, /members\/gone skipped/);
  assert.match(out, /\+ days: 4 reader marks on 2 days/);
  assert.match(out, /~ readingWeeks\/2026-11-30: remove memberIds/);
  assert.match(out, /~ messages: 1 get reactions/);
  assert.match(out, /~ group: add description, photo, joinMode, plan; remove memberIds, joins, streak/);
  assert.match(out, /2 groups, 2 to change\. 5 members, 2 day documents, 2 codes, 1 weekly goals, 1 messages, 2 group documents\. 1 members skipped/);
  assert.deepEqual(await dump(), before);
});

test('--write applies the move, and a second run changes nothing', async () => {
  const out = run('--write');
  assert.match(out, /Writing changes/);
  // Five members, two days, two codes, one weekly goal, one message and two groups.
  assert.match(out, /13 document writes made/);
  const once1 = await dump();
  assert.deepEqual(once1['groups/morning'], {
    name: 'Morning readers',
    ownerId: 'ann',
    inviteCode: 'MRNG23',
    createdAt: JSON.parse(JSON.stringify(created)),
    description: '',
    photo: null,
    joinMode: 'open',
    plan: null,
  });
  assert.deepEqual(once1['groupCodes/MRNG23'], { groupId: 'morning', name: 'Morning readers', joinMode: 'open' });
  assert.deepEqual(once1['groups/morning/readingWeeks/2026-11-30'], { days: 5, stake: 'Coffee' });
  assert.deepEqual(once1['groups/morning/days/2026-12-06'], { readers: { ann: true, ben: true } });
  assert.equal(once1['groups/evening/members/gone'], undefined);

  const again = run('--write');
  assert.match(again, /groups\/morning "Morning readers": up to date/);
  assert.match(again, /groups\/evening "Evening": up to date/);
  assert.match(again, /2 groups, 0 to change/);
  assert.match(again, /0 document writes made/);
  assert.deepEqual(await dump(), once1);
});

test('the app reads the moved groups with the rules on', async () => {
  const groups = await getMyGroups(dbFor(env, 'ben'), 'ben');
  assert.deepEqual(groups.map((g) => [g.id, g.name, g.description, g.photo, g.joinMode, g.plan]), [
    ['morning', 'Morning readers', '', null, 'open', null],
  ]);
  assert.equal(await memberCount(dbFor(env, 'ben'), 'morning'), 3);
  assert.equal(await memberCount(dbFor(env, 'eve'), 'evening'), 2);
  const page = await membersPage(dbFor(env, 'cat'), 'morning');
  assert.deepEqual(page.members.map((m) => [m.name, m.role, m.via]), [
    ['Ann', 'admin', 'created'],
    ['Ben', 'member', 'code'],
    ['Cat', 'member', 'friend'],
  ]);
  const mine = await once<MyGroup[]>((cb) => watchMyGroups(dbFor(env, 'ann'), 'ann', cb));
  assert.deepEqual(mine.map((g) => [g.id, g.myRole]), [['morning', 'admin']]);
  const days = await once<ReadersByDay>((cb) => watchDays(dbFor(env, 'cat'), 'morning', '2026-11-30', cb));
  assert.deepEqual(
    Object.fromEntries(Object.entries(days).map(([d, uids]) => [d, [...uids].sort()])),
    { '2026-12-05': ['ann', 'cat'], '2026-12-06': ['ann', 'ben'] },
  );
  const goal = await once<ReadingGoal | null>((cb) => watchReadingGoal(dbFor(env, 'ben'), 'morning', '2026-11-30', cb, () => undefined));
  assert.deepEqual(goal, { days: 5, stake: 'Coffee' });
  assert.deepEqual((await getGroupCheckIn(dbFor(env, 'ben'), 'morning', 'ann_2026-12-06'))?.passages, [passage]);
  assert.deepEqual(await lookupGroupCode(dbFor(env, 'eve'), 'MRNG23'), { groupId: 'morning', name: 'Morning readers', joinMode: 'open' });
});

test('the moved groups take the new app writes', async () => {
  // React to a first-build chat message.
  await reactToMessage(dbFor(env, 'cat'), 'cat', 'morning', 'hello', '🙏');
  const messages = await once<Message[]>((cb) => watchMessages(dbFor(env, 'ben'), 'morning', cb));
  assert.deepEqual(messages.map((m) => [m.text, m.reactions]), [['Morning!', { cat: '🙏' }]]);
  // Change the weekly goal, rename the group, join with the code, check in.
  await saveReadingGoal(dbFor(env, 'ann'), 'morning', '2026-11-30', { days: 6, stake: 'Breakfast' });
  const [group] = await getMyGroups(dbFor(env, 'ann'), 'ann');
  await updateGroup(dbFor(env, 'ann'), group, { name: 'Early readers', joinMode: 'approval' });
  assert.deepEqual(await lookupGroupCode(dbFor(env, 'eve'), 'MRNG23'), { groupId: 'morning', name: 'Early readers', joinMode: 'approval' });
  await updateGroup(dbFor(env, 'ann'), { ...group, name: 'Early readers', joinMode: 'approval' }, { joinMode: 'open' });
  const joined = await joinGroupByCode(dbFor(env, 'eve'), { uid: 'eve', name: 'Eve' }, 'MRNG23');
  assert.equal(joined.outcome, 'joined');
  assert.equal(await memberCount(dbFor(env, 'eve'), 'morning'), 4);
  await checkIn(dbFor(env, 'cat'), 'cat', { day: '2026-12-07', passages: [passage], note: null, photos: [] }, ['morning']);
  const today = await once<ReadersByDay>((cb) => watchDays(dbFor(env, 'ben'), 'morning', '2026-12-07', cb));
  assert.deepEqual(today, { '2026-12-07': ['cat'] });
  // With no other admin, the owner's place goes to whoever joined first: Ben, then Cat.
  await leaveGroup(dbFor(env, 'ann'), 'ann', { ...group, name: 'Early readers' });
  const [after] = await getMyGroups(dbFor(env, 'ben'), 'ben');
  assert.equal(after.ownerId, 'ben');
  assert.equal((await getMember(dbFor(env, 'ben'), 'morning', 'ben'))?.role, 'admin');
  assert.equal(await memberCount(dbFor(env, 'ben'), 'morning'), 3);
});
