// Moves groups from the first build's data shape to the one the current rules and app expect.
//
// The first build kept a group's members in `memberIds` on the group document (twelve at most),
// the code each person joined with in `joins.{uid}`, and a shared `streak` field. The current
// rules check membership with groups/{gid}/members/{uid}. For each group this script:
//
//   - writes members/{uid} for every id in memberIds: name and sortName from users/{uid}; role
//     admin for the owner, member for everyone else; via created for the owner, code for people
//     in joins, friend for the rest; joinedAt from the group's createdAt, one millisecond apart
//     in memberIds order, so "whoever joined earliest" stays the same
//   - adds description '', photo null, joinMode 'open' and plan null where they are missing
//   - puts the group's name and join mode on groupCodes/{inviteCode}
//   - writes days/{day}.readers from the group's check-ins
//   - removes memberIds from readingWeeks documents
//   - gives chat messages reactions {} and photo null where missing (the rules need reactions)
//   - then, after the members are written, removes memberIds, joins and streak from the group
//
// Members already in the subcollection are left alone and every other step only adds what is
// missing, so a second run changes nothing. Check-ins keep their single `passage` field; the app
// reads it as a one-item `passages` list.
//
// It uses the Firebase Admin SDK, which is not an app dependency, so run it through npx from
// application/ (npx puts the package on PATH, and loadAdmin() below finds it there):
//
//   npx --yes -p firebase-admin@13 node scripts/migrate-members.mjs --project <id>          # dry run
//   npx --yes -p firebase-admin@13 node scripts/migrate-members.mjs --project <id> --write  # apply
//
// With FIRESTORE_EMULATOR_HOST set it talks to that emulator. Otherwise it needs a service
// account key in GOOGLE_APPLICATION_CREDENTIALS (docs/BACKEND.md).
import { createRequire } from 'node:module';
import { delimiter, dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const USAGE = 'Usage: node scripts/migrate-members.mjs --project <project-id> [--write]';

function parseArgs(argv) {
  const out = { project: null, write: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--write') out.write = true;
    else if (arg === '--project') out.project = argv[(i += 1)] ?? null;
    else if (arg.startsWith('--project=')) out.project = arg.slice('--project='.length);
    else if (arg === '--help' || arg === '-h') {
      console.log(USAGE);
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${arg}\n${USAGE}`);
      process.exit(2);
    }
  }
  if (!out.project) {
    console.error(`Name the Firebase project with --project.\n${USAGE}`);
    process.exit(2);
  }
  return out;
}

/** Finds firebase-admin next to this script, or in a node_modules/.bin folder that npx put on PATH. */
function loadAdmin() {
  const here = dirname(fileURLToPath(import.meta.url));
  const roots = [
    here,
    process.cwd(),
    ...(process.env.PATH ?? '')
      .split(delimiter)
      .filter((p) => p.endsWith(`node_modules${sep}.bin`))
      .map((p) => join(p, '..', '..')),
  ];
  for (const root of roots) {
    try {
      const req = createRequire(join(root, 'noop.js'));
      return { app: req('firebase-admin/app'), firestore: req('firebase-admin/firestore') };
    } catch {
      // Not installed here; try the next folder.
    }
  }
  console.error('firebase-admin was not found. Run this through npx:\n'
    + '  npx --yes -p firebase-admin@13 node scripts/migrate-members.mjs --project <id>');
  process.exit(2);
}

const isDay = (v) => typeof v === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(v);

/** Collects writes into batches of up to 400, or only counts them on a dry run. */
class Writer {
  constructor(db, write) {
    this.db = db;
    this.write = write;
    this.batch = null;
    this.pending = 0;
    this.count = 0;
  }

  async add(apply) {
    this.count += 1;
    if (!this.write) return;
    this.batch ??= this.db.batch();
    apply(this.batch);
    this.pending += 1;
    if (this.pending >= 400) await this.flush();
  }

  async flush() {
    if (this.batch && this.pending > 0) await this.batch.commit();
    this.batch = null;
    this.pending = 0;
  }
}

async function migrateGroup(db, admin, writer, snap, totals) {
  const { FieldValue, Timestamp } = admin.firestore;
  const gid = snap.id;
  const data = snap.data();
  const lines = [];
  const warn = (text) => {
    lines.push(`  ! ${text}`);
    totals.warnings += 1;
  };

  // 1. One members document per id in memberIds, written before anything is removed.
  const memberIds = Array.isArray(data.memberIds)
    ? [...new Set(data.memberIds.filter((id) => typeof id === 'string' && id))]
    : null;
  if (memberIds) {
    const existing = new Set((await snap.ref.collection('members').select().get()).docs.map((d) => d.id));
    const missing = memberIds.filter((uid) => !existing.has(uid));
    const profiles = missing.length ? await db.getAll(...missing.map((uid) => db.doc(`users/${uid}`))) : [];
    const joins = data.joins && typeof data.joins === 'object' ? data.joins : {};
    const base = data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now();
    for (const profile of profiles) {
      const uid = profile.id;
      const name = profile.exists ? profile.get('name') : null;
      if (typeof name !== 'string' || !name.trim()) {
        warn(`members/${uid} skipped: users/${uid} has no profile (a deleted account)`);
        totals.skipped += 1;
        continue;
      }
      const owner = uid === data.ownerId;
      const joined = joins[uid];
      const member = {
        uid,
        name,
        sortName: name.trim().toLowerCase(),
        role: owner ? 'admin' : 'member',
        via: owner ? 'created' : uid in joins ? 'code' : 'friend',
        joinedAt: joined instanceof Timestamp ? joined : Timestamp.fromMillis(base + memberIds.indexOf(uid)),
      };
      lines.push(`  + members/${uid} ${JSON.stringify(name)} (${member.role}, via ${member.via})`);
      totals.members += 1;
      await writer.add((b) => b.set(snap.ref.collection('members').doc(uid), member));
    }
    // The group must not lose its member list until the copies are stored.
    await writer.flush();
  }

  // 2. The invite code's preview: the group's name and join mode.
  const joinMode = data.joinMode === 'approval' ? 'approval' : 'open';
  const name = typeof data.name === 'string' ? data.name : 'Group';
  if (typeof data.inviteCode === 'string' && data.inviteCode) {
    const codeRef = db.doc(`groupCodes/${data.inviteCode}`);
    const code = await codeRef.get();
    if (!code.exists) {
      lines.push(`  + groupCodes/${data.inviteCode} (was missing)`);
      totals.codes += 1;
      await writer.add((b) => b.set(codeRef, { groupId: gid, name, joinMode }));
    } else if (code.get('groupId') !== gid) {
      warn(`groupCodes/${data.inviteCode} belongs to group ${code.get('groupId')}; left alone`);
    } else if (code.get('name') !== name || code.get('joinMode') !== joinMode) {
      lines.push(`  ~ groupCodes/${data.inviteCode}: name, joinMode ${joinMode}`);
      totals.codes += 1;
      await writer.add((b) => b.update(codeRef, { name, joinMode }));
    }
  } else {
    warn('the group has no invite code');
  }

  // 3. Reader marks for every day anyone checked in.
  const wanted = new Map();
  for (const c of (await snap.ref.collection('checkins').select('uid', 'day').get()).docs) {
    const uid = c.get('uid');
    const day = c.get('day');
    if (typeof uid !== 'string' || !uid || !isDay(day)) continue;
    if (!wanted.has(day)) wanted.set(day, new Set());
    wanted.get(day).add(uid);
  }
  const have = new Map();
  for (const d of (await snap.ref.collection('days').get()).docs) {
    const readers = d.get('readers');
    have.set(d.id, new Set(readers && typeof readers === 'object' ? Object.keys(readers) : []));
  }
  let dayDocs = 0;
  let marks = 0;
  for (const [day, uids] of [...wanted].sort(([a], [b]) => a.localeCompare(b))) {
    const add = [...uids].filter((uid) => !have.get(day)?.has(uid));
    if (add.length === 0) continue;
    dayDocs += 1;
    marks += add.length;
    const readers = Object.fromEntries(add.map((uid) => [uid, true]));
    await writer.add((b) => b.set(snap.ref.collection('days').doc(day), { readers }, { merge: true }));
  }
  if (dayDocs) {
    lines.push(`  + days: ${marks} reader marks on ${dayDocs} days`);
    totals.days += dayDocs;
  }

  // 4. Weekly goals no longer carry a member list; the rules allow only days and stake.
  for (const w of (await snap.ref.collection('readingWeeks').get()).docs) {
    if (w.get('memberIds') === undefined) continue;
    lines.push(`  ~ readingWeeks/${w.id}: remove memberIds`);
    totals.weeks += 1;
    await writer.add((b) => b.update(w.ref, { memberIds: FieldValue.delete() }));
  }

  // 5. Chat messages from the first build have no reactions map, which reacting needs.
  let messages = 0;
  for (const m of (await snap.ref.collection('messages').select('reactions', 'photo').get()).docs) {
    const fix = {};
    if (m.get('reactions') === undefined) fix.reactions = {};
    if (m.get('photo') === undefined) fix.photo = null;
    if (Object.keys(fix).length === 0) continue;
    messages += 1;
    await writer.add((b) => b.update(m.ref, fix));
  }
  if (messages) {
    lines.push(`  ~ messages: ${messages} get reactions {} and photo null`);
    totals.messages += messages;
  }

  // 6. The group document: new fields in, old ones out. Last, so the copy above is done.
  const fields = {};
  if (typeof data.description !== 'string') fields.description = '';
  if (data.photo === undefined) fields.photo = null;
  if (data.joinMode !== 'open' && data.joinMode !== 'approval') fields.joinMode = 'open';
  if (data.plan === undefined) fields.plan = null;
  const added = Object.keys(fields);
  const removed = ['memberIds', 'joins', 'streak'].filter((key) => data[key] !== undefined);
  for (const key of removed) fields[key] = FieldValue.delete();
  if (added.length || removed.length) {
    const parts = [];
    if (added.length) parts.push(`add ${added.join(', ')}`);
    if (removed.length) parts.push(`remove ${removed.join(', ')}`);
    lines.push(`  ~ group: ${parts.join('; ')}`);
    totals.groupDocs += 1;
    await writer.add((b) => b.update(snap.ref, fields));
  }
  await writer.flush();
  return lines;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const admin = loadAdmin();
  const emulator = process.env.FIRESTORE_EMULATOR_HOST;
  const app = admin.app.initializeApp({ projectId: args.project });
  const db = admin.firestore.getFirestore(app);
  console.log(`Project ${args.project}${emulator ? ` on the emulator at ${emulator}` : ''}.`);
  console.log(args.write ? 'Writing changes.' : 'Dry run: nothing is written. Add --write to apply.');

  const writer = new Writer(db, args.write);
  const totals = { groups: 0, changed: 0, members: 0, skipped: 0, codes: 0, days: 0, weeks: 0, messages: 0, groupDocs: 0, warnings: 0 };
  const groups = await db.collection('groups').get();
  for (const snap of groups.docs) {
    totals.groups += 1;
    const lines = await migrateGroup(db, admin, writer, snap, totals);
    const label = `groups/${snap.id} ${JSON.stringify(snap.get('name') ?? '')}`;
    if (lines.length === 0) {
      console.log(`${label}: up to date`);
    } else {
      totals.changed += 1;
      console.log(`${label}:\n${lines.join('\n')}`);
    }
  }
  await writer.flush();

  console.log(
    `\n${totals.groups} groups, ${totals.changed} to change. `
    + `${totals.members} members, ${totals.days} day documents, ${totals.codes} codes, `
    + `${totals.weeks} weekly goals, ${totals.messages} messages, ${totals.groupDocs} group documents. `
    + `${totals.skipped} members skipped, ${totals.warnings} warnings.`,
  );
  console.log(args.write ? `${writer.count} document writes made.` : `${writer.count} document writes would be made.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
