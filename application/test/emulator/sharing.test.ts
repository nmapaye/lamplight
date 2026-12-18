import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { collection, doc, getDocsFromServer, getDocFromServer } from 'firebase/firestore';
import { createGroup, joinGroupByCode } from '../../src/backend/groups.ts';
import { createProfile } from '../../src/backend/profiles.ts';
import { addComment, applySharingChoices, getCheckInPhotos, getGroupCheckIn, getMyCheckIn, loadSharing, pendingSharingChoices, readPhotosForEdit, saveWithAllGroups, saveWithSharing } from '../../src/backend/checkins.ts';
import { dbFor, startEnv } from './env.ts';

let env: Awaited<ReturnType<typeof startEnv>>;
before(async () => {
  env = await startEnv('demo-wellspring-sharing');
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

test('a stale group does not block saving to a readable group or the personal record', async () => {
  const db = dbFor(env, 'author');
  const reader = dbFor(env, 'reader');
  const denied = await createGroup(reader, { uid: 'reader', name: 'reader' }, { name: 'Private' });
  const keep = await createGroup(db, { uid: 'author', name: 'author' }, { name: 'Mine' });
  const day = '2026-12-15';
  const entry = { day, passages: [], note: 'Still here', photos: [] };
  const roster = [denied.id, keep.id];
  const loaded = await loadSharing(db, 'author', day, roster);
  assert.deepEqual(loaded.unavailable, [denied.id]);
  assert.deepEqual(loaded.ids, [keep.id]);
  const requested = applySharingChoices(loaded, new Map(roster.map(id => [id, true])));
  assert.deepEqual(requested.selected, [keep.id]);
  await assert.rejects(saveWithSharing(db, 'author', entry, { ...loaded, selected: roster }), /Sharing changed/);
  assert.deepEqual((await saveWithSharing(db, 'author', entry, requested)).missed, []);
  assert.equal((await getMyCheckIn(db, 'author', day))?.note, entry.note);
  assert.equal((await getGroupCheckIn(db, keep.id, 'author_' + day))?.note, entry.note);
  assert.equal(await getGroupCheckIn(reader, denied.id, 'author_' + day), null);
  const personal = await loadSharing(db, 'author', day, [denied.id]);
  await saveWithSharing(db, 'author', { ...entry, note: 'Personal' }, personal);
  assert.equal((await getMyCheckIn(db, 'author', day))?.note, 'Personal');
});

test('an audience refresh keeps explicit additions and exclusions, and respects other current copies', () => {
  const current = { ids: ['a', 'b', 'c', 'd'], previous: ['a', 'c'], selected: ['a', 'c'], unavailable: ['e'] };
  const choices = new Map([['a', false], ['b', true], ['e', true]]);
  const retry = applySharingChoices(current, choices);
  assert.deepEqual(retry.selected, ['b', 'c']);
  assert.deepEqual(retry.previous, ['a', 'c']);
});

test('a roster refresh cannot turn a removed group back on after a switch or a successful share', () => {
  const open = { ids: ['a', 'b', 'c'], previous: ['a'], selected: ['a'], unavailable: [] };
  const choices = new Map([['a', true], ['b', true], ['c', false]]);
  const pending = pendingSharingChoices(open, choices);
  assert.deepEqual([...pending], [['b', true], ['c', false]]);
  const observed = pendingSharingChoices({ ...open, previous: ['b'] }, pending);
  const refreshed = { ...open, previous: ['c'], selected: ['c'] };
  assert.deepEqual(applySharingChoices(refreshed, observed).selected, []);
});

test('an edit in flight cannot restore a group copy removed by a second editor', async () => {
  const editing = dbFor(env, 'author');
  const removing = dbFor(env, 'author');
  const reader = dbFor(env, 'reader');
  const group = await createGroup(reader, { uid: 'reader', name: 'reader' }, { name: 'Concurrent', joinMode: 'open' });
  await joinGroupByCode(editing, { uid: 'author', name: 'author' }, group.inviteCode);
  const ids = [group.id];
  const day = '2026-12-14';
  const entry = { day, passages: [], note: 'Original', photos: [{ base64: 'YQ==' }] };
  const initial = await loadSharing(editing, 'author', day, ids);
  await saveWithSharing(editing, 'author', entry, { ...initial, selected: ids });
  const earlier = await loadSharing(editing, 'author', day, ids);
  const later = await loadSharing(removing, 'author', day, ids);
  const id = 'author_' + day;
  const exists = () => getGroupCheckIn(reader, group.id, id);
  assert.deepEqual(earlier.previous, ids);
  const stale = { ...entry, note: 'Stale edit', photos: [{ base64: 'Yg==' }, { base64: 'Yw==' }] };
  // The first editor has checked the audience and saved its personal copy. Finish the
  // second editor's confirmed removal before allowing the first group write to proceed.
  const conflict = await saveWithSharing(editing, 'author', stale, earlier, async () => {
    const result = await saveWithSharing(removing, 'author', entry, { ...later, selected: [] });
    assert.deepEqual(result.missed, []);
    assert.equal(await exists(), null);
  });
  assert.equal(await exists(), null);
  await env.withSecurityRulesDisabled(async ctx => {
    const ref = doc(ctx.firestore(), 'groups', group.id, 'checkins', id);
    assert.equal((await getDocsFromServer(collection(ref, 'photos'))).size, 0);
    const mark = await getDocFromServer(doc(ctx.firestore(), 'groups', group.id, 'days', day));
    assert.equal(mark.data()?.readers?.author, undefined);
  });
  assert.equal(conflict.sharingChanged, true);
  assert.deepEqual(conflict.missed, ids);
  const fresh = await loadSharing(editing, 'author', day, ids);
  assert.deepEqual(fresh.selected, []);
  await saveWithSharing(editing, 'author', entry, fresh);
  assert.equal(await exists(), null);
  await saveWithSharing(editing, 'author', entry, { ...fresh, selected: ids });
  assert.equal((await exists())?.note, 'Original');
});

test('a new share in flight cannot overwrite a copy another editor just created', async () => {
  const first = dbFor(env, 'author');
  const second = dbFor(env, 'author');
  const group = await createGroup(first, { uid: 'author', name: 'author' }, { name: 'Simultaneous' });
  const ids = [group.id];
  const day = '2026-12-13';
  const input = { day, passages: [], note: 'Earlier', photos: [{ base64: 'YQ==' }] };
  const share = { ...await loadSharing(first, 'author', day, ids), selected: ids };
  const other = { ...await loadSharing(second, 'author', day, ids), selected: ids };
  const conflict = await saveWithSharing(first, 'author', input, share, async () => {
    const latest = { ...input, note: 'Later', photos: [{ base64: 'Yg==' }] };
    assert.deepEqual((await saveWithSharing(second, 'author', latest, other)).missed, []);
  });
  assert.equal(conflict.sharingChanged, true);
  assert.deepEqual(conflict.missed, ids);
  const fresh = dbFor(env, 'author');
  const kept = (await getGroupCheckIn(fresh, group.id, 'author_' + day))!;
  assert.equal(kept.note, 'Later');
  assert.deepEqual(await getCheckInPhotos(fresh, kept), ['Yg==']);
});

test('Camera Add refuses unseen photos from a second device before sharing or removing copies', async () => {
  const camera = dbFor(env, 'author');
  const other = dbFor(env, 'author');
  const group = await createGroup(camera, { uid: 'author', name: 'author' }, { name: 'Camera' });
  const day = '2026-12-12';
  const note = { day, passages: [], note: 'Original', photos: [] };
  const initial = await loadSharing(camera, 'author', day, [group.id]);
  await saveWithSharing(camera, 'author', note, initial);
  const addingTo = (await getMyCheckIn(camera, 'author', day))!;
  const selected = { ...initial, selected: [group.id] };
  const capture = { ...note, photos: [{ base64: 'YQ==' }], addingTo };
  const remote = { ...note, photos: ['Yg==', 'Yw==', 'ZA=='].map(base64 => ({ base64 })) };
  await saveWithSharing(other, 'author', remote, initial);
  await assert.rejects(saveWithSharing(camera, 'author', capture, selected), { code: 'entry-changed' });
  const fresh = dbFor(env, 'author');
  assert.equal(await getGroupCheckIn(fresh, group.id, 'author_' + day), null);
  const latest = (await getMyCheckIn(fresh, 'author', day))!;
  assert.deepEqual(await getCheckInPhotos(fresh, latest), ['Yg==', 'Yw==', 'ZA==']);
  // A matching count alone must not authorize a changed photo set.
  await saveWithSharing(other, 'author', { ...note, photos: [{ base64: 'ZQ==' }, ...remote.photos.slice(1)] }, initial);
  await assert.rejects(saveWithSharing(camera, 'author', { ...capture, addingTo: latest }, selected), { code: 'entry-changed' });
  assert.equal(await getGroupCheckIn(fresh, group.id, 'author_' + day), null);
  await saveWithSharing(other, 'author', note, initial);
  const reopened = (await getMyCheckIn(fresh, 'author', day))!;
  const result = await saveWithSharing(fresh, 'author', { ...capture, addingTo: reopened }, selected);
  assert.deepEqual(result.missed, []);
  const posted = (await getGroupCheckIn(fresh, group.id, 'author_' + day))!;
  assert.deepEqual(await getCheckInPhotos(fresh, posted), ['YQ==']);
  const shared = await loadSharing(fresh, 'author', day, [group.id]);
  await assert.rejects(saveWithSharing(camera, 'author', capture, { ...shared, selected: [] }), { code: 'entry-changed' });
  assert.ok(await getGroupCheckIn(fresh, group.id, 'author_' + day));
});

test('replacing one photo on another device invalidates both an old preview and stale retained bytes', async () => {
  const db = dbFor(env, 'author');
  const other = dbFor(env, 'author');
  const reader = dbFor(env, 'reader');
  const group = await createGroup(reader, { uid: 'reader', name: 'reader' }, { name: 'Photo versions', joinMode: 'open' });
  await joinGroupByCode(db, { uid: 'author', name: 'author' }, group.inviteCode);
  const day = '2026-12-11';
  const entry = { day, passages: [], note: 'Test', photos: [{ base64: 'YQ==' }] };
  const initial = await loadSharing(db, 'author', day, [group.id]);
  await saveWithSharing(db, 'author', entry, initial);
  const first = (await getMyCheckIn(db, 'author', day))!;
  assert.deepEqual(await readPhotosForEdit(db, 'author', first), ['YQ==']);
  await saveWithSharing(other, 'author', { ...entry, photos: [{ base64: 'Yg==' }] }, initial);
  await assert.rejects(readPhotosForEdit(db, 'author', first), { code: 'entry-changed' });
  const share = { ...initial, selected: [group.id] };
  const old = { ...entry, photos: [{ slot: 0, base64: 'YQ==' }] };
  await assert.rejects(saveWithSharing(db, 'author', old, share), { code: 'entry-changed' });
  assert.equal(await getGroupCheckIn(reader, group.id, 'author_' + day), null);
  const fresh = (await getMyCheckIn(db, 'author', day))!;
  const current = await readPhotosForEdit(db, 'author', fresh);
  assert.deepEqual(current, ['Yg==']);
  const result = await saveWithSharing(db, 'author', { ...entry, photos: [{ slot: 0, base64: current[0] }] }, share);
  assert.deepEqual(result.missed, []);
  const copy = (await getGroupCheckIn(reader, group.id, 'author_' + day))!;
  assert.deepEqual(await getCheckInPhotos(reader, copy), current);
});

test('a replacement during group delivery stops old photos, retries and stale removals', async () => {
  const db = dbFor(env, 'author');
  const other = dbFor(env, 'author');
  const group = await createGroup(db, { uid: 'author', name: 'author' }, { name: 'In flight' });
  const day = '2026-12-10';
  const entry = { day, passages: [], note: 'Test', photos: [{ base64: 'YQ==' }] };
  const initial = await loadSharing(db, 'author', day, [group.id]);
  const share = { ...initial, selected: [group.id] };
  const updated = { ...entry, photos: [{ base64: 'Yg==' }] };
  const result = await saveWithSharing(db, 'author', entry, share, async () => {
    await saveWithSharing(other, 'author', updated, initial);
  });
  assert.deepEqual(result.missed, [group.id]);
  assert.equal(result.sharingChanged, true);
  const copy = () => getGroupCheckIn(db, group.id, 'author_' + day);
  assert.equal(await copy(), null);
  const retry = { ...entry, photos: [{ slot: 0, base64: 'YQ==' }] };
  await assert.rejects(saveWithSharing(db, 'author', retry, share), { code: 'entry-changed' });
  assert.equal(await copy(), null);
  await saveWithSharing(other, 'author', updated, share);
  const remove = { ...initial, previous: [group.id] };
  await assert.rejects(saveWithSharing(db, 'author', retry, remove), { code: 'entry-changed' });
  assert.deepEqual(await getCheckInPhotos(db, (await copy())!), ['Yg==']);
});

test('a quiet time goes to every group you’re in, and an edit adds it where it’s missing', async () => {
  const db = dbFor(env, 'everywhere');
  await createProfile(db, 'everywhere', 'everywhere');
  const me = { uid: 'everywhere', name: 'everywhere' };
  const day = '2026-12-18';
  const copy = (gid: string) => getGroupCheckIn(db, gid, `everywhere_${day}`);
  const first = await createGroup(db, me, { name: 'First', joinMode: 'open' });
  const second = await createGroup(db, me, { name: 'Second', joinMode: 'open' });
  const entry = { day, passages: [{ book: 'John', from: 1, to: 1 }], note: 'One', photos: [{ base64: 'YQ==' }] };
  assert.deepEqual((await saveWithAllGroups(db, 'everywhere', entry)).missed, []);
  assert.equal((await copy(first.id))?.note, 'One');
  assert.equal((await copy(second.id))?.note, 'One');
  // A group joined since then gets it with the next edit, photos and all.
  const third = await createGroup(db, me, { name: 'Third', joinMode: 'open' });
  assert.equal(await copy(third.id), null);
  assert.deepEqual((await saveWithAllGroups(db, 'everywhere', { ...entry, note: 'Two', photos: [{ base64: 'YQ==', slot: 0 }] })).missed, []);
  for (const { id } of [first, second, third]) assert.equal((await copy(id))?.note, 'Two');
  const added = await copy(third.id);
  assert.ok(added);
  assert.deepEqual(await getCheckInPhotos(db, added), ['YQ==']);
});
