import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { collection, doc, getDocsFromServer, getDocFromServer } from 'firebase/firestore';
import { createGroup, joinGroupByCode } from '../../src/backend/groups.ts';
import { createProfile } from '../../src/backend/profiles.ts';
import { addComment, getCheckInPhotos, getGroupCheckIn, getMyCheckIn, loadSharing, saveWithSharing } from '../../src/backend/checkins.ts';
import { dbFor, startEnv } from './env.ts';

let env: Awaited<ReturnType<typeof startEnv>>;
before(async () => {
  env = await startEnv('demo-lamplight-sharing');
  await env.clearFirestore();
  for (const uid of ['author', 'reader']) await createProfile(dbFor(env, uid), uid, uid);
});
after(async () => { await env?.cleanup(); });

test('switching off a group removes its copy and conversation while keeping the personal and selected group copies', async () => {
  const db = dbFor(env, 'author');
  const reader = dbFor(env, 'reader');
  const makeGroup = async (name: string) => {
    const group = await createGroup(reader, { uid: 'reader', name: 'reader' }, { name, joinMode: 'open' });
    await joinGroupByCode(db, { uid: 'author', name: 'author' }, group.inviteCode);
    return group.id;
  };
  const drop = await makeGroup('Drop');
  const keep = await makeGroup('Keep');
  const ids = [drop, keep];
  const day = '2026-12-16';
  const entry = { day, passages: [], note: 'First', photos: [{ base64: 'YQ==' }] };
  const initial = await loadSharing(db, 'author', day, ids);
  assert.deepEqual(initial.selected, []);
  const both = { ...initial, selected: ids };
  assert.deepEqual((await saveWithSharing(db, 'author', entry, both)).missed, []);
  const id = 'author_' + day;
  await addComment(reader, 'reader', drop, id, 'Hello');
  const opened = await loadSharing(db, 'author', day, ids);
  assert.deepEqual(opened.selected, ids);
  const edit = { ...opened, selected: [keep] };
  await assert.rejects(saveWithSharing(db, 'author', { ...entry, note: null, photos: [] }, edit), /Add a photo/);
  assert.ok(await getGroupCheckIn(reader, drop, id));
  const revised = { ...entry, note: 'Changed', photos: [{ base64: 'Yg==' }] };
  assert.deepEqual((await saveWithSharing(db, 'author', revised, edit)).missed, []);
  const fresh = dbFor(env, 'reader');
  assert.equal(await getGroupCheckIn(fresh, drop, id), null);
  const kept = (await getGroupCheckIn(fresh, keep, id))!;
  assert.equal(kept.note, 'Changed');
  assert.deepEqual(await getCheckInPhotos(fresh, kept), ['Yg==']);
  assert.deepEqual(await getCheckInPhotos(db, (await getMyCheckIn(db, 'author', day))!), ['Yg==']);
  await env.withSecurityRulesDisabled(async ctx => {
    const ref = doc(ctx.firestore(), 'groups', drop, 'checkins', id);
    for (const name of ['photos', 'comments']) assert.equal((await getDocsFromServer(collection(ref, name))).size, 0);
    const mark = await getDocFromServer(doc(ctx.firestore(), 'groups', drop, 'days', day));
    assert.equal(mark.data()?.readers?.author, undefined);
  });
  // A second open editor cannot silently restore the old audience.
  await assert.rejects(saveWithSharing(db, 'author', entry, opened), /Sharing changed/);
  const next = await loadSharing(dbFor(env, 'author'), 'author', day, ids);
  assert.deepEqual(next.selected, [keep]);
  await saveWithSharing(db, 'author', { ...revised, note: 'Corrected' }, next);
  assert.equal(await getGroupCheckIn(dbFor(env, 'reader'), drop, id), null);
  assert.equal((await getGroupCheckIn(dbFor(env, 'reader'), keep, id))?.note, 'Corrected');
  assert.deepEqual((await loadSharing(db, 'author', '2026-12-17', ids)).selected, []);
});

test('saving an edit to an entry with no group copies keeps it off the group feed', async () => {
  const db = dbFor(env, 'author');
  const group = await createGroup(db, { uid: 'author', name: 'author' }, { name: 'Other' });
  const day = '2026-12-17';
  const edit = { day, passages: [], note: 'My entry', photos: [{ base64: 'YQ==' }] };
  const initial = await loadSharing(db, 'author', day, [group.id]);
  await saveWithSharing(db, 'author', edit, initial);
  const reopened = await loadSharing(dbFor(env, 'author'), 'author', day, [group.id]);
  assert.deepEqual(reopened.selected, []);
  await saveWithSharing(db, 'author', { ...edit, note: 'A correction' }, reopened);
  assert.equal(await getGroupCheckIn(db, group.id, 'author_' + day), null);
  assert.equal((await getMyCheckIn(db, 'author', day))?.note, 'A correction');
});
