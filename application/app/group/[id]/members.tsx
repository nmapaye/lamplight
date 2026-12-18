// A group's members, 50 at a time in name order, with search, today's readers, nudges, join
// requests and what admins can change. Groups have no size limit, so nothing here loads them all.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import type { DocumentSnapshot } from 'firebase/firestore';
import { act, confirm, messageFor } from '../../../src/act.ts';
import {
  approveRequest,
  declineRequest,
  membersPage,
  removeMember,
  setRole,
  sortName,
  transferOwnership,
  watchRequests,
  type MyGroup,
} from '../../../src/backend/groups.ts';
import { sendNudge } from '../../../src/backend/nudges.ts';
import type { JoinRequest, Member } from '../../../src/backend/types.ts';
import { readersLine } from '../../../src/components.tsx';
import { canManage, type Role } from '../../../src/domain/groups.ts';
import { useGroupToday, useReady } from '../../../src/session.tsx';
import { space } from '../../../src/theme.ts';
import { StatusAvatar } from '../../../src/progress.tsx';
import { Avatar, Button, Card, Field, Row, Screen, SectionTitle, Segmented, T } from '../../../src/ui.tsx';

type Filter = 'all' | 'waiting';

/** "Hasn't read today" reads on until it has this many names, at most MAX_PAGES pages a time. */
const WAITING_TARGET = 20;
const MAX_PAGES = 6;
/** Join requests listed before "Show all". */
const REQUESTS_SHOWN = 20;

// Nudges you sent, by sender, person and day, so "Nudged" stays after you leave the screen.
// Only the person nudged can read the nudge itself.
const sentNudges = new Set<string>();

function roleLabel(group: MyGroup, m: Member): string | undefined {
  if (m.uid === group.ownerId) return 'Owner';
  if (m.role === 'admin') return 'Admin';
  return undefined;
}

export default function Members() {
  const { id, filter: initialFilter } = useLocalSearchParams<{ id: string; filter?: string }>();
  const { db, me, groups, today, photoOf, loadProfiles, rememberNames, refreshCounts } = useReady();
  const { readers, count } = useGroupToday(id ?? '');
  const group = groups.find((g) => g.id === id);
  const admin = group ? canManage({ me, ownerId: group.ownerId, role: group.myRole }) : false;

  const [filter, setFilter] = useState<Filter>(initialFilter === 'waiting' ? 'waiting' : 'all');
  const [search, setSearch] = useState('');
  const prefix = sortName(search);
  const [members, setMembers] = useState<Member[] | null>(null);
  const [cursor, setCursor] = useState<DocumentSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [requests, setRequests] = useState<JoinRequest[]>([]);
  const [allRequests, setAllRequests] = useState(false);
  const [, setNudgeCount] = useState(0);
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const busyFor = (key: string) => (on: boolean) =>
    setBusy((prev) => {
      const next = new Set(prev);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });

  const readSet = useMemo(() => new Set(readers), [readers]);
  // Paging reads these without restarting the search each time someone checks in.
  const latest = useRef({ readSet, waiting: filter === 'waiting' });
  useEffect(() => {
    latest.current = { readSet, waiting: filter === 'waiting' };
  });
  // Each first-page load takes a new ticket, so a slow answer to an older search is dropped.
  const ticket = useRef(0);

  const load = useCallback(
    async (after: DocumentSnapshot | null) => {
      if (!id) return;
      const mine = after ? ticket.current : ++ticket.current;
      const found: Member[] = [];
      let next = after;
      let pages = 0;
      try {
        do {
          const page = await membersPage(db, id, { after: next, search: prefix });
          found.push(...page.members);
          next = page.cursor;
          pages += 1;
        } while (
          latest.current.waiting &&
          next &&
          pages < MAX_PAGES &&
          found.filter((m) => !latest.current.readSet.has(m.uid)).length < WAITING_TARGET
        );
      } catch (e) {
        if (after) throw e;
        if (mine === ticket.current) setError(messageFor(e));
        return;
      }
      if (mine !== ticket.current) return;
      rememberNames(found);
      setMembers((prev) => (after ? [...(prev ?? []), ...found] : found));
      setCursor(next);
      setError(null);
    },
    [db, id, prefix, rememberNames],
  );

  // A new search starts again from the first page, a moment after typing stops.
  useEffect(() => {
    const timer = setTimeout(() => void load(null), prefix ? 250 : 0);
    return () => clearTimeout(timer);
  }, [load, prefix]);

  useEffect(() => {
    if (!id || !admin) return;
    return watchRequests(db, id, setRequests, () => setRequests([]));
  }, [db, id, admin]);

  const shown = (members ?? []).filter((m) => filter === 'all' || !readSet.has(m.uid));
  // Profiles only for the rows on screen, for their pictures.
  const shownKey = shown.map((m) => m.uid).join(',');
  useEffect(() => {
    if (shownKey) loadProfiles(shownKey.split(','));
  }, [shownKey, loadProfiles]);

  if (!group) {
    return (
      <Screen padTop={false}>
        <T>This group is unavailable.</T>
      </Screen>
    );
  }

  const isOwner = group.ownerId === me;
  const loadMore = () => {
    if (!cursor || busy.has('more')) return;
    void act(() => load(cursor), busyFor('more'));
  };
  const changeFilter = (next: Filter) => {
    setFilter(next);
    latest.current = { ...latest.current, waiting: next === 'waiting' };
    // The names loaded so far may be mostly readers; look further for people who haven't read.
    const waiting = (members ?? []).filter((m) => !readSet.has(m.uid)).length;
    if (next === 'waiting' && waiting < WAITING_TARGET) loadMore();
  };

  // Admin changes update the loaded rows in place, so the list keeps its place.
  const patch = (uid: string, change: Partial<Member> | null) =>
    setMembers((prev) =>
      prev && (change ? prev.map((m) => (m.uid === uid ? { ...m, ...change } : m)) : prev.filter((m) => m.uid !== uid)),
    );
  const changeRole = (m: Member, role: Role) =>
    void act(async () => {
      await setRole(db, group.id, m.uid, role);
      patch(m.uid, { role });
    });
  const makeOwner = (m: Member) =>
    confirm(`Make ${m.name} the owner?`, 'They can then delete the group. You stay an admin.', 'Make owner', () =>
      void act(async () => {
        await transferOwnership(db, group, m.uid);
        patch(m.uid, { role: 'admin' });
      }),
    false);
  const remove = (m: Member) =>
    confirm(
      `Remove ${m.name}?`,
      group.joinMode === 'open' ? 'They can rejoin with the invite code.' : 'They can ask to join again with the invite code.',
      'Remove',
      () =>
        void act(async () => {
          await removeMember(db, group.id, m.uid);
          patch(m.uid, null);
          refreshCounts();
        }),
    );

  // What the rules let you do to someone else: any admin makes or unmakes admins and removes
  // members; only the owner removes an admin or hands the group over; the owner's role is fixed.
  const manage = (m: Member) => {
    const options: { text: string; style?: 'destructive' | 'cancel'; onPress?: () => void }[] = [
      { text: 'View profile', onPress: () => router.push(`/person/${m.uid}`) },
    ];
    if (m.uid !== group.ownerId) {
      options.push(
        m.role === 'admin'
          ? { text: 'Remove as admin', onPress: () => changeRole(m, 'member') }
          : { text: 'Make admin', onPress: () => changeRole(m, 'admin') },
      );
      if (isOwner) options.push({ text: 'Make owner', onPress: () => makeOwner(m) });
      if (m.role !== 'admin' || isOwner) options.push({ text: 'Remove from group', style: 'destructive', onPress: () => remove(m) });
    }
    options.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert(m.name, roleLabel(group, m), options);
  };

  const nudgeKey = (uid: string) => `${me}_${uid}_${today}`;
  const nudge = (m: Member) =>
    act(async () => {
      const sent = await sendNudge(db, me, m.uid, group.id, today);
      sentNudges.add(nudgeKey(m.uid));
      setNudgeCount((n) => n + 1);
      if (!sent) Alert.alert('Already nudged', `You nudged ${m.name} today.`);
    }, busyFor(`nudge:${m.uid}`));

  const listedRequests = allRequests ? requests : requests.slice(0, REQUESTS_SHOWN);
  const emptyText = (members ?? []).length === 0
    ? prefix ? 'No member names start with that.' : 'No members yet.'
    : cursor ? 'Everyone listed so far has read today.' : 'Everyone here has read today.';

  return (
    <Screen padTop={false}>
      <Stack.Screen options={{ title: count === null ? 'Members' : count === 1 ? '1 member' : `${count} members` }} />

      {admin && requests.length > 0 ? (
        <>
          <SectionTitle>Asked to join</SectionTitle>
          <Card>
            {listedRequests.map((r) => (
              <Row
                key={r.uid}
                leading={<Avatar name={r.name} size={36} />}
                title={r.name}
                trailing={
                  <View style={{ flexDirection: 'row', gap: space.sm }}>
                    <Button
                      label="Decline"
                      kind="quiet"
                      busy={busy.has(`decline:${r.uid}`)}
                      disabled={busy.has(`approve:${r.uid}`)}
                      onPress={() => act(() => declineRequest(db, group.id, r.uid), busyFor(`decline:${r.uid}`))}
                    />
                    <Button
                      label="Let in"
                      busy={busy.has(`approve:${r.uid}`)}
                      disabled={busy.has(`decline:${r.uid}`)}
                      onPress={() =>
                        act(async () => {
                          await approveRequest(db, group.id, r);
                          refreshCounts();
                          await load(null);
                        }, busyFor(`approve:${r.uid}`))
                      }
                      style={{ minHeight: 36, paddingHorizontal: space.lg }}
                    />
                  </View>
                }
              />
            ))}
            {requests.length > listedRequests.length ? (
              <Button label={`Show all ${requests.length} requests`} kind="quiet" onPress={() => setAllRequests(true)} />
            ) : null}
          </Card>
        </>
      ) : null}

      <Segmented
        value={filter}
        options={[
          { value: 'all', label: 'Everyone' },
          { value: 'waiting', label: 'Hasn’t read today' },
        ]}
        onChange={changeFilter}
      />
      <T variant="caption" color="textSecondary" style={{ marginTop: space.sm }}>{readersLine(readers.length, count)}</T>
      <Field
        label="Find by name"
        value={search}
        onChangeText={setSearch}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        clearButtonMode="while-editing"
      />

      <Card>
        {error ? (
          <>
            <T color="textSecondary">{error}</T>
            <Button label="Try again" kind="quiet" onPress={() => void load(null)} style={{ alignSelf: 'flex-start' }} />
          </>
        ) : members === null ? (
          <T color="textSecondary">Loading members…</T>
        ) : shown.length === 0 ? (
          <T color="textSecondary">{emptyText}</T>
        ) : (
          shown.map((m) => {
            const read = readSet.has(m.uid);
            const nudged = sentNudges.has(nudgeKey(m.uid));
            const canNudge = filter === 'waiting' && !read && m.uid !== me;
            return (
              <Row
                key={m.uid}
                leading={<StatusAvatar name={m.name} size={36} done={read} photo={photoOf(m.uid)} />}
                title={m.uid === me ? `${m.name} (you)` : m.name}
                subtitle={roleLabel(group, m)}
                onPress={m.uid === me ? undefined : () => (admin ? manage(m) : router.push(`/person/${m.uid}`))}
                trailing={
                  canNudge ? (
                    <Button
                      label={nudged ? 'Nudged' : 'Nudge'}
                      kind="secondary"
                      disabled={nudged}
                      busy={busy.has(`nudge:${m.uid}`)}
                      onPress={() => nudge(m)}
                      style={{ minHeight: 36, paddingHorizontal: space.lg }}
                    />
                  ) : undefined
                }
              />
            );
          })
        )}
      </Card>
      {cursor && !error ? (
        <Button
          label={filter === 'waiting' ? 'Look further' : 'Show more members'}
          kind="quiet"
          busy={busy.has('more')}
          onPress={loadMore}
          style={{ marginTop: space.md }}
        />
      ) : null}
      {filter === 'waiting' ? (
        <T variant="caption" color="iconInactive" style={{ marginTop: space.sm }}>
          A nudge shows in their Activity. One a day from you to each person.
        </T>
      ) : null}
    </Screen>
  );
}
