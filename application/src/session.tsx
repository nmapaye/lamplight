// Everything the screens share: who is signed in, their profile, groups (with today's readers
// and recent days), friends, recent check-ins, nudges and a cache of names.
// Groups have no size limit, so only groups up to ROSTER_LIMIT load their member dates. Counts
// come from the server, readers from each group's day documents, and names as screens need them.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, onSnapshot, type Firestore } from 'firebase/firestore';
import { clearExpiredPhotos, watchGroupFeed, watchMyCheckIns } from './backend/checkins.ts';
import { daysBefore, watchDays, type ReadersByDay } from './backend/days.ts';
import { sortFriendships, watchFriendships } from './backend/friends.ts';
import { memberCount, watchMyGroups, type MyGroup } from './backend/groups.ts';
import { watchMembershipPeriods } from './backend/membership.ts';
import { watchMyNudges } from './backend/nudges.ts';
import { getProfiles, toProfile } from './backend/profiles.ts';
import { watchBlocked, watchMyStats, watchPinnedGroups, type MyStats } from './backend/settings.ts';
import type { CheckIn, Friendship, Nudge, Profile } from './backend/types.ts';
import { groupStreak, type MembershipPeriod } from './domain/completion.ts';
import { addDays, dayKey, type DayKey } from './domain/dates.ts';
import { forgetShown } from './domain/shown.ts';
import { onDeleting } from './auth.ts';
import { firebase, isConfigured } from './firebase.ts';
import { clearThumbs, purgeThumbs } from './thumbFiles.ts';

/** How many days back your own check-ins stay loaded. Older months load on demand. */
export const MY_CHECKIN_DAYS = 60;

export type SessionStatus = 'unconfigured' | 'loading' | 'signedOut' | 'needsName' | 'ready';

/** How far back each group's day marks are watched, for streaks and the week chart. */
export const DAYS_WATCHED = 60;

/**
 * Groups up to this size load when each member joined, so past days count who was in the group
 * then. Larger groups go by the members they have now, to keep the free plan's daily reads.
 */
export const ROSTER_LIMIT = 100;

const NO_CHECK_INS: CheckIn[] = [];

/** How often, at most, the app looks for photos past their days when it comes back. */
const PHOTO_CLEANUP_MS = 60 * 60 * 1000;

type SessionValue = {
  status: SessionStatus;
  db: Firestore | null;
  user: User | null;
  me: string;
  profile: Profile | null;
  today: DayKey;
  groups: MyGroup[];
  /** Who read on each recent day, by group id. */
  groupDays: Record<string, ReadersByDay>;
  /** The newest few check-ins in each group, by group id. */
  groupRecent: Record<string, CheckIn[]>;
  /** Member counts by group id, refreshed when groups change and when the app comes back. */
  memberCounts: Record<string, number>;
  /** When everyone was in each group, by group id; null for groups past ROSTER_LIMIT or not loaded. */
  groupPeriods: Record<string, MembershipPeriod[] | null>;
  /** Groups whose member dates have been read, or couldn't be. */
  rostersRead: ReadonlySet<string>;
  /** Who read on the days before the ones in groupDays, once loadOlderDays has read them. */
  groupOlderDays: Record<string, ReadersByDay>;
  loadOlderDays: (groupId: string) => void;
  /** Days in a row everyone in each group read, by group id. */
  groupStreaks: Record<string, number>;
  refreshCounts: () => void;
  friendships: Friendship[];
  friends: string[];
  incoming: string[];
  outgoing: string[];
  /** Your check-ins for the last 60 days, newest first. */
  myCheckIns: CheckIn[];
  todayCheckIn: CheckIn | null;
  /** Whether your check-ins have been read since you signed in. */
  checkInsReady: boolean;
  /** Nudges from the last week, newest first. */
  nudges: Nudge[];
  /** The groups you pinned to Main, or null until you've pinned or unpinned one. */
  pinnedGroups: string[] | null;
  /** Your lifetime reading and longest streak; null until first counted. */
  myStats: MyStats | null;
  /**
   * People you blocked. Their posts, friend requests and nudges are left out everywhere; the
   * lists in here already leave them out.
   */
  blocked: ReadonlySet<string>;
  profiles: Record<string, Profile>;
  /** Whether someone has done their QT today, as far as their profile says. */
  doneToday: (uid: string) => boolean;
  nameOf: (uid: string) => string;
  photoOf: (uid: string) => string | null;
  loadProfiles: (uids: readonly string[]) => void;
  /** Adds names already known (from a member list), so they show before profiles load. */
  rememberNames: (entries: readonly { uid: string; name: string }[]) => void;
  suggestedName: string | null;
  setSuggestedName: (name: string | null) => void;
};

const Ctx = createContext<SessionValue | null>(null);

export function useSession(): SessionValue {
  const value = useContext(Ctx);
  if (!value) throw new Error('useSession outside SessionProvider');
  return value;
}

/**
 * The database, your uid and your name, for screens that only show once you are signed in.
 * `meNamed` is what group writes carry: the rules check the name against your profile.
 */
export function useReady() {
  const s = useSession();
  if (!s.db || !s.user) throw new Error('useReady before sign-in');
  const me = s.user.uid;
  return { ...s, db: s.db, me, meNamed: { uid: me, name: s.profile?.name ?? '' } };
}

function useToday(): DayKey {
  const [today, setToday] = useState(dayKey());
  useEffect(() => {
    const check = () => setToday((prev) => (prev === dayKey() ? prev : dayKey()));
    const timer = setInterval(check, 60_000);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);
  return today;
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const today = useToday();
  const db = isConfigured ? firebase().db : null;
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [groups, setGroups] = useState<MyGroup[]>([]);
  const [groupDays, setGroupDays] = useState<Record<string, ReadersByDay>>({});
  const [groupRecent, setGroupRecent] = useState<Record<string, CheckIn[]>>({});
  const [memberCounts, setMemberCounts] = useState<Record<string, number>>({});
  const [rosters, setRosters] = useState<Record<string, MembershipPeriod[] | null>>({});
  // Days before `from`, read once. A new day moves `from`, and they're read again when needed.
  const [older, setOlder] = useState<{ from: DayKey; days: Record<string, ReadersByDay> }>({ from: '', days: {} });
  const olderAsked = useRef(new Set<string>());
  const [friendships, setFriendships] = useState<Friendship[]>([]);
  const [loadedCheckIns, setLoadedCheckIns] = useState<CheckIn[] | null>(null);
  const myCheckIns = loadedCheckIns ?? NO_CHECK_INS;
  const [nudges, setNudges] = useState<Nudge[]>([]);
  const [pinnedGroups, setPinnedGroups] = useState<string[] | null>(null);
  const [myStats, setMyStats] = useState<MyStats | null>(null);
  const [blockedList, setBlockedList] = useState<string[]>([]);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [names, setNames] = useState<Record<string, string>>({});
  const [suggestedName, setSuggestedName] = useState<string | null>(null);
  const requested = useRef(new Set<string>());
  // While your account is being deleted, your profile disappears before the sign-in does.
  const [deleting, setDeleting] = useState(false);
  useEffect(() => onDeleting(setDeleting), []);

  useEffect(() => {
    if (!isConfigured) return;
    return onAuthStateChanged(firebase().auth, (u) => {
      setUser(u);
      if (!u) {
        setProfile(undefined);
        setGroups([]);
        setGroupDays({});
        setGroupRecent({});
        setMemberCounts({});
        setRosters({});
        setOlder({ from: '', days: {} });
        olderAsked.current.clear();
        setFriendships([]);
        setLoadedCheckIns(null);
        forgetShown();
        clearThumbs();
        setNudges([]);
        setPinnedGroups(null);
        setMyStats(null);
        setBlockedList([]);
        setProfiles({});
        setNames({});
        requested.current.clear();
      }
    });
  }, []);

  const me = user?.uid ?? '';

  useEffect(() => {
    if (!db || !me) return;
    return onSnapshot(
      doc(db, 'users', me),
      // The server confirming there's no profile changes only the metadata.
      { includeMetadataChanges: true },
      (snap) => {
        // Offline, the cache is empty on a fresh launch: that says nothing about whether you have
        // a profile, so wait for the server rather than ask for your name again.
        if (!snap.exists() && snap.metadata.fromCache) return;
        setProfile(snap.exists() ? toProfile(snap.id, snap.data()) : null);
      },
      // Keep a profile that already loaded; only a first read that fails asks for a name.
      () => setProfile((current) => current ?? null),
    );
  }, [db, me]);

  const hasProfile = Boolean(profile);
  useEffect(() => {
    if (!db || !me || !hasProfile) return;
    const subs = [
      watchMyGroups(db, me, setGroups),
      watchFriendships(db, me, setFriendships),
      watchMyCheckIns(db, me, addDays(today, -MY_CHECKIN_DAYS), setLoadedCheckIns),
      watchMyNudges(db, me, addDays(today, -6), setNudges),
      watchPinnedGroups(db, me, setPinnedGroups),
      watchMyStats(db, me, setMyStats),
      watchBlocked(db, me, setBlockedList),
    ];
    return () => subs.forEach((u) => u());
  }, [db, me, hasProfile, today]);

  // Your photos past their days leave the server. The free plan has no scheduled deletes, so the
  // app deletes them when it opens; the rules have stopped anyone reading them already.
  useEffect(() => {
    if (!db || !me || !hasProfile) return;
    let last = 0;
    const clear = () => {
      if (Date.now() - last < PHOTO_CLEANUP_MS) return;
      last = Date.now();
      purgeThumbs();
      clearExpiredPhotos(db, me).catch(() => undefined);
    };
    clear();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && clear());
    return () => sub.remove();
  }, [db, me, hasProfile]);

  const groupKey = groups.map((g) => g.id).join(',');
  const from = addDays(today, -DAYS_WATCHED);
  useEffect(() => {
    if (!db || !groupKey) return;
    const ids = groupKey.split(',');
    const subs = ids.flatMap((gid) => [
      watchDays(db, gid, from, (days) => setGroupDays((prev) => ({ ...prev, [gid]: days }))),
      watchGroupFeed(db, gid, (items) => setGroupRecent((prev) => ({ ...prev, [gid]: items })), undefined, 5),
    ]);
    return () => subs.forEach((u) => u());
  }, [db, groupKey, from]);

  const refreshCounts = useCallback(() => {
    if (!db || !groupKey) return;
    for (const gid of groupKey.split(',')) {
      memberCount(db, gid)
        .then((n) => setMemberCounts((prev) => ({ ...prev, [gid]: n })))
        .catch(() => undefined);
    }
  }, [db, groupKey]);

  useEffect(() => {
    refreshCounts();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refreshCounts());
    return () => sub.remove();
  }, [refreshCounts]);

  const rosterKey = groups.filter((g) => (memberCounts[g.id] ?? Infinity) <= ROSTER_LIMIT).map((g) => g.id).join(',');
  useEffect(() => {
    if (!db || !rosterKey) return;
    const subs = rosterKey.split(',').map((gid) =>
      watchMembershipPeriods(db, gid, (periods) => setRosters((prev) => ({ ...prev, [gid]: periods }))));
    return () => subs.forEach((u) => u());
  }, [db, rosterKey]);
  const groupPeriods = useMemo(
    () => Object.fromEntries((rosterKey ? rosterKey.split(',') : []).map((gid) => [gid, rosters[gid] ?? null])),
    [rosterKey, rosters],
  );

  const rostersRead = useMemo(() => new Set(Object.keys(rosters)), [rosters]);

  const loadOlderDays = useCallback(
    (gid: string) => {
      const asked = `${gid}/${from}`;
      if (!db || olderAsked.current.has(asked)) return;
      olderAsked.current.add(asked);
      daysBefore(db, gid, from)
        .then((days) => setOlder((prev) => ({ from, days: { ...(prev.from === from ? prev.days : {}), [gid]: days } })))
        .catch(() => olderAsked.current.delete(asked));
    },
    [db, from],
  );
  const groupOlderDays = useMemo(() => (older.from === from ? older.days : {}), [older, from]);

  const groupStreaks = useMemo(
    () => Object.fromEntries((groupKey ? groupKey.split(',') : []).map((gid) => [
      gid,
      groupStreak({ ...groupOlderDays[gid], ...groupDays[gid] }, groupPeriods[gid] ?? null, memberCounts[gid] ?? null, today),
    ])),
    [groupKey, groupDays, groupOlderDays, groupPeriods, memberCounts, today],
  );
  // A streak that fills every day watched may have started before them.
  const longKey = Object.keys(groupStreaks).filter((gid) => groupStreaks[gid] >= DAYS_WATCHED).join(',');
  useEffect(() => {
    if (longKey) longKey.split(',').forEach(loadOlderDays);
  }, [longKey, loadOlderDays]);

  const loadProfiles = useCallback(
    (uids: readonly string[]) => {
      if (!db) return;
      const missing = uids.filter((u) => u && !requested.current.has(u));
      if (missing.length === 0) return;
      missing.forEach((u) => requested.current.add(u));
      getProfiles(db, missing)
        .then((found) => setProfiles((prev) => ({ ...prev, ...found })))
        .catch(() => missing.forEach((u) => requested.current.delete(u)));
    },
    [db],
  );

  const rememberNames = useCallback((entries: readonly { uid: string; name: string }[]) => {
    setNames((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const e of entries) {
        if (next[e.uid] !== e.name) {
          next[e.uid] = e.name;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, []);

  const blocked = useMemo(() => new Set(blockedList), [blockedList]);
  const sorted = useMemo(() => sortFriendships(friendships, me), [friendships, me]);
  const incoming = useMemo(() => sorted.incoming.filter((u) => !blocked.has(u)), [sorted, blocked]);
  const shownNudges = useMemo(() => nudges.filter((n) => !blocked.has(n.from)), [nudges, blocked]);
  const shownRecent = useMemo(() => {
    if (blocked.size === 0) return groupRecent;
    const out: Record<string, CheckIn[]> = {};
    for (const [gid, items] of Object.entries(groupRecent)) out[gid] = items.filter((c) => !blocked.has(c.uid));
    return out;
  }, [groupRecent, blocked]);

  // Friends, people who read recently in your groups, and nudgers get their profiles loaded.
  const recentKey = JSON.stringify([
    sorted,
    Object.values(groupRecent).flatMap((items) => items.map((c) => c.uid)),
    nudges.map((n) => n.from),
  ]);
  useEffect(() => {
    const everyone = new Set<string>();
    [...sorted.friends, ...sorted.incoming, ...sorted.outgoing].forEach((u) => everyone.add(u));
    Object.values(groupRecent).forEach((items) => items.forEach((c) => everyone.add(c.uid)));
    nudges.forEach((n) => everyone.add(n.from));
    everyone.delete(me);
    loadProfiles([...everyone]);
    // recentKey stands for everything read above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recentKey, me, loadProfiles]);

  const nameOf = useCallback(
    (uid: string) => {
      if (uid === me && profile) return profile.name;
      return profiles[uid]?.name ?? names[uid] ?? 'Someone';
    },
    [me, profile, profiles, names],
  );

  const photoOf = useCallback(
    (uid: string) => (uid === me ? (profile?.photo ?? null) : (profiles[uid]?.photo ?? null)),
    [me, profile, profiles],
  );

  const todayCheckIn = myCheckIns.find((c) => c.day === today) ?? null;
  const doneToday = useCallback(
    (uid: string) => (uid === me ? todayCheckIn !== null : profiles[uid]?.streak.lastDay === today),
    [me, todayCheckIn, profiles, today],
  );

  let status: SessionStatus;
  if (!isConfigured) status = 'unconfigured';
  else if (user === undefined) status = 'loading';
  else if (user === null) status = 'signedOut';
  else if (profile === undefined || deleting) status = 'loading';
  else if (profile === null) status = 'needsName';
  else status = 'ready';

  const value: SessionValue = {
    status,
    db,
    user: user ?? null,
    me,
    profile: profile ?? null,
    today,
    groups,
    groupDays,
    groupRecent: shownRecent,
    memberCounts,
    groupPeriods,
    rostersRead,
    groupOlderDays,
    loadOlderDays,
    groupStreaks,
    refreshCounts,
    friendships,
    friends: sorted.friends,
    incoming,
    outgoing: sorted.outgoing,
    myCheckIns,
    todayCheckIn,
    checkInsReady: loadedCheckIns !== null,
    nudges: shownNudges,
    pinnedGroups,
    myStats,
    blocked,
    profiles,
    doneToday,
    nameOf,
    photoOf,
    loadProfiles,
    rememberNames,
    suggestedName,
    setSuggestedName,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** One group's recent days, today's readers, its members and its streak. */
export function useGroupToday(groupId: string) {
  const { groupDays, memberCounts, groupPeriods, groupStreaks, rostersRead, today } = useSession();
  const days = groupDays[groupId] ?? {};
  const count = memberCounts[groupId];
  return {
    /** Its readers, member count and, where they're kept, member dates are in. */
    ready: groupDays[groupId] !== undefined && count !== undefined && (count > ROSTER_LIMIT || rostersRead.has(groupId)),
    days,
    readers: days[today] ?? [],
    count: memberCounts[groupId] ?? null,
    periods: groupPeriods[groupId] ?? null,
    streak: groupStreaks[groupId] ?? 0,
  };
}
