// Live lists that the server refused once, then allows: they recover without restarting the app.
// Build 1.0.0 (3) opened under the first build's rules kept an empty list of groups after the rules
// changed, so a group made afterwards looked closed. Run with `npm run test:emulator`.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { createGroup, watchMyGroups, type MyGroup } from '../../src/backend/groups.ts';
import { createProfile } from '../../src/backend/profiles.ts';
import { dbFor, seeded, startEnv } from './env.ts';

const PROJECT = 'demo-lamplight-recovery';
const RULES = readFileSync(fileURLToPath(new URL('../../firebase/firestore.rules', import.meta.url)), 'utf8');
const REFUSE_ALL = "rules_version = '2';\nservice cloud.firestore {\n  match /databases/{database}/documents {\n    match /{document=**} { allow read, write: if false; }\n  }\n}\n";

let env: RulesTestEnvironment;

before(async () => {
  env = await startEnv(PROJECT);
  await env.clearFirestore();
});

after(async () => {
  await env.cleanup();
});

/** Swaps the emulator's rules for this project, as deploying new rules does. */
async function loadRules(source: string) {
  const host = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
  const res = await fetch(`http://${host}/emulator/v1/projects/${PROJECT}:securityRules`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: source }] } }),
  });
  assert.ok(res.ok, `rules not loaded: ${res.status}`);
}

/** Resolves once `ok` holds, checking every 100 ms; rejects after `ms`. */
async function eventually(ok: () => boolean, ms: number, what: string) {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

test('your list of groups comes back after the server refused it, without restarting the app', async () => {
  const sam = 'sam';
  const db = dbFor(env, sam);
  await createProfile(db, sam, 'Sam', seeded(11));

  // The app opens while the server refuses the query, as the first build's rules did.
  await loadRules(REFUSE_ALL);
  const lists: MyGroup[][] = [];
  const refusals: Error[] = [];
  const stop = watchMyGroups(db, sam, (groups) => lists.push(groups), (e) => refusals.push(e));
  try {
    await eventually(() => refusals.length > 0, 5000, 'the refusal');

    // The rules change while the app keeps running, then you make a group.
    await loadRules(RULES);
    await createGroup(db, { uid: sam, name: 'Sam' }, { name: 'After the switch' }, seeded(12));
    await eventually(() => lists.at(-1)?.some((g) => g.name === 'After the switch') ?? false, 15000, 'the new group in the list');
    assert.deepEqual(lists.at(-1)?.map((g) => [g.name, g.myRole]), [['After the switch', 'admin']]);
  } finally {
    stop();
    await loadRules(RULES);
  }
});

test('cached memberships cannot reset retry delays or revive a refused group', async () => {
  const uid = 'warm';
  const db = dbFor(env, uid);
  await createProfile(db, uid, 'Sam', seeded(51));
  await createGroup(db, { uid, name: 'Sam' }, { name: 'Existing group' }, seeded(52));
  const seen: MyGroup[][] = [];
  const prime = watchMyGroups(db, uid, (list) => seen.push(list));
  try {
    await eventually(() => seen.at(-1)?.length === 1, 6000, 'a cached group');
  } finally {
    prime();
  }
  await loadRules(REFUSE_ALL);
  const errors: number[] = [];
  const stop = watchMyGroups(db, uid, (list) => seen.push(list), () => errors.push(Date.now()));
  try {
    await eventually(() => errors.length >= 3, 12000, 'three refusals');
    assert.ok(errors[2] - errors[1] >= 1900, 'second retry waits two seconds even with cached data');
    assert.deepEqual(seen.at(-1), []);
    await loadRules(RULES);
    await eventually(() => seen.at(-1)?.[0]?.name === 'Existing group', 10000, 'restored access');
  } finally {
    stop();
    await loadRules(RULES);
  }
});
