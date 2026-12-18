// Groups have no size limit. Membership lives in groups/{gid}/members/{uid}, one document per
// person, so a group can grow without any single document filling up. Your own groups are found
// with a collection-group query on members where uid is you.
import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  documentId,
  getCountFromServer,
  getDoc,
  getDocs,
  getDocFromServer,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type DocumentSnapshot,
  type Firestore,
  type Unsubscribe,
  type WriteBatch,
} from 'firebase/firestore';
import { generateCode, isValidCode, normalizeCode } from '../domain/codes.ts';
import { addDays, type DayKey } from '../domain/dates.ts';
import { cleanDescription, cleanGroupName, type Role } from '../domain/groups.ts';
import type { Passage } from '../domain/passages.ts';
import { cleanPlan, type Plan } from '../domain/plans.ts';
import { MEMBERSHIP_HISTORY } from './membership.ts';
import { AppError, LIMITS, isPermissionError, refuseBlockedLanguage, type Group, type JoinMode, type JoinRequest, type Member } from './types.ts';

export const MAX_WEEKLY_STAKE_LENGTH = 120;

type ReadingTarget = { days: number; stake: string };

export type ReadingGoal = ReadingTarget;

export function watchReadingGoal(
  db: Firestore,
  groupId: string,
  weekStart: DayKey,
  onChange: (goal: ReadingGoal | null) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  let current: ReadingGoal | null | undefined;
  let legacy: ReadingGoal | null | undefined;
  const publish = () => {
    if (current !== undefined && (current || legacy !== undefined)) onChange(current ?? legacy ?? null);
  };
  const listen = (day: DayKey, set: (goal: ReadingGoal | null) => void) =>
    onSnapshot(doc(db, 'groups', groupId, 'readingWeeks', day), (snapshot) => {
      const data = snapshot.data();
      set(data ? { days: data.days, stake: data.stake } : null);
      publish();
    }, onError);
  const stopCurrent = listen(weekStart, (goal) => { current = goal; });
  const stopLegacy = listen(addDays(weekStart, 1), (goal) => { legacy = goal; });
  return () => { stopCurrent(); stopLegacy(); };
}

export async function saveReadingGoal(db: Firestore, groupId: string, weekStart: DayKey, goal: ReadingTarget) {
  if (!Number.isInteger(goal.days) || goal.days < 1 || goal.days > 7) {
    throw new AppError('Choose a goal between 1 and 7 days.');
  }
  refuseBlockedLanguage(goal.stake);
  await setDoc(doc(db, 'groups', groupId, 'readingWeeks', weekStart), {
    days: goal.days,
    stake: goal.stake.trim().slice(0, MAX_WEEKLY_STAKE_LENGTH),
  });
}

export function toGroup(id: string, data: Record<string, unknown>): Group {
  return {
    id,
    name: String(data.name ?? 'Group'),
    description: typeof data.description === 'string' ? data.description : '',
    photo: typeof data.photo === 'string' ? data.photo : null,
    ownerId: String(data.ownerId ?? ''),
    inviteCode: String(data.inviteCode ?? ''),
    joinMode: data.joinMode === 'approval' ? 'approval' : 'open',
    plan: (data.plan as Plan | null) ?? null,
    weekPassage: (data.weekPassage as Group['weekPassage']) ?? null,
    createdAt: (data.createdAt as Group['createdAt']) ?? null,
  };
}

/** Sets the passage the group reads this week (the week starting `week`), or clears it. Admins only. */
export async function setWeekPassage(db: Firestore, groupId: string, week: DayKey, passage: Passage | null): Promise<void> {
  const clean = passage ? { book: passage.book, from: passage.from, to: passage.to, ...(passage.verses ? { verses: passage.verses } : {}) } : null;
  await updateDoc(doc(db, 'groups', groupId), { weekPassage: clean ? { week, passage: clean } : null });
}

export function toMember(uid: string, data: Record<string, unknown>): Member {
  return {
    uid,
    name: String(data.name ?? 'Someone'),
    role: data.role === 'admin' ? 'admin' : 'member',
    via: (['created', 'code', 'friend', 'request'] as const).find((v) => v === data.via) ?? 'code',
    joinedAt: (data.joinedAt as Member['joinedAt']) ?? null,
  };
}

/** Lower-cased name, for sorting and searching member lists. */
export function sortName(name: string): string {
  return name.trim().toLowerCase();
}

function memberDoc(name: string, role: Role, via: Member['via'], extra: Record<string, unknown> = {}) {
  return { name, sortName: sortName(name), role, via, joinedAt: serverTimestamp(), ...extra };
}

/** Creates a group with you as owner and first member, and claims its invite code. */
export async function createGroup(
  db: Firestore,
  me: { uid: string; name: string },
  input: { name: string; description?: string; joinMode?: JoinMode },
  random = Math.random,
): Promise<Group> {
  const name = cleanGroupName(input.name);
  if (!name) throw new AppError('Give the group a name.');
  const description = cleanDescription(input.description ?? '');
  refuseBlockedLanguage(name, description);
  const joinMode: JoinMode = input.joinMode ?? 'open';
  const ref = doc(collection(db, 'groups'));
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const code = generateCode(random);
    const made = await runTransaction(db, async (tx) => {
      const codeRef = doc(db, 'groupCodes', code);
      if ((await tx.get(codeRef)).exists()) return false;
      tx.set(ref, { name, description, photo: null, ownerId: me.uid, inviteCode: code, joinMode, plan: null, createdAt: serverTimestamp() });
      tx.set(doc(ref, 'members', me.uid), { uid: me.uid, ...memberDoc(me.name, 'admin', 'created') });
      tx.set(codeRef, { groupId: ref.id, name, joinMode });
      return true;
    });
    if (made) return { id: ref.id, name, description, photo: null, ownerId: me.uid, inviteCode: code, joinMode, plan: null, weekPassage: null };
  }
  throw new AppError('Could not make an invite code for the group. Try again.');
}

export type CodeInfo = { groupId: string; name: string; joinMode: JoinMode };

export async function lookupGroupCode(db: Firestore, rawCode: string): Promise<CodeInfo | null> {
  const code = normalizeCode(rawCode);
  if (!isValidCode(code)) return null;
  const snap = await getDoc(doc(db, 'groupCodes', code));
  if (!snap.exists()) return null;
  const d = snap.data();
  return { groupId: String(d.groupId), name: String(d.name ?? 'a group'), joinMode: d.joinMode === 'approval' ? 'approval' : 'open' };
}

export type JoinResult = { groupId: string; name: string; outcome: 'joined' | 'requested' | 'already' };

/**
 * Uses an invite code. In an open group you join straight away; in a group that approves new
 * members, this sends a request that an admin accepts.
 */
export async function joinGroupByCode(db: Firestore, me: { uid: string; name: string }, rawCode: string): Promise<JoinResult> {
  const code = normalizeCode(rawCode);
  if (!isValidCode(code)) throw new AppError('Group codes are 6 letters and numbers.', 'invalid');
  const info = await lookupGroupCode(db, code);
  if (!info) throw new AppError('No group has that code. Ask for a new one.', 'not-found');
  const mine = doc(db, 'groups', info.groupId, 'members', me.uid);
  try {
    if ((await getDoc(mine)).exists()) return { ...info, outcome: 'already' };
  } catch (e) {
    if (!isPermissionError(e)) throw e;
  }
  try {
    if (info.joinMode === 'approval') {
      await setDoc(doc(db, 'groups', info.groupId, 'requests', me.uid), {
        uid: me.uid,
        name: me.name,
        code,
        createdAt: serverTimestamp(),
      });
      return { ...info, outcome: 'requested' };
    }
    await setDoc(mine, { uid: me.uid, ...memberDoc(me.name, 'member', 'code', { code }) });
    return { ...info, outcome: 'joined' };
  } catch (e) {
    if (isPermissionError(e)) throw new AppError('That code has changed. Ask a member for the new one.', 'stale');
    throw e;
  }
}

/** Whether you have a request waiting in a group, for showing "Requested" instead of "Join". */
export async function hasPendingRequest(db: Firestore, me: string, groupId: string): Promise<boolean> {
  try {
    return (await getDoc(doc(db, 'groups', groupId, 'requests', me))).exists();
  } catch {
    return false;
  }
}

export async function cancelRequest(db: Firestore, me: string, groupId: string): Promise<void> {
  await deleteDoc(doc(db, 'groups', groupId, 'requests', me));
}

export function watchRequests(db: Firestore, groupId: string, onChange: (items: JoinRequest[]) => void, onError?: (e: Error) => void): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'groups', groupId, 'requests'), orderBy('createdAt', 'asc')),
    (snap) => onChange(snap.docs.map((d) => ({ uid: d.id, name: String(d.data().name ?? 'Someone'), createdAt: d.data().createdAt ?? null }))),
    onError,
  );
}

export async function approveRequest(db: Firestore, groupId: string, request: JoinRequest): Promise<void> {
  // Member names follow profiles, so use the current one in case they renamed since asking.
  const profile = await getDoc(doc(db, 'users', request.uid));
  const name = profile.exists() ? String(profile.data().name ?? request.name) : request.name;
  const batch = writeBatch(db);
  batch.set(doc(db, 'groups', groupId, 'members', request.uid), { uid: request.uid, ...memberDoc(name, 'member', 'request') });
  batch.delete(doc(db, 'groups', groupId, 'requests', request.uid));
  await batch.commit();
}

export async function declineRequest(db: Firestore, groupId: string, uid: string): Promise<void> {
  await deleteDoc(doc(db, 'groups', groupId, 'requests', uid));
}

/**
 * Adds friends to a group. The rules check each one is your friend and that the name on their
 * place is their profile's, so the name is read from the profile here. Returns who was added.
 */
export async function addMembers(
  db: Firestore,
  groupId: string,
  friends: readonly { uid: string }[],
): Promise<{ added: string[]; failed: string[] }> {
  const added: string[] = [];
  const failed: string[] = [];
  for (const f of friends) {
    const ref = doc(db, 'groups', groupId, 'members', f.uid);
    try {
      // The current name, in case they renamed since their profile last loaded on this phone.
      const profile = await getDoc(doc(db, 'users', f.uid));
      if (!profile.exists()) {
        failed.push(f.uid);
        continue;
      }
      const name = String(profile.data().name ?? '');
      await setDoc(ref, { uid: f.uid, ...memberDoc(name, 'member', 'friend') });
      added.push(f.uid);
    } catch (e) {
      if (!isPermissionError(e)) throw e;
      failed.push(f.uid);
    }
  }
  return { added, failed };
}

/**
 * Who takes over when the owner leaves: an admin first, else whoever joined earliest. Asks the
 * server: offline, the phone only knows some of the members, and no one found means the group is
 * deleted.
 */
export async function nextOwner(db: Firestore, groupId: string, owner: string): Promise<string | null> {
  const members = collection(db, 'groups', groupId, 'members');
  const admins = await getDocsFromServer(query(members, where('role', '==', 'admin'), limit(5)));
  const admin = admins.docs.find((d) => d.id !== owner);
  if (admin) return admin.id;
  const earliest = await getDocsFromServer(query(members, orderBy('joinedAt', 'asc'), limit(2)));
  return earliest.docs.find((d) => d.id !== owner)?.id ?? null;
}

/**
 * Archives the dates in the same commit that removes a place from the current roster. Legacy
 * places get a random id first; the id is immutable and each period can only be archived once.
 */
async function archiveDeparture(db: Firestore, batch: WriteBatch, groupId: string, uid: string): Promise<void> {
  const member = doc(db, 'groups', groupId, 'members', uid);
  const history = collection(db, 'groups', groupId, MEMBERSHIP_HISTORY);
  const candidate = doc(history).id;
  const period = await runTransaction(db, async (tx) => {
    const existing = (await tx.get(member)).data();
    if (!existing) return null;
    const key = typeof existing.departureKey === 'string' ? existing.departureKey : candidate;
    if (!existing.departureKey) tx.update(member, { departureKey: key });
    return { key, joinedAt: existing.joinedAt ?? null };
  });
  if (!period) return;
  batch.set(doc(history, period.key), { uid, joinedAt: period.joinedAt, leftAt: serverTimestamp() });
  batch.delete(member);
}

/** Leaves a group. An owner hands it to the next owner; the last member deletes it. */
export async function leaveGroup(db: Firestore, me: string, group: Group): Promise<void> {
  if (group.ownerId !== me) {
    await removeMember(db, group.id, me);
    return;
  }
  const heir = await nextOwner(db, group.id, me);
  if (!heir) {
    await deleteGroup(db, me, group);
    return;
  }
  const batch = writeBatch(db);
  batch.update(doc(db, 'groups', group.id), { ownerId: heir });
  batch.update(doc(db, 'groups', group.id, 'members', heir), { role: 'admin' });
  await archiveDeparture(db, batch, group.id, me);
  await batch.commit();
}

export async function transferOwnership(db: Firestore, group: Group, to: string): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'groups', group.id), { ownerId: to });
  batch.update(doc(db, 'groups', group.id, 'members', to), { role: 'admin' });
  await batch.commit();
}

export async function setRole(db: Firestore, groupId: string, uid: string, role: Role): Promise<void> {
  await updateDoc(doc(db, 'groups', groupId, 'members', uid), { role });
}

export async function removeMember(db: Firestore, groupId: string, uid: string): Promise<void> {
  const batch = writeBatch(db);
  await archiveDeparture(db, batch, groupId, uid);
  await batch.commit();
}

/** Changes the group's details. Admins only. The code's preview follows the name and join mode. */
export async function updateGroup(
  db: Firestore,
  group: Group,
  changes: Partial<Pick<Group, 'name' | 'description' | 'photo' | 'joinMode' | 'plan'>>,
): Promise<void> {
  const next: Record<string, unknown> = {};
  if (changes.name !== undefined) {
    const name = cleanGroupName(changes.name);
    if (!name) throw new AppError('Give the group a name.');
    next.name = name;
  }
  if (changes.description !== undefined) next.description = cleanDescription(changes.description);
  if (changes.photo !== undefined) {
    if (changes.photo && changes.photo.length > LIMITS.avatar) throw new AppError('That picture is too large. Try another.');
    next.photo = changes.photo;
  }
  if (changes.joinMode !== undefined) next.joinMode = changes.joinMode;
  if (changes.plan !== undefined) {
    const plan = changes.plan ? cleanPlan(changes.plan) : null;
    if (changes.plan && !plan) throw new AppError('That plan has a book Wellspring doesn’t know.');
    next.plan = plan;
  }
  if (Object.keys(next).length === 0) return;
  refuseBlockedLanguage(next.name as string | undefined, next.description as string | undefined);
  const batch = writeBatch(db);
  batch.update(doc(db, 'groups', group.id), next);
  if (next.name !== undefined || next.joinMode !== undefined) {
    batch.update(doc(db, 'groupCodes', group.inviteCode), {
      name: next.name ?? group.name,
      joinMode: next.joinMode ?? group.joinMode,
    });
  }
  await batch.commit();
}

/** Swaps the invite code, so the old one stops working. Admins only. */
export async function newInviteCode(db: Firestore, group: Group, random = Math.random): Promise<string> {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const code = generateCode(random);
    const ok = await runTransaction(db, async (tx) => {
      const codeRef = doc(db, 'groupCodes', code);
      if ((await tx.get(codeRef)).exists()) return false;
      tx.update(doc(db, 'groups', group.id), { inviteCode: code });
      tx.set(codeRef, { groupId: group.id, name: group.name, joinMode: group.joinMode });
      tx.delete(doc(db, 'groupCodes', group.inviteCode));
      return true;
    });
    if (ok) return code;
  }
  throw new AppError('Could not make a new code. Try again.');
}

/**
 * Deletes a group. Other members' places are removed first, a few hundred at a time, then the
 * owner's own place, the code and the group itself. It reads from the server, so a dropped
 * connection stops it instead of looking like nothing is left.
 */
async function deleteEvery(db: Firestore, path: string[]): Promise<void> {
  const ref = collection(db, path[0], ...path.slice(1));
  for (;;) {
    const page = await getDocsFromServer(query(ref, limit(400)));
    if (page.empty) return;
    const batch = writeBatch(db);
    page.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
}

export async function deleteGroup(db: Firestore, me: string, group: Group): Promise<void> {
  const g = ['groups', group.id];
  // Everything the group wrote goes first, while you still hold your place as an admin.
  for (;;) {
    const page = await getDocsFromServer(query(collection(db, 'groups', group.id, 'checkins'), limit(200)));
    if (page.empty) break;
    for (const c of page.docs) {
      if (Number(c.data().commentCount ?? 0) > 0) await deleteEvery(db, [...g, 'checkins', c.id, 'comments']);
      // Photos still on the server, deleted by id: nobody can list them past their days.
      if (c.data().photosPostedAt) {
        const photos = writeBatch(db);
        for (let i = 0; i < Math.min(Number(c.data().photoCount ?? 0), LIMITS.photos); i += 1) photos.delete(doc(c.ref, 'photos', String(i)));
        await photos.commit();
      }
    }
    const batch = writeBatch(db);
    page.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  for (const sub of ['messages', 'prayers', 'days', MEMBERSHIP_HISTORY]) await deleteEvery(db, [...g, sub]);
  const members = collection(db, 'groups', group.id, 'members');
  for (;;) {
    const page = await getDocsFromServer(query(members, where(documentId(), '!=', me), limit(400)));
    if (page.empty) break;
    const batch = writeBatch(db);
    page.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  const requests = await getDocsFromServer(collection(db, 'groups', group.id, 'requests'));
  if (!requests.empty) {
    const batch = writeBatch(db);
    requests.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  const batch = writeBatch(db);
  batch.delete(doc(db, 'groupCodes', group.inviteCode));
  batch.delete(doc(db, 'groups', group.id));
  batch.delete(doc(members, me));
  await batch.commit();
}

export type MyGroup = Group & { myRole: Role };

/** How many times a group's document is asked for again after the server refuses it. */
const GROUP_RETRIES = 5;
/** The wait before the first ask again, in ms. It doubles each time. */
const GROUP_RETRY_MS = 1000;
/** The longest wait before listening for your memberships again, in ms. */
const MEMBERS_RETRY_MAX_MS = 60_000;

/**
 * Your groups, live: each membership you hold, joined to its group document.
 * The rules only let members read a group, and they check on the server. A membership you just
 * wrote shows on the phone before the server has it, so its group is watched only once the
 * server does. If the server still refuses a group, it is asked again a few times, waiting
 * longer each time.
 */
export function watchMyGroups(
  db: Firestore,
  me: string,
  onChange: (groups: MyGroup[]) => void,
  onError?: (e: Error) => void,
): Unsubscribe {
  const roles = new Map<string, Role>();
  const groups = new Map<string, Group>();
  // Per group: stops its document's listener, or the wait before asking for it again.
  const subs = new Map<string, Unsubscribe>();
  // Groups whose document has answered at least once, so the first list isn't missing any.
  const settled = new Set<string>();
  let ready = false;
  const emit = () => {
    if (!ready || [...roles.keys()].some((id) => !settled.has(id))) return;
    const out: MyGroup[] = [];
    for (const [id, role] of roles) {
      const g = groups.get(id);
      if (g) out.push({ ...g, myRole: role });
    }
    onChange(out.sort((a, b) => a.name.localeCompare(b.name)));
  };
  const watchGroup = (gid: string, attempt = 0) => {
    subs.set(
      gid,
      onSnapshot(
        doc(db, 'groups', gid),
        (g) => {
          settled.add(gid);
          if (g.exists()) groups.set(gid, toGroup(g.id, g.data()));
          else groups.delete(gid);
          emit();
        },
        () => {
          // A refused listener stops for good. The list goes on without the group meanwhile.
          settled.add(gid);
          groups.delete(gid);
          emit();
          if (attempt >= GROUP_RETRIES) return;
          const timer = setTimeout(() => watchGroup(gid, attempt + 1), GROUP_RETRY_MS * 2 ** attempt);
          subs.set(gid, () => clearTimeout(timer));
        },
      ),
    );
  };
  // A refused or dropped listener stops for good, so it starts again, waiting longer each time:
  // otherwise one refusal (such as rules changing while the app is open) empties the list until restart.
  let stopMembers: Unsubscribe = () => undefined;
  let stopped = false;
  let failures = 0;
  const listenMembers = () => {
    stopMembers = onSnapshot(
      query(collectionGroup(db, 'members'), where('uid', '==', me)),
      // Says when a membership written here reaches the server.
      { includeMetadataChanges: true },
      (snap) => {
        // A local snapshot on re-subscription does not mean access has recovered.
        // Wait for a server answer before restoring memberships or resetting the delay.
        if (failures && snap.metadata.fromCache) return;
        if (!snap.metadata.fromCache) failures = 0;
        const seen = new Set<string>();
        for (const d of snap.docs) {
          const gid = d.ref.parent.parent?.id;
          if (!gid) continue;
          seen.add(gid);
          // A new membership the server doesn't have yet waits: the group's rules would refuse it.
          if (!subs.has(gid) && d.metadata.hasPendingWrites) continue;
          roles.set(gid, d.data().role === 'admin' ? 'admin' : 'member');
          if (!subs.has(gid)) watchGroup(gid);
        }
        for (const gid of [...subs.keys()]) {
          if (!seen.has(gid)) {
            subs.get(gid)?.();
            subs.delete(gid);
            roles.delete(gid);
            groups.delete(gid);
            settled.delete(gid);
          }
        }
        ready = true;
        emit();
      },
      (e) => {
        // Stop child watches and their timers. A later server answer must recreate
        // them even if their own retry budget expired during the refusal.
        subs.forEach((u) => u());
        subs.clear();
        groups.clear();
        settled.clear();
        roles.clear();
        ready = false;
        onChange([]);
        onError?.(e);
        if (stopped) return;
        const timer = setTimeout(listenMembers, Math.min(MEMBERS_RETRY_MAX_MS, GROUP_RETRY_MS * 2 ** failures));
        failures += 1;
        stopMembers = () => clearTimeout(timer);
      },
    );
  };
  listenMembers();
  return () => {
    stopped = true;
    stopMembers();
    subs.forEach((u) => u());
  };
}

/** Every place you hold, with its group, or null for a group that's gone. Read from the server. */
export async function myPlaces(db: Firestore, me: string): Promise<{ groupId: string; group: Group | null }[]> {
  const snap = await getDocsFromServer(query(collectionGroup(db, 'members'), where('uid', '==', me)));
  const out: { groupId: string; group: Group | null }[] = [];
  for (const d of snap.docs) {
    const groupId = d.ref.parent.parent?.id;
    if (!groupId) continue;
    const g = await getDocFromServer(doc(db, 'groups', groupId));
    out.push({ groupId, group: g.exists() ? toGroup(g.id, g.data()) : null });
  }
  return out;
}

export async function getMyGroups(db: Firestore, me: string): Promise<Group[]> {
  return (await myPlaces(db, me)).flatMap((p) => (p.group ? [p.group] : []));
}

export async function memberCount(db: Firestore, groupId: string): Promise<number> {
  const snap = await getCountFromServer(collection(db, 'groups', groupId, 'members'));
  return snap.data().count;
}

export async function getMember(db: Firestore, groupId: string, uid: string): Promise<Member | null> {
  const snap = await getDoc(doc(db, 'groups', groupId, 'members', uid));
  return snap.exists() ? toMember(snap.id, snap.data()) : null;
}

export type MemberPage = { members: Member[]; cursor: DocumentSnapshot | null };

/** One page of a group's members in name order, optionally only names starting with `search`. */
export async function membersPage(
  db: Firestore,
  groupId: string,
  options: { after?: DocumentSnapshot | null; search?: string; size?: number } = {},
): Promise<MemberPage> {
  const size = options.size ?? 50;
  const base = collection(db, 'groups', groupId, 'members');
  const prefix = sortName(options.search ?? '');
  const parts = prefix
    ? [where('sortName', '>=', prefix), where('sortName', '<', `${prefix}\uf8ff`), orderBy('sortName')]
    : [orderBy('sortName')];
  const q = options.after ? query(base, ...parts, startAfter(options.after), limit(size)) : query(base, ...parts, limit(size));
  const snap = await getDocs(q);
  return {
    members: snap.docs.map((d) => toMember(d.id, d.data())),
    cursor: snap.docs.length === size ? snap.docs[snap.docs.length - 1] : null,
  };
}

/** Members whose ids are in `uids`, read 30 at a time. */
export async function membersByIds(db: Firestore, groupId: string, uids: readonly string[]): Promise<Member[]> {
  const out: Member[] = [];
  const unique = [...new Set(uids)];
  for (let i = 0; i < unique.length; i += 30) {
    const chunk = unique.slice(i, i + 30);
    const snap = await getDocs(query(collection(db, 'groups', groupId, 'members'), where(documentId(), 'in', chunk)));
    snap.docs.forEach((d) => out.push(toMember(d.id, d.data())));
  }
  return out;
}

/** Keeps your name on each of your memberships in step with your profile. */
export async function syncMyName(db: Firestore, me: string, name: string, groupIds: readonly string[]): Promise<void> {
  for (const gid of groupIds) {
    await updateDoc(doc(db, 'groups', gid, 'members', me), { name, sortName: sortName(name) }).catch(() => undefined);
  }
}

/** Your join requests waiting in any group, found by uid. Each carries your name. */
export function myJoinRequests(db: Firestore, me: string) {
  return query(collectionGroup(db, 'requests'), where('uid', '==', me));
}

/** Deletes the group's weekly reading goals. Admins only, before the group itself goes. */
export async function deleteReadingWeeks(db: Firestore, groupId: string): Promise<void> {
  await deleteEvery(db, ['groups', groupId, 'readingWeeks']);
}
